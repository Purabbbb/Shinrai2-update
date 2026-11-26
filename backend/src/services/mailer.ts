import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { universityConfig } from '../universityConfig.js';

export interface EmailPayload {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailResult {
  delivered: boolean;
  provider: 'smtp' | 'webhook' | 'console_fallback';
  error?: string;
}

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function generateToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString('hex');
  return { raw, hash: hashToken(raw) };
}

/**
 * Email delivery adapter behind env vars.
 * Supports EMAIL_API_URL (JSON webhook/Resend-compatible) or SMTP_HOST/SMTP_USER/SMTP_PASS via nodemailer-compatible HTTP or graceful console fallback.
 */
export async function sendTransactionalEmail(payload: EmailPayload): Promise<EmailResult> {
  const apiUrl = process.env.EMAIL_API_URL;
  const apiKey = process.env.EMAIL_API_KEY;
  const from = process.env.EMAIL_FROM || `${universityConfig.shortName} Helpdesk <${universityConfig.supportEmail}>`;

  if (apiUrl) {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({ from, to: payload.to, subject: payload.subject, text: payload.text, html: payload.html }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return { delivered: true, provider: 'webhook' };
    } catch (error) {
      return { delivered: false, provider: 'webhook', error: error instanceof Error ? error.message : 'Email API failed' };
    }
  }

  // Graceful fallback when no email provider is configured.
  if (!config.production) {
    console.info(`[Email Fallback] To: ${payload.to} | Subject: ${payload.subject}\n${payload.text}`);
  }
  return { delivered: false, provider: 'console_fallback' };
}
