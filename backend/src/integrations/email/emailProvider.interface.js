/**
 * Email provider interface contract.
 * All email providers must implement `isConfigured()` and `sendEmail(payload)`.
 */
export class EmailProvider {
  get name() {
    throw new Error('EmailProvider.name getter must be implemented');
  }

  isConfigured() {
    throw new Error('EmailProvider.isConfigured() must be implemented');
  }

  /**
   * @param {{ to: string, subject: string, html: string, text?: string }} _payload
   * @returns {Promise<{ sent: boolean, status: string, provider: string, messageId?: string, reason?: string }>}
   */
  async sendEmail(_payload) {
    throw new Error('EmailProvider.sendEmail() must be implemented');
  }
}
