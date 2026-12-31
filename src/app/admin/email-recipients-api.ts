import { Injectable, inject } from '@angular/core';

import { ApiClient } from '../core/api/api-client';
import {
  EmailRecipient,
  EmailRecipientGroup,
  EmailRecipientGroupDetail,
  EmailRecipientGroupInput,
  EmailRecipientInput,
} from './email-recipients.models';

/** Email recipient groups and their addresses (/email-recipient-groups). Administrators only. */
@Injectable({ providedIn: 'root' })
export class EmailRecipientsApi {
  private readonly api = inject(ApiClient);

  list(): Promise<EmailRecipientGroup[]> {
    return this.api.get('/email-recipient-groups');
  }

  get(id: string): Promise<EmailRecipientGroupDetail> {
    return this.api.get(`/email-recipient-groups/${id}`);
  }

  create(group: EmailRecipientGroupInput): Promise<EmailRecipientGroupDetail> {
    return this.api.post('/email-recipient-groups', group);
  }

  update(id: string, changes: Partial<EmailRecipientGroupInput>): Promise<EmailRecipientGroupDetail> {
    return this.api.patch(`/email-recipient-groups/${id}`, changes);
  }

  /** Its addresses go with it. */
  delete(id: string): Promise<void> {
    return this.api.delete(`/email-recipient-groups/${id}`);
  }

  addRecipient(groupId: string, recipient: EmailRecipientInput): Promise<EmailRecipient> {
    return this.api.post(`/email-recipient-groups/${groupId}/individuals`, recipient);
  }

  updateRecipient(groupId: string, id: string, changes: Partial<EmailRecipientInput>): Promise<EmailRecipient> {
    return this.api.patch(`/email-recipient-groups/${groupId}/individuals/${id}`, changes);
  }

  removeRecipient(groupId: string, id: string): Promise<void> {
    return this.api.delete(`/email-recipient-groups/${groupId}/individuals/${id}`);
  }
}
