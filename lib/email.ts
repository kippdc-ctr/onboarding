import "server-only";
import nodemailer from "nodemailer";

// Email goes out through any SMTP account (Gmail/Google Workspace, Outlook, or a sending service).
// Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and optionally EMAIL_FROM.

export function emailConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export function fromAddress(): string {
  return process.env.EMAIL_FROM || process.env.SMTP_USER || "";
}

function transport() {
  const port = Number(process.env.SMTP_PORT) || 587;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  });
}

/**
 * Sends one message to many people without showing anyone's address to the others (Bcc, in batches).
 * Returns how many addresses it went to, or throws with a plain-language reason.
 */
export async function sendToMany(recipients: string[], subject: string, text: string, html: string): Promise<number> {
  if (!emailConfigured()) throw new Error("Email isn't set up yet.");
  const list = [...new Set(recipients.map((r) => r.trim().toLowerCase()).filter((r) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r)))];
  if (!list.length) return 0;
  const t = transport();
  let sent = 0;
  try {
    for (let i = 0; i < list.length; i += 40) {
      const bcc = list.slice(i, i + 40);
      await t.sendMail({ from: fromAddress(), to: fromAddress(), bcc, subject, text, html });
      sent += bcc.length;
    }
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (sent) throw new Error(`Sent to ${sent} people, then the email service stopped: ${msg.slice(0, 160)}`);
    if (/auth|535|534|login|credentials/i.test(msg)) throw new Error("The email account rejected the sign-in. Check SMTP_USER and SMTP_PASS (for Gmail, use an app password).");
    throw new Error(`Couldn't send: ${msg.slice(0, 200)}`);
  } finally {
    t.close();
  }
  return sent;
}
