// Creates ONE testnet receive invoice on a loopback Fiber node that stands in for the participant's wallet.
// Usage: node backend/src/create-participant-invoice.mjs --rpc http://127.0.0.1:8227/ --amount-shannons 100000000
// The invoice is written to ignored backend/runtime/participant-invoice.txt; only its payment hash is printed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { FiberClient } from './fiber-client.mjs';
import { verifyFiberTestnetNetwork } from './network-guard.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, index, all) => {
  if (value.startsWith('--')) pairs.push([value.slice(2), all[index + 1]]);
  return pairs;
}, []));
const amount = String(args['amount-shannons'] ?? '');
if (!/^\d+$/.test(amount) || BigInt(amount) < 1n || BigInt(amount) > 100_000_000n) {
  throw new Error('--amount-shannons is required and is capped at 100000000 (1 testnet CKB) for this helper.');
}
const fiber = new FiberClient({ rpcUrl: args.rpc ?? 'http://127.0.0.1:8227/' });
await verifyFiberTestnetNetwork(fiber);
const created = await fiber.createFundingInvoice({ amountShannons: amount, description: 'Walk testnet participant payout' });
const hash = created.invoice?.data?.payment_hash;
if (!created.invoice_address || !/^0x[0-9a-f]{64}$/i.test(String(hash))) throw new Error('Fiber did not return a valid invoice.');
const directory = resolve('backend', 'runtime');
mkdirSync(directory, { recursive: true });
writeFileSync(resolve(directory, 'participant-invoice.txt'), created.invoice_address, { mode: 0o600 });
console.log(JSON.stringify({ currency: created.invoice.currency, amountShannons: amount, paymentHash: hash, file: 'backend/runtime/participant-invoice.txt' }));
