import { id } from './security.mjs';

/** Plain-language capabilities the founder manages. Internal role names stay out of ordinary workflows. */
export const CAPABILITIES = {
  wallet: 'Can use Walk Wallet',
  faucet: 'Can receive testnet CKB',
  sponsor: 'Can sponsor campaigns',
  participate: 'Can participate in sponsored challenges',
  review: 'Can review campaign evidence',
  admin: 'Can administer Walk',
};
export const DEFAULT_SETTINGS = {
  walletAccess: 'approved',            // approved | everyone
  campaignAccess: 'approved',          // approved | wallet_users | funded_wallets
  rewardParticipation: 'approved',     // approved | wallet_users | everyone
  newSponsorCap: { mode: 'none', shannons: '0' },   // applied to automatically-enabled sponsors: none = no artificial cap
  faucetRequireTicket: false,          // true: only requests opened from inside Walk (ownership proof) are paid
};
const CHOICES = { walletAccess: ['approved', 'everyone'], campaignAccess: ['approved', 'wallet_users', 'funded_wallets'], rewardParticipation: ['approved', 'wallet_users', 'everyone'] };
const bad = message => Object.assign(new Error(message), { status: 400 });

/** Effective permissions = explicit grants + default policy, minus restrictions. Restrictions always win. */
export class AccessPolicy {
  constructor(db, { rolesOf, now = () => new Date() }) { this.db = db; this.rolesOf = rolesOf; this.now = now; }
  iso() { return this.now().toISOString(); }
  settings() {
    const out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    for (const row of this.db.prepare('SELECT key,value_json FROM platform_settings').all()) { try { out[row.key] = JSON.parse(row.value_json); } catch { /* keep default */ } }
    return out;
  }
  updateSettings(actorId, patch) {
    const before = this.settings(); const next = {};
    for (const [key, choices] of Object.entries(CHOICES)) if (patch[key] !== undefined) { if (!choices.includes(patch[key])) throw bad(`Unknown option for ${key}.`); next[key] = patch[key]; }
    if (patch.faucetRequireTicket !== undefined) next.faucetRequireTicket = Boolean(patch.faucetRequireTicket);
    if (patch.newSponsorCap !== undefined) {
      const mode = patch.newSponsorCap.mode === 'capped' ? 'capped' : 'none';
      if (mode === 'capped' && !/^[1-9]\d*$/.test(String(patch.newSponsorCap.shannons))) throw bad('Give the default sponsor allowance in CKB.');
      next.newSponsorCap = { mode, shannons: mode === 'capped' ? String(patch.newSponsorCap.shannons) : '0' };
    }
    const write = this.db.prepare('INSERT INTO platform_settings (key,value_json,updated_by,updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by=excluded.updated_by,updated_at=excluded.updated_at');
    for (const [key, value] of Object.entries(next)) write.run(key, JSON.stringify(value), actorId, this.iso());
    return { before, after: this.settings() };
  }
  restrictionOf(userId, capability) { return this.db.prepare('SELECT * FROM user_restrictions WHERE user_id=? AND capability=? AND lifted_at IS NULL').get(userId, capability) ?? null; }
  restrict(actorId, userId, capability, reason) {
    this.db.prepare('INSERT INTO user_restrictions (user_id,capability,reason,created_by,created_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id,capability) DO UPDATE SET reason=excluded.reason,created_by=excluded.created_by,created_at=excluded.created_at,lifted_at=NULL,lifted_by=NULL').run(userId, capability, reason, actorId, this.iso());
  }
  lift(actorId, userId, capability) { this.db.prepare('UPDATE user_restrictions SET lifted_at=?,lifted_by=? WHERE user_id=? AND capability=? AND lifted_at IS NULL').run(this.iso(), actorId, userId, capability); }
  hasFundedWallet(userId) {
    return Boolean(this.db.prepare("SELECT 1 FROM wallet_deposits WHERE user_id=? AND status='credited' UNION SELECT 1 FROM wallet_ledger WHERE account=? AND delta_shannons>0 LIMIT 1").get(userId, `user:${userId}:available`));
  }
  /** → { allowed, source: 'restricted'|'granted'|'default'|'inherited'|'none', detail } */
  resolve(userId, capability) {
    const restriction = this.restrictionOf(userId, capability); const roles = this.rolesOf(userId); const s = this.settings();
    if (restriction) return { allowed: false, source: 'restricted', detail: restriction.reason || 'Restricted by an administrator.' };
    const wallet = capability === 'wallet' ? null : this.resolve(userId, 'wallet');
    switch (capability) {
      case 'wallet':
        if (roles.has('wallet_user')) return { allowed: true, source: 'granted', detail: 'Approved directly.' };
        if (s.walletAccess === 'everyone') return { allowed: true, source: 'default', detail: 'Everyone can use the wallet (default policy).' };
        return { allowed: false, source: 'none', detail: 'Wallet access is by approval.' };
      case 'faucet':
        return wallet.allowed ? { allowed: true, source: 'inherited', detail: 'Included with wallet access.' } : { allowed: false, source: 'none', detail: 'Needs wallet access.' };
      case 'sponsor':
        if (roles.has('sponsor')) return { allowed: true, source: 'granted', detail: 'Approved directly.' };
        if (s.campaignAccess === 'wallet_users' && wallet.allowed) return { allowed: true, source: 'default', detail: 'Wallet users can sponsor (default policy).' };
        if (s.campaignAccess === 'funded_wallets' && wallet.allowed && this.hasFundedWallet(userId)) return { allowed: true, source: 'default', detail: 'Users with a funded wallet can sponsor (default policy).' };
        return { allowed: false, source: 'none', detail: s.campaignAccess === 'funded_wallets' ? 'Needs a funded wallet or approval.' : 'Sponsoring is by approval.' };
      case 'participate':
        if (!wallet.allowed) return { allowed: false, source: 'none', detail: 'Needs wallet access to receive rewards.' };
        if (roles.has('reward_participant')) return { allowed: true, source: 'granted', detail: 'Approved directly.' };
        if (s.rewardParticipation === 'everyone' || s.rewardParticipation === 'wallet_users') return { allowed: true, source: 'default', detail: 'Wallet users can take part (default policy).' };
        return { allowed: false, source: 'none', detail: 'Reward participation is by approval.' };
      case 'review':
        return roles.has('reviewer') ? { allowed: true, source: 'granted', detail: 'Approved directly (a sponsor can always review their own campaigns).' } : { allowed: false, source: 'none', detail: 'Not a reviewer.' };
      case 'admin':
        return roles.has('super_admin') ? { allowed: true, source: 'granted', detail: 'Super administrator.' } : roles.has('admin') ? { allowed: true, source: 'granted', detail: 'Administrator.' } : { allowed: false, source: 'none', detail: 'Not an administrator.' };
      default: throw bad('Unknown capability.');
    }
  }
  can(userId, capability) { return this.resolve(userId, capability).allowed; }
  all(userId) { return Object.fromEntries(Object.keys(CAPABILITIES).map(cap => [cap, { label: CAPABILITIES[cap], ...this.resolve(userId, cap) }])); }
  newId() { return id('acc'); }
}
