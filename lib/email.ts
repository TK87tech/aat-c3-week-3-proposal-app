import { q } from './db';
import { AppError } from './errors';

/** Only the simulated sender exists. It saves the email in the database and nothing leaves. The final wording comes with step 5. */
export interface Email { reference: string; to: string; subject: string; body: string; pdf: Buffer; pdfSha256: string }
export type Sender = (e: Email) => Promise<{ id: string }>;

/** The provider clearly said no, so nothing was sent and a retry is safe. Any other error means "we do not know". */
export class SendRefused extends Error {}

export const simulatedSender: Sender = async (e) => {
  const [row] = await q<{ id: string }>('insert into simulated_outbox (reference, recipient, subject, body, pdf_sha256) values ($1, $2, $3, $4, $5) returning id', [e.reference, e.to, e.subject, e.body, e.pdfSha256]);
  return { id: `simulated-${row.id}` };
};

export function currentSender(): Sender {
  const mode = process.env.EMAIL_MODE || 'simulated';
  if (mode === 'simulated') return simulatedSender;
  if (mode === 'gmail') throw new AppError(503, 'Sending with Gmail is not built yet. Set EMAIL_MODE to simulated.', 'email_not_ready');
  throw new AppError(500, 'EMAIL_MODE must be "simulated" or "gmail".', 'email_mode');
}
