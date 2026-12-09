/**
 * Cleans text that was pasted or scanned from a QR code into a Fiber invoice string.
 * The backend remains the authority (it parses the invoice on its own node); this only removes
 * accidental whitespace and URI prefixes, and stops obvious mistakes before a claim is sent.
 */
export type InvoiceInput = { invoice: string; error: null } | { invoice: ''; error: string };

export function normalizePayoutInvoice(raw: string): InvoiceInput {
  let text = String(raw ?? '').replace(/\s+/g, '');
  text = text.replace(/^(fiber|ckb|fibt|lightning):(?=fib)/i, '');
  if (!text) return { invoice: '', error: 'Paste or scan a CKB testnet invoice.' };
  if (/^fibb/i.test(text)) return { invoice: '', error: 'That is a mainnet invoice. This demonstration only pays CKB testnet invoices (they start with fibt).' };
  if (!/^fibt[0-9a-z]+$/i.test(text) || text.length < 40) return { invoice: '', error: 'That does not look like a CKB testnet invoice. It should start with fibt.' };
  if (text.length > 4096) return { invoice: '', error: 'That text is too long to be an invoice.' };
  return { invoice: text, error: null };
}
