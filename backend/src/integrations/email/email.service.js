import { env } from '../../config/environment.js';
import { ResendEmailProvider } from './resend.provider.js';

class EmailService {
  constructor(provider) {
    this.provider = provider;
  }

  getStatus() {
    return {
      provider: this.provider.name,
      configured: this.provider.isConfigured(),
      status: this.provider.isConfigured() ? 'configured' : 'pending_configuration'
    };
  }

  async sendVerificationEmail({ to, name, token }) {
    const verifyUrl = `${env.frontendBaseUrl}/verify-email?token=${encodeURIComponent(token)}`;
    return this.provider.sendEmail({
      to,
      subject: 'Verify your ExportMate AI email address',
      html: `<p>Hello ${name},</p><p>Please verify your email address by visiting <a href="${verifyUrl}">${verifyUrl}</a> or submitting your verification token.</p>`,
      text: `Hello ${name},\n\nVerify your email address at: ${verifyUrl}`
    });
  }

  async sendPasswordResetEmail({ to, name, token }) {
    const resetUrl = `${env.frontendBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
    return this.provider.sendEmail({
      to,
      subject: 'Reset your ExportMate AI password',
      html: `<p>Hello ${name},</p><p>Use the following link to reset your password (valid for 1 hour): <a href="${resetUrl}">${resetUrl}</a></p>`,
      text: `Hello ${name},\n\nReset your password at: ${resetUrl}`
    });
  }
}

export const emailService = new EmailService(new ResendEmailProvider());
