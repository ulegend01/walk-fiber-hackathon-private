import assert from 'node:assert/strict';

import { FiberClient } from '../src/fiber-client.mjs';

const rpcUrl = process.env.WALK_FIBER_RPC_URL ?? 'http://127.0.0.1:8237/';
const client = new FiberClient({ rpcUrl });
const knownPaidHash = '0x8a5b39068468af1ce71390508433708b3037731ced93e699577ea6b852b4539b';

const known = await client.getInvoice(knownPaidHash);
assert.equal(known.status, 'Paid', 'Known payment evidence must remain Paid');

const created = await client.createFundingInvoice({
  amountShannons: '100000000',
  description: 'Walk backend live sponsor-invoice smoke test',
});
const paymentHash = created.invoice?.data?.payment_hash;
assert.match(paymentHash, /^0x[0-9a-f]{64}$/i);
const stored = await client.getInvoice(paymentHash);
assert.equal(stored.status, 'Open');
assert.equal(created.invoice.amount, '0x5f5e100');

console.log(JSON.stringify({ knownPaymentStatus: known.status, newInvoiceStatus: stored.status, paymentHash, amountShannons: '100000000' }));
