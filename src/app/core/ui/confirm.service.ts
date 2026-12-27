import { Injectable, inject } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';

import { ConfirmDialog, ConfirmOptions } from './confirm-dialog';

/** Asks the user to confirm an action in a modal dialog. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly modal = inject(NgbModal);

  async confirm(options: ConfirmOptions): Promise<boolean> {
    const ref = this.modal.open(ConfirmDialog, { centered: true, backdrop: 'static' });
    (ref.componentInstance as ConfirmDialog).options.set(options);
    try {
      return (await ref.result) === true;
    } catch {
      return false; // dismissed
    }
  }
}
