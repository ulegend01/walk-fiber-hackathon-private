const HASH_256 = /^0x[0-9a-fA-F]{64}$/;

export class FiberClient {
  constructor({ rpcUrl, fetchImpl = fetch }) {
    const url = new URL(rpcUrl);
    if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) {
      throw new Error('Fiber RPC must remain bound to a loopback host.');
    }
    this.rpcUrl = url.toString();
    this.fetch = fetchImpl;
    this.nextId = 1;
  }

  async call(method, params) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await this.fetch(this.rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params: params === undefined ? [] : [params] }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Fiber RPC HTTP ${response.status}`);
      const payload = await response.json();
      if (payload.error) { const error = new Error(`Fiber RPC ${method}: ${payload.error.message ?? 'unknown error'}`); error.rpc = true; throw error; }
      return payload.result;
    } finally {
      clearTimeout(timeout);
    }
  }

  nodeInfo() {
    return this.call('node_info');
  }

  async listChannels() {
    const result = await this.call('list_channels', { include_closed: true });
    return result.channels ?? result;
  }

  async createFundingInvoice({ amountShannons, description }) {
    return this.call('new_invoice', {
      amount: toHex(amountShannons),
      currency: 'Fibt',
      description,
      expiry: '0x15180',
      final_expiry_delta: '0x36ee800',
      hash_algorithm: 'sha256',
    });
  }

  getInvoice(paymentHash) {
    assertHash(paymentHash);
    return this.call('get_invoice', { payment_hash: paymentHash });
  }

  parseInvoice(invoice) {
    return this.call('parse_invoice', { invoice });
  }

  sendPayment(invoice) {
    return this.call('send_payment', { invoice, timeout: '0x78', max_fee_rate: '0x5' });
  }

  getPayment(paymentHash) {
    assertHash(paymentHash);
    return this.call('get_payment', { payment_hash: paymentHash });
  }
}

export function toHex(decimal) {
  if (!/^\d+$/.test(String(decimal)) || BigInt(decimal) <= 0n) throw new Error('Amount must be positive shannons.');
  return `0x${BigInt(decimal).toString(16)}`;
}

export function fromHex(hex) {
  if (!/^0x[0-9a-fA-F]+$/.test(String(hex))) throw new Error('Invalid hexadecimal amount.');
  return BigInt(hex).toString(10);
}

function assertHash(value) {
  if (!HASH_256.test(String(value))) throw new Error('Invalid Fiber payment hash.');
}
