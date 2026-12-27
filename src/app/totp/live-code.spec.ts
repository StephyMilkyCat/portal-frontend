import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LiveCode } from './live-code';

/** The live code's lines under the code, once the code has been computed (Web Crypto is async). */
async function metaLines(type: 'totp' | 'hotp'): Promise<string[]> {
  const fixture = TestBed.createComponent(LiveCode);
  fixture.componentRef.setInput('secret', 'JBSWY3DPEHPK3PXP');
  fixture.componentRef.setInput('type', type);
  const element = fixture.nativeElement as HTMLElement;
  // Web Crypto can be slow while other test files run: wait (up to 2 s) until a code is on screen.
  for (let i = 0; i < 100 && !/\d{3} \d{3}/.test(element.textContent ?? ''); i++) {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return [...element.querySelectorAll('.meta')].map((line) => line.textContent!.replace(/\s+/g, ' ').trim());
}

describe('live code', () => {
  it('puts the next code on a line of its own, and the parameters on the next', async () => {
    const [next, parameters, ...rest] = await metaLines('totp');
    expect(next).toMatch(/^Next \d{3} \d{3}$/);
    expect(parameters).toBe('SHA1 · 6 digits · 30s');
    expect(rest).toEqual([]);
  });

  it('puts the HOTP counter on one line and the parameters on the next', async () => {
    expect(await metaLines('hotp')).toEqual(['Counter 0', 'SHA1 · 6 digits']);
  });
});
