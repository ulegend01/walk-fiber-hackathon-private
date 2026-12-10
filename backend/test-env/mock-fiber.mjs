// Synthetic Fiber stand-in for the isolated campaign test environment. It never talks to a network and moves no real funds.
export class MockFiber {
  constructor() { this.n = 0; this.own = new Map(); this.paid = new Set(); this.autoPay = true; }
  async createFundingInvoice({ amountShannons }) {
    this.n += 1;
    const hash = `0x${String(this.n).padStart(64, '0')}`;
    this.own.set(hash, { address: `fixture-invoice-${this.n}`, amount: BigInt(amountShannons) });
    if (this.autoPay) this.paid.add(hash);
    return { invoice_address: `fixture-invoice-${this.n}`, invoice: { currency: 'Fibt', amount: `0x${BigInt(amountShannons).toString(16)}`, data: { payment_hash: hash } } };
  }
  async newDeposit(amount) { return this.createFundingInvoice({ amountShannons: amount }); }
  async getInvoice(hash) {
    if (this.own.has(hash)) return { status: this.paid.has(hash) ? 'Paid' : 'Open' };
    const error = new Error('Fiber RPC get_invoice: invoice not found'); error.rpc = true; throw error;
  }
  async parseInvoice(invoice) {
    for (const [hash, info] of this.own) if (info.address === invoice) return { invoice: { currency: 'Fibt', amount: `0x${info.amount.toString(16)}`, data: { payment_hash: hash } } };
    throw new Error('unknown fixture invoice');
  }
  async listChannels() { return [{ state: { state_name: 'ChannelReady' }, local_balance: `0x${(50_000_000_000n).toString(16)}`, remote_balance: '0x0' }]; }
  async getPayment() { const error = new Error('Fiber RPC get_payment: not found'); error.rpc = true; throw error; }
  async sendPayment() { throw new Error('The fixture environment never sends real payments.'); }
}
