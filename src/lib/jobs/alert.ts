import 'server-only';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { logRun } from '@/lib/db/jobs';

const FROM = 'Catholica <onboarding@resend.dev>';

/** Emails ALERT_EMAIL. Without RESEND_API_KEY (or ALERT_EMAIL) the alert is only recorded in job_runs. */
export async function sendAlert(subject: string, body: string, job: 'readings' | 'bulletin' = 'readings'): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.ALERT_EMAIL;
  if (!key || !to) {
    await logRun(job, 'error', `ALERT (not emailed): ${subject}\n${body}`);
    return;
  }
  const { error } = await new Resend(key).emails.send({
    from: FROM,
    to,
    subject,
    text: body,
  });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

/**
 * Sends the Saturday Sunday-prep email to SUNDAY_EMAIL (or ALERT_EMAIL). False, without sending, when Resend or an
 * address isn't set. Resend's shared sender only delivers to the Resend account's own address.
 */
export async function sendSundayEmail(email: {
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Uint8Array }[];
}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.SUNDAY_EMAIL || process.env.ALERT_EMAIL;
  if (!key || !to) return false;
  const attachments = email.attachments?.map((a) => ({ filename: a.filename, content: Buffer.from(a.content) }));
  const { error } = await new Resend(key).emails.send({ from: FROM, to, ...email, attachments });
  if (error) throw new Error(`Resend failed: ${error.message}`);
  return true;
}

/**
 * Sends the Sunday prep e-book to KINDLE_EMAIL (the reader's Send to Kindle address). Amazon only accepts mail from
 * senders on the reader's Approved Personal Document E-mail List, and Resend's shared sender can't reach other
 * addresses, so it goes out one of two ways:
 * - GMAIL_USER + GMAIL_APP_PASSWORD: from the reader's own Gmail over SMTP (a Google app password).
 * - RESEND_FROM: from an address on a domain verified in Resend, e.g. "Catholica <prep@example.com>".
 * False, without sending, when KINDLE_EMAIL or a sender isn't set.
 */
export async function sendToKindle(book: { filename: string; content: Uint8Array }, subject: string): Promise<boolean> {
  const to = process.env.KINDLE_EMAIL;
  if (!to) return false;
  const attachment = { filename: book.filename, content: Buffer.from(book.content) };
  const text = 'Sunday prep from Catholica, for your Kindle.';
  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD;
  if (gmailUser && gmailPass) {
    const transport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: gmailUser, pass: gmailPass.replace(/\s+/g, '') },
    });
    await transport.sendMail({ from: gmailUser, to, subject, text, attachments: [attachment] });
    return true;
  }
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (key && from) {
    const { error } = await new Resend(key).emails.send({ from, to, subject, text, attachments: [attachment] });
    if (error) throw new Error(`Resend failed: ${error.message}`);
    return true;
  }
  return false;
}
