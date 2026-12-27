import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';

/** The part of the Barcode Detection API this component uses. */
interface QrDetector {
  detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]>;
}

interface NativeDetectorClass {
  new (options: { formats: string[] }): QrDetector;
  getSupportedFormats(): Promise<string[]>;
}

let detectorPromise: Promise<QrDetector> | null = null;

/**
 * The browser's own BarcodeDetector when it reads QR codes (Chrome, Edge, Android); otherwise the
 * ZXing WebAssembly ponyfill, loaded on demand and served by this app (public/zxing, no CDN).
 */
function qrDetector(): Promise<QrDetector> {
  detectorPromise ??= (async () => {
    const native = (globalThis as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
    if (native) {
      try {
        if ((await native.getSupportedFormats()).includes('qr_code')) return new native({ formats: ['qr_code'] });
      } catch {
        // fall through to the ponyfill
      }
    }
    const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
    prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith('.wasm') ? new URL(`zxing/${path}`, document.baseURI).href : prefix + path,
      },
    });
    return new BarcodeDetector({ formats: ['qr_code'] });
  })();
  return detectorPromise;
}

type ScannerState = 'idle' | 'starting' | 'scanning' | 'found' | 'error';

/**
 * Scans an otpauth:// QR code with the camera, or from an image that is uploaded, dropped or pasted.
 * Emits the URI once and stops the camera.
 */
@Component({
  selector: 'app-qr-scanner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:paste)': 'onPaste($event)' },
  templateUrl: './qr-scanner.html',
  styleUrl: './qr-scanner.scss',
})
export class QrScanner {
  readonly detected = output<string>();

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  protected readonly state = signal<ScannerState>('idle');
  protected readonly error = signal<string | null>(null);
  protected readonly hint = signal<string | null>(null);
  protected readonly cameras = signal<MediaDeviceInfo[]>([]);
  protected readonly cameraId = signal<string | null>(null);
  protected readonly torchAvailable = signal(false);
  protected readonly torchOn = signal(false);
  protected readonly dragging = signal(false);
  protected readonly decoding = signal(false);

  private stream: MediaStream | null = null;
  private frame = 0;
  private lastScan = 0;
  private busy = false;
  private hintTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stopCamera();
      clearTimeout(this.hintTimer);
    });
  }

  protected async start(deviceId?: string): Promise<void> {
    this.stopCamera();
    this.error.set(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      this.fail('The camera needs a secure connection (HTTPS or localhost). You can still upload a screenshot of the QR code.');
      return;
    }

    this.state.set('starting');
    try {
      // Load the detector while the user answers the camera permission prompt.
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: deviceId
            ? { deviceId: { exact: deviceId } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        }),
        qrDetector(),
      ]);
      this.stream = stream;

      const track = stream.getVideoTracks()[0];
      this.cameraId.set(track?.getSettings().deviceId ?? null);
      const capabilities = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
      this.torchAvailable.set(!!capabilities.torch);
      this.torchOn.set(false);

      this.state.set('scanning');
      const video = await this.videoElement();
      if (!video || this.stream !== stream) return;
      video.srcObject = stream;
      await video.play();

      const devices = await navigator.mediaDevices.enumerateDevices();
      this.cameras.set(devices.filter((device) => device.kind === 'videoinput'));
      this.frame = requestAnimationFrame((time) => this.scanFrame(time));
    } catch (error) {
      this.stopCamera();
      const name = error instanceof DOMException ? error.name : '';
      this.fail(
        name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow it in the site settings, or upload a screenshot instead.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'No camera was found on this device. Upload a screenshot of the QR code instead.'
            : name === 'NotReadableError'
              ? 'The camera is in use by another app.'
              : 'The camera could not be started.',
      );
    }
  }

  protected stop(): void {
    this.stopCamera();
    this.state.set('idle');
  }

  protected switchCamera(deviceId: string): void {
    void this.start(deviceId);
  }

  protected async toggleTorch(): Promise<void> {
    const track = this.stream?.getVideoTracks()[0];
    if (!track) return;
    const next = !this.torchOn();
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      this.torchOn.set(next);
    } catch {
      this.torchAvailable.set(false);
    }
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.scanImage(file);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = [...(event.dataTransfer?.files ?? [])].find((item) => item.type.startsWith('image/'));
    if (file) void this.scanImage(file);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onPaste(event: ClipboardEvent): void {
    const item = [...(event.clipboardData?.items ?? [])].find((entry) => entry.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (file) {
      event.preventDefault();
      void this.scanImage(file);
    }
  }

  private async scanImage(file: Blob): Promise<void> {
    this.decoding.set(true);
    this.error.set(null);
    try {
      const [detector, bitmap] = await Promise.all([qrDetector(), createImageBitmap(file)]);
      const results = await detector.detect(bitmap);
      bitmap.close();
      if (!this.accept(results.map((result) => result.rawValue))) {
        this.showHint(results.length ? null : 'No QR code was found in that image.');
      }
    } catch {
      this.showHint('That image could not be read.');
    } finally {
      this.decoding.set(false);
    }
  }

  private async scanFrame(time: number): Promise<void> {
    if (this.state() !== 'scanning') return;
    const video = this.video()?.nativeElement;
    if (video && !this.busy && time - this.lastScan > 140 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      this.busy = true;
      this.lastScan = time;
      try {
        const results = await (await qrDetector()).detect(video);
        if (this.accept(results.map((result) => result.rawValue))) return;
      } catch {
        // a frame that cannot be decoded is simply skipped
      } finally {
        this.busy = false;
      }
    }
    this.frame = requestAnimationFrame((next) => this.scanFrame(next));
  }

  /** Emits the first otpauth:// value. Returns true if one was found. */
  private accept(values: string[]): boolean {
    const uri = values.find((value) => /^otpauth:\/\//i.test(value.trim()));
    if (uri) {
      this.stopCamera();
      this.state.set('found');
      navigator.vibrate?.(60);
      this.detected.emit(uri.trim());
      return true;
    }
    if (values.some((value) => /^otpauth-migration:/i.test(value))) {
      this.showHint('That is a Google Authenticator export. Export accounts one by one instead.');
    } else if (values.length) {
      this.showHint('That QR code is not an authenticator code.');
    }
    return false;
  }

  protected reset(): void {
    this.state.set('idle');
    this.hint.set(null);
  }

  /** The <video> element, once the "scanning" state has rendered it (a few frames at most). */
  private async videoElement(): Promise<HTMLVideoElement | undefined> {
    for (let attempt = 0; attempt < 30; attempt++) {
      const video = this.video()?.nativeElement;
      if (video) return video;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return undefined;
  }

  private showHint(message: string | null): void {
    if (!message) return;
    this.hint.set(message);
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.hint.set(null), 3500);
  }

  private fail(message: string): void {
    this.error.set(message);
    this.state.set('error');
  }

  private stopCamera(): void {
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    const video = this.video()?.nativeElement;
    if (video) video.srcObject = null;
  }
}
