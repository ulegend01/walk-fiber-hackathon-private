// A synthetic Fiber JSON-RPC service for ISOLATED browser tests only. It moves nothing real and never talks to a network.
//   node tools/admin-e2e/mock-fiber-rpc.mjs [port]     -> /a is the "faucet node", /b is "Walk's node"; paying a /b invoice from /a marks it Paid.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8990); const CKB = 100_000_000n;
const invoices = new Map(); const byHash = new Map(); const payments = new Map(); let seq = 0;
const state = { a: { local: 395n * CKB, remote: 4n * CKB }, b: { local: 4n * CKB, remote: 395n * CKB } };
const hex = n => `0x${BigInt(n).toString(16)}`;
const handlers = {
  list_channels: node => ({ channels: [{ state: { state_name: 'ChannelReady' }, local_balance: hex(state[node].local), remote_balance: hex(state[node].remote) }] }),
  new_invoice: (node, p) => { seq += 1; const hash = `0x${createHash('sha256').update(randomBytes(8)).digest('hex')}`; const address = `fibt-mock-${seq}-${hash.slice(2, 26)}`; const inv = { address, hash, amount: BigInt(p.amount), status: 'Open', ts: Date.now(), expiry: BigInt(p.expiry ?? '0x15180') }; invoices.set(address, inv); byHash.set(hash, inv); return { invoice_address: address, invoice: { currency: 'Fibt', amount: hex(inv.amount), data: { payment_hash: hash, timestamp: hex(inv.ts), attrs: [{ expiry_time: hex(inv.expiry) }] } } }; },
  parse_invoice: (node, p) => { const i = invoices.get(p.invoice); if (!i) throw new Error('unknown invoice'); return { invoice: { currency: 'Fibt', amount: hex(i.amount), data: { payment_hash: i.hash, timestamp: hex(i.ts), attrs: [{ expiry_time: hex(i.expiry) }] } } }; },
  get_invoice: (node, p) => { const i = byHash.get(p.payment_hash); if (!i) throw Object.assign(new Error('invoice not found'), { rpc: true }); return { status: i.status }; },
  send_payment: (node, p) => { const i = invoices.get(p.invoice); if (!i) throw new Error('no route to unknown invoice'); i.status = 'Paid'; payments.set(i.hash, 'Success'); state.a.local -= i.amount; state.b.local += i.amount; state.a.remote += i.amount; state.b.remote -= i.amount; return { status: 'Success', payment_hash: i.hash }; },
  get_payment: (node, p) => { const s = payments.get(p.payment_hash); if (!s) throw new Error('payment not found'); return { status: s }; },
  node_info: () => ({ version: 'mock' }),
};
createServer((req, res) => {
  const expire = req.url.match(/^\/_expire\/(.+)$/); if (expire) { const i = invoices.get(decodeURIComponent(expire[1])); if (i) i.ts = Date.now() - 3 * 86_400_000; res.end(i ? 'expired' : 'unknown'); return; }
  let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
    const node = req.url.startsWith('/a') ? 'a' : 'b';
    try { const { id, method, params } = JSON.parse(body); const fn = handlers[method]; if (!fn) throw new Error(`method ${method} not supported by the mock`); const result = fn(node, params?.[0] ?? {}); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ jsonrpc: '2.0', id, result })); }
    catch (error) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -1, message: error.message } })); }
  });
}).listen(port, '127.0.0.1', () => console.log(`mock Fiber RPC on ${port}`));
