import { env } from '../../config/environment.js';
import { logger } from '../../config/logger.js';
import { EmailProvider } from './emailProvider.interface.js';

/**
 * Resend REST API email provider.
 * Honestly reports `pending_integration` when RESEND_API_KEY or EMAIL_FROM is not configured.
 */
export class ResendEmailProvider extends EmailProvider {
  get name() {
    return 'resend';
  }

  isConfigured() {
    return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
  }

  async sendEmail({ to, subject, html, text }) {
    if (!this.isConfigured()) {
      logger.warn(
        { provider: this.name, to },
        'Email delivery skipped: RESEND_API_KEY or EMAIL_FROM is not configured (integration pending)'
      );
      return {
        sent: false,
        status: 'pending_integration',
        provider: this.name,
        reason: 'RESEND_API_KEY and EMAIL_FROM are not configured'
      };
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [to],
        subject,
        html,
        text
      })
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown Resend API error');
      logger.error(
        { provider: this.name, statusCode: response.status, errorText },
        'Failed to deliver email via Resend'
      );
      return {
        sent: false,
        status: 'delivery_failed',
        provider: this.name,
        reason: `Resend API responded with HTTP ${response.status}`
      };
    }

    const data = await response.json();
    return {
      sent: true,
      status: 'sent',
      provider: this.name,
      messageId: data.id
    };
  }
}
