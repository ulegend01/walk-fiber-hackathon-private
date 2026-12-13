import { createHash, randomBytes } from 'node:crypto';

import { AccessPolicy, CAPABILITIES } from './access.mjs';
import { transaction } from './database.mjs';
import { id, opaqueToken, sha256, verifyPassword } from './security.mjs';
import { newSecret, otpauthUri, seal, unseal, verifyTotp } from './totp.mjs';

/** Who an account belongs to. Only independent_tester and ordinary_user count as independent users. */
export const COHORTS = ['founder_owner', 'team_member', 'internal_tester', 'assisted_tester', 'independent_tester', 'ordinary_user', 'synthetic', 'unclassified'];
export const ROLES = ['wallet_user', 'sponsor', 'reviewer', 'reward_participant', 'admin', 'super_admin'];
export const ROLE_INFO = {
  wallet_user: 'Testnet wallet user: may open the Walk Wallet, deposit, claim and withdraw testnet CKB.',
  sponsor: 'Campaign sponsor: may create and fund sponsored campaigns within an allowance.',
  reviewer: 'Evidence reviewer: may review activity evidence for campaigns in the policy.',
  reward_participant: 'Sponsored reward participant: may submit activity evidence and claim in sponsored campaigns.',
  admin: 'Platform administrator: operates users, approvals, faucet allowances and feedback. Cannot grant admin roles.',
  super_admin: 'Super administrator (owner): all administrator powers plus admin roles, uncapped sponsor allowances and faucet budget.',
};
/** A sponsor allowance above this needs a super administrator (1 CKB = 100,000,000 shannons). */
export const ADMIN_MAX_CAP_SHANNONS = 1_000_000_000n;
const SESSION_IDLE_MS = 30 * 60_000, SESSION_MAX_MS = 8 * 3_600_000;
const forbidden = message => Object.assign(new Error(message), { status: 403 });
const unauthorized = message => Object.assign(new Error(message), { status: 401 });
const badRequest = message => Object.assign(new Error(message), { status: 400 });
const notFound = message => Object.assign(new Error(message), { status: 404 });
const conflict = message => Object.assign(new Error(message), { status: 409 });

export class AdminService {
  constructor({ service, adminKey, faucet = null, fiber = null, now = () => new Date() }) {
    this.service = service; this.db = service.db; this.adminKey = Buffer.isBuffer(adminKey) ? adminKey : Buffer.from(String(adminKey), 'hex'); this.faucet = faucet; this.fiber = fiber; this.now = now;
    this.failures = new Map();
    this.access = new AccessPolicy(this.db, { rolesOf: userId => this.rolesOf(userId), now: () => this.now() });
  }
  iso() { return this.now().toISOString(); }

  // ---------------------------------------------------------------- roles
  /** Active roles, from the role table plus the grants Walk had before roles existed (read-only legacy view). */
  rolesOf(userId) {
    const set = new Set(this.db.prepare('SELECT role FROM user_roles WHERE user_id=? AND revoked_at IS NULL').all(userId).map(row => row.role));
    const legacy = this.db.prepare(`SELECT
      EXISTS(SELECT 1 FROM wallet_access WHERE user_id=?) wallet,
      EXISTS(SELECT 1 FROM sponsor_grants g JOIN users u ON u.id=g.user_id WHERE g.user_id=? AND g.revoked_at IS NULL AND u.role='sponsor') sponsor`).get(userId, userId);
    if (legacy.wallet) set.add('wallet_user');
    if (legacy.sponsor) set.add('sponsor');
    if (set.has('super_admin')) set.add('admin');
    return set;
  }
  has(userId, role) { return this.rolesOf(userId).has(role); }
  /** Effective capability by internal name: explicit grants plus default policy, minus restrictions. */
  hasCapability(userId, name) {
    const cap = { wallet_user: 'wallet', sponsor: 'sponsor', reward_participant: 'participate', reviewer: 'review', admin: 'admin' }[name];
    if (name === 'super_admin') return this.rolesOf(userId).has('super_admin');
    return cap ? this.access.can(userId, cap) : false;
  }
  /** Creates the sponsor allowance row for a user the DEFAULT POLICY allows to sponsor. Existing rows are never changed. */
  ensurePolicyGrant(userId) {
    if (this.db.prepare('SELECT 1 FROM sponsor_grants WHERE user_id=?').get(userId) || !this.access.can(userId, 'sponsor')) return false;
    const cfg = this.access.settings().newSponsorCap; const now = this.iso();
    transaction(this.db, () => {
      this.db.prepare("INSERT INTO sponsor_grants (user_id,network,budget_cap_shannons,allocated_shannons,granted_at,cap_mode) VALUES (?,'testnet',?,'0',?,?)").run(userId, cfg.mode === 'capped' ? cfg.shannons : '0', now, cfg.mode);
      this.db.prepare("UPDATE users SET role='sponsor' WHERE id=? AND role='user'").run(userId);
      this.db.prepare('INSERT INTO sponsor_allowance_events (id,user_id,kind,after_cap,after_mode,actor_id,reason,created_at) VALUES (?,?,?,?,?,?,?,?)').run(id('sae'), userId, 'granted', cfg.mode === 'capped' ? cfg.shannons : null, cfg.mode, 'policy', 'default access policy', now);
    });
    return true;
  }
  /** Plain-language on/off for one capability. Handles grants, default-policy restrictions and funds safety. */
  setCapability(actor, userId, capability, on, input = {}) {
    this.requireRole(actor, 'admin'); const reason = this.reasonOf(input);
    if (!['wallet', 'faucet', 'sponsor', 'participate', 'review'].includes(capability)) throw badRequest('Admins are managed separately under Settings.');
    const before = this.access.resolve(userId, capability); const roleName = { wallet: 'wallet_user', sponsor: 'sponsor', participate: 'reward_participant', review: 'reviewer' }[capability];
    try {
      if (on) {
        this.access.lift(actor.id, userId, capability);
        if (!this.access.can(userId, capability) && roleName) this.grantRole(actor, userId, roleName, { reason, capShannons: input.capShannons, capMode: input.capMode });
        else if (!this.access.can(userId, capability)) throw conflict('Turn on wallet access first.');
      } else {
        if (roleName && this.has(userId, roleName)) this.revokeRole(actor, userId, roleName, { reason });
        if (capability === 'wallet' && this.access.can(userId, 'wallet')) { const funds = this.service.wallet.available(userId); if (funds > 0n) throw conflict('This account still holds wallet funds. Ask them to withdraw first; restricting now would lock the money.'); }
        if (this.access.can(userId, capability)) this.access.restrict(actor.id, userId, capability, reason);
      }
      const after = this.access.resolve(userId, capability);
      this.audit(actor, on ? 'permission_enabled' : 'permission_removed', 'user', userId, 'success', reason, { [capability]: before }, { [capability]: after });
      return { permissions: this.access.all(userId) };
    } catch (error) { this.audit(actor, on ? 'permission_enabled' : 'permission_removed', 'user', userId, 'denied', reason, { [capability]: before }, { error: error.message }); throw error; }
  }
  updatePolicy(actor, patch, input) {
    this.requireRole(actor, 'admin'); const reason = this.reasonOf(input);
    const widening = patch.newSponsorCap?.mode === 'none' || patch.campaignAccess === 'wallet_users' || patch.campaignAccess === 'funded_wallets' || patch.walletAccess === 'everyone' || patch.rewardParticipation === 'wallet_users' || patch.rewardParticipation === 'everyone' || patch.faucetRequireTicket === false;
    if (widening) { this.requireRole(actor, 'super_admin'); this.confirmPassword(actor, input); }
    const { before, after } = this.access.updateSettings(actor.id, patch);
    this.audit(actor, 'default_policy_changed', 'platform', 'access', 'success', reason, before, after);
    return { settings: after };
  }
  requireRole(user, role) { if (!user || !this.has(user.id, role)) throw forbidden('You do not have permission for this action.'); }

  audit(actor, action, targetType, targetId, outcome, reason, before, after) {
    this.db.prepare('INSERT INTO admin_audit (id,actor_id,action,target_type,target_id,outcome,reason,before_json,after_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id('aud'), actor?.id ?? null, action, targetType ?? null, targetId ?? null, outcome, reason ?? null,
        before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after), this.iso());
  }
  reasonOf(input) { const reason = String(input?.reason ?? '').trim(); if (reason.length < 5) throw badRequest('Give a reason of at least 5 characters for this change.'); return reason.slice(0, 300); }
  /** Recent-authentication window: a correct password opens a 10-minute window for related sensitive changes.
   *  Critical operations (administrator roles) always ask again. Read-only actions never ask. */
  confirmPassword(actor, input, { critical = false } = {}) {
    const given = String(input?.confirmPassword ?? '');
    if (!given && !critical && actor.stepUpUntil && new Date(actor.stepUpUntil).getTime() > this.now().getTime()) return;
    const row = this.db.prepare('SELECT password_hash FROM users WHERE id=?').get(actor.id);
    if (!given || !verifyPassword(given, row.password_hash)) {
      if (given) this.audit(actor, 'step_up_failed', 'user', actor.id, 'denied');
      throw Object.assign(forbidden(critical ? 'This is a critical change: re-enter your password.' : 'Re-enter your password to continue. It stays valid for 10 minutes.'), { code: 'step_up_required', critical });
    }
    if (actor.sessionHash) { actor.stepUpUntil = new Date(this.now().getTime() + 10 * 60_000).toISOString(); this.db.prepare('UPDATE admin_sessions SET step_up_until=? WHERE token_hash=?').run(actor.stepUpUntil, actor.sessionHash); }
  }

  // ---------------------------------------------------------------- authentication (password + authenticator code)
  loginThrottle(key) {
    const entry = this.failures.get(key) ?? []; const cutoff = this.now().getTime() - 10 * 60_000;
    const recent = entry.filter(t => t > cutoff); this.failures.set(key, recent);
    if (recent.length >= 5) throw Object.assign(new Error('Too many attempts. Wait ten minutes and try again.'), { status: 429 });
  }
  login(input, client = 'unknown') {
    const email = String(input.email ?? '').trim().toLowerCase();
    const key = `${email}|${client}`; this.loginThrottle(key); this.loginThrottle(`global|${client}`);
    const fail = reason => { for (const k of [key, `global|${client}`]) this.failures.set(k, [...(this.failures.get(k) ?? []), this.now().getTime()]); this.audit(null, 'admin_login', 'user', email.slice(0, 60), 'denied', reason); throw unauthorized('Sign-in failed. Check your email, password and authenticator code.'); };
    const user = this.db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!user || !verifyPassword(String(input.password ?? ''), user.password_hash)) return fail('credentials');
    if (!this.has(user.id, 'admin')) return fail('not an administrator');
    const credential = this.db.prepare('SELECT * FROM admin_credentials WHERE user_id=?').get(user.id);
    if (!credential) return fail('no authenticator enrolled');
    const secret = unseal(credential.totp_secret_enc, this.adminKey);
    const step = verifyTotp(secret, String(input.code ?? '').trim(), this.now().getTime());
    if (step === null || step <= credential.last_totp_step) return fail('bad or reused code');
    this.db.prepare('UPDATE admin_credentials SET last_totp_step=?, totp_confirmed=1 WHERE user_id=?').run(step, user.id);
    this.failures.delete(key);
    const token = opaqueToken(); const created = this.now();
    this.db.prepare('INSERT INTO admin_sessions (token_hash,user_id,created_at,last_seen_at,expires_at) VALUES (?,?,?,?,?)')
      .run(sha256(token), user.id, created.toISOString(), created.toISOString(), new Date(created.getTime() + SESSION_MAX_MS).toISOString());
    this.audit(user, 'admin_login', 'user', user.id, 'success');
    return { token, expiresInMinutes: SESSION_IDLE_MS / 60000, user: this.profile(user.id) };
  }
  logout(token) { if (token) this.db.prepare('DELETE FROM admin_sessions WHERE token_hash=?').run(sha256(token)); return { signedOut: true }; }
  authenticate(token) {
    if (!token) throw unauthorized('Administrator sign-in is required.');
    const row = this.db.prepare('SELECT * FROM admin_sessions WHERE token_hash=?').get(sha256(token));
    const nowMs = this.now().getTime();
    if (!row || new Date(row.expires_at).getTime() <= nowMs || new Date(row.last_seen_at).getTime() + SESSION_IDLE_MS <= nowMs) {
      if (row) this.db.prepare('DELETE FROM admin_sessions WHERE token_hash=?').run(row.token_hash);
      throw unauthorized('Your administrator session has expired. Sign in again.');
    }
    const user = this.db.prepare('SELECT * FROM users WHERE id=?').get(row.user_id);
    if (!user || !this.has(user.id, 'admin')) throw forbidden('This account is no longer an administrator.');
    this.db.prepare('UPDATE admin_sessions SET last_seen_at=? WHERE token_hash=?').run(this.iso(), row.token_hash);
    return { id: user.id, handle: user.handle, displayName: user.display_name, email: user.email, sessionHash: row.token_hash, stepUpUntil: row.step_up_until };
  }
  legacyPolicy(userId) { const p = this.service.demoPolicy; return { policyReviewer: Boolean(p?.reviewerIds?.has(userId)), policyParticipant: Boolean(p?.participantIds?.has(userId)) }; }
  profile(userId) { const u = this.db.prepare('SELECT id,handle,display_name FROM users WHERE id=?').get(userId); return { id: u.id, handle: u.handle, displayName: u.display_name, roles: [...this.rolesOf(userId)] }; }

  /** Host-only: makes an existing account a super administrator and returns its authenticator secret ONCE. Called by the bootstrap command, never over HTTP. */
  bootstrapSuperAdmin(email, grantedBy = 'host-bootstrap', { requirePasswordChange = false } = {}) {
    const user = this.db.prepare('SELECT * FROM users WHERE email=?').get(String(email).trim().toLowerCase());
    if (!user) throw notFound('No account has that email.');
    if (requirePasswordChange && !this.db.prepare("SELECT 1 FROM audit_events WHERE actor_id=? AND action='account.password_changed'").get(user.id)) throw conflict('Change this account password in the Walk app first (Settings), then run the bootstrap again. Privileged access is not enabled on a password that may have been exposed.');
    if (this.db.prepare("SELECT 1 FROM user_roles WHERE role='super_admin' AND revoked_at IS NULL").get()) throw conflict('A super administrator already exists. Grant further roles from Walk Admin.');
    const secret = newSecret();
    transaction(this.db, () => {
      this.db.prepare("INSERT INTO user_roles (user_id,role,granted_by,reason,granted_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id,role) DO UPDATE SET revoked_at=NULL, granted_at=excluded.granted_at")
        .run(user.id, 'super_admin', grantedBy, 'initial host bootstrap', this.iso());
      this.db.prepare('INSERT OR REPLACE INTO admin_credentials (user_id,totp_secret_enc,totp_confirmed,created_at) VALUES (?,?,0,?)').run(user.id, seal(secret, this.adminKey), this.iso());
      this.audit({ id: grantedBy }, 'bootstrap_super_admin', 'user', user.id, 'success', 'host-only bootstrap command');
    });
    return { userId: user.id, handle: user.handle, secret, otpauth: otpauthUri(secret, user.handle) };
  }
  resetAuthenticator(actor, userId, input) {
    this.requireRole(actor, 'super_admin'); this.confirmPassword(actor, input); const reason = this.reasonOf(input);
    if (!this.has(userId, 'admin')) throw badRequest('Only administrators have an authenticator.');
    const secret = newSecret();
    this.db.prepare('INSERT OR REPLACE INTO admin_credentials (user_id,totp_secret_enc,totp_confirmed,created_at) VALUES (?,?,0,?)').run(userId, seal(secret, this.adminKey), this.iso());
    this.db.prepare('DELETE FROM admin_sessions WHERE user_id=?').run(userId);
    this.audit(actor, 'authenticator_reset', 'user', userId, 'success', reason);
    return { secret, otpauth: otpauthUri(secret, this.db.prepare('SELECT handle FROM users WHERE id=?').get(userId).handle), note: 'Shown once. Give it to that administrator securely.' };
  }

  // ---------------------------------------------------------------- role management
  grantRole(actor, userId, role, input = {}) {
    this.requireRole(actor, 'admin');
    if (!ROLES.includes(role)) throw badRequest('Unknown role.');
    const reason = this.reasonOf(input);
    const target = this.db.prepare('SELECT id,handle FROM users WHERE id=?').get(userId); if (!target) throw notFound('User not found.');
    const before = [...this.rolesOf(userId)];
    if (before.includes(role) && role !== 'sponsor') return { userId, roles: before, unchanged: true };
    try {
      if (role === 'admin' || role === 'super_admin') {
        this.requireRole(actor, 'super_admin'); this.confirmPassword(actor, input, { critical: true });
        if (role === 'super_admin') throw forbidden('A second super administrator can only be created by the host bootstrap command.');
      }
      let extra;
      transaction(this.db, () => {
        if (role === 'wallet_user') this.service.wallet.grantAccess(userId, actor.id, `admin-approved: ${reason}`.slice(0, 120));
        else if (role === 'sponsor') extra = this.authorizeSponsor(actor, userId, input);
        this.db.prepare("INSERT INTO user_roles (user_id,role,granted_by,reason,granted_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id,role) DO UPDATE SET revoked_at=NULL,revoked_by=NULL,granted_by=excluded.granted_by,reason=excluded.reason,granted_at=excluded.granted_at")
          .run(userId, role, actor.id, reason, this.iso());
        if (role === 'admin') {
          const secret = newSecret();
          this.db.prepare('INSERT OR REPLACE INTO admin_credentials (user_id,totp_secret_enc,totp_confirmed,created_at) VALUES (?,?,0,?)').run(userId, seal(secret, this.adminKey), this.iso());
          extra = { authenticator: { secret, otpauth: otpauthUri(secret, target.handle), note: 'Shown once. Give it to the new administrator securely.' } };
        }
      });
      const after = [...this.rolesOf(userId)];
      this.audit(actor, 'role_granted', 'user', userId, 'success', reason, { roles: before }, { roles: after, role });
      return { userId, roles: after, ...(extra ?? {}) };
    } catch (error) { this.audit(actor, 'role_granted', 'user', userId, 'denied', reason, { roles: before }, { role, error: error.message }); throw error; }
  }
  revokeRole(actor, userId, role, input = {}) {
    this.requireRole(actor, 'admin');
    if (!ROLES.includes(role)) throw badRequest('Unknown role.');
    const reason = this.reasonOf(input); const before = [...this.rolesOf(userId)];
    try {
      if (!before.includes(role)) throw conflict('That account does not hold this role.');
      if (role === 'super_admin') throw forbidden('The super administrator role is managed by the host only.');
      if (role === 'admin') { this.requireRole(actor, 'super_admin'); this.confirmPassword(actor, input, { critical: true }); if (actor.id === userId) throw forbidden('You cannot remove your own administrator role.'); }
      transaction(this.db, () => {
        if (role === 'wallet_user') {
          const balance = this.service.wallet.available(userId);
          const pending = this.db.prepare("SELECT COUNT(*) c FROM wallet_withdrawals WHERE user_id=? AND status NOT IN ('paid','failed')").get(userId).c;
          if (balance > 0n || pending > 0) throw conflict('This account still holds wallet funds or has a withdrawal in progress. Ask them to withdraw first; revoking would lock the funds.');
          this.service.wallet.revokeAccess(userId, actor.id);
        }
        if (role === 'sponsor') {
          this.db.prepare('UPDATE sponsor_grants SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').run(this.iso(), userId);
          this.db.prepare("INSERT INTO sponsor_allowance_events (id,user_id,kind,actor_id,reason,created_at) VALUES (?,?,?,?,?,?)").run(id('sae'), userId, 'revoked', actor.id, reason, this.iso());
        }
        this.db.prepare('UPDATE user_roles SET revoked_at=?,revoked_by=? WHERE user_id=? AND role=? AND revoked_at IS NULL').run(this.iso(), actor.id, userId, role);
        if (role === 'admin') this.db.prepare('DELETE FROM admin_sessions WHERE user_id=?').run(userId);
      });
      const after = [...this.rolesOf(userId)];
      this.audit(actor, 'role_revoked', 'user', userId, 'success', reason, { roles: before }, { roles: after, role });
      return { userId, roles: after };
    } catch (error) { this.audit(actor, 'role_revoked', 'user', userId, 'denied', reason, { roles: before }, { role, error: error.message }); throw error; }
  }

  // ---------------------------------------------------------------- sponsor allowance (separate from wallet balance, faucet allowance and liquidity)
  parseCap(value) {
    if (!/^\d+$/.test(String(value ?? ''))) throw badRequest('Allowance must be a whole number of shannons.');
    return BigInt(value);
  }
  /** Creates or reinstates the sponsor grant. Historical allocations are never reset. */
  authorizeSponsor(actor, userId, input) {
    const mode = input.capMode === 'none' ? 'none' : 'capped';
    const cap = mode === 'none' ? 0n : this.parseCap(input.capShannons ?? '0');
    if (mode === 'none' || cap > ADMIN_MAX_CAP_SHANNONS) this.requireRole(actor, 'super_admin');
    if (mode === 'capped' && cap <= 0n) throw badRequest('Set an allowance greater than zero, or choose no artificial cap (super administrator only).');
    const existing = this.db.prepare('SELECT * FROM sponsor_grants WHERE user_id=?').get(userId);
    if (existing) {
      this.db.prepare('UPDATE sponsor_grants SET revoked_at=NULL,cap_mode=?,budget_cap_shannons=? WHERE user_id=?').run(mode, mode === 'none' ? existing.budget_cap_shannons : cap.toString(), userId);
    } else {
      this.db.prepare("INSERT INTO sponsor_grants (user_id,network,budget_cap_shannons,allocated_shannons,granted_at,cap_mode) VALUES (?,'testnet',?,'0',?,?)").run(userId, cap.toString(), this.iso(), mode);
    }
    this.db.prepare("UPDATE users SET role='sponsor' WHERE id=? AND role='user'").run(userId);
    this.db.prepare('INSERT INTO sponsor_allowance_events (id,user_id,kind,before_cap,after_cap,before_mode,after_mode,actor_id,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id('sae'), userId, existing ? 'reinstated' : 'granted', existing?.budget_cap_shannons ?? null, mode === 'none' ? null : cap.toString(), existing?.cap_mode ?? null, mode, actor.id, String(input.reason ?? '').slice(0, 300), this.iso());
    return { allowance: this.allowanceOf(userId) };
  }
  allowanceOf(userId) {
    const g = this.db.prepare('SELECT * FROM sponsor_grants WHERE user_id=?').get(userId); if (!g) return null;
    const allocated = BigInt(g.allocated_shannons);
    return { capMode: g.cap_mode, capShannons: g.cap_mode === 'none' ? null : g.budget_cap_shannons, allocatedShannons: g.allocated_shannons, availableShannons: g.cap_mode === 'none' ? null : (BigInt(g.budget_cap_shannons) - allocated).toString(), revokedAt: g.revoked_at, grantedAt: g.granted_at };
  }
  setAllowance(actor, userId, input = {}) {
    this.requireRole(actor, 'admin'); const reason = this.reasonOf(input);
    const grant = this.db.prepare('SELECT * FROM sponsor_grants WHERE user_id=?').get(userId); if (!grant) throw notFound('This account has no sponsor grant. Grant the sponsor role first.');
    if (grant.revoked_at) throw conflict('The sponsor grant is revoked. Reinstate the sponsor role first.');
    const before = this.allowanceOf(userId);
    try {
      const mode = input.capMode === 'none' ? 'none' : 'capped';
      let cap = BigInt(grant.budget_cap_shannons);
      if (mode === 'capped') {
        cap = this.parseCap(input.capShannons);
        if (cap < BigInt(grant.allocated_shannons)) throw badRequest('The allowance cannot be lower than what is already allocated to campaigns.');
        if (cap > ADMIN_MAX_CAP_SHANNONS) this.requireRole(actor, 'super_admin');
      } else this.requireRole(actor, 'super_admin');
      if (mode === 'none') this.confirmPassword(actor, input);
      this.db.prepare('UPDATE sponsor_grants SET cap_mode=?,budget_cap_shannons=? WHERE user_id=?').run(mode, cap.toString(), userId);
      this.db.prepare('INSERT INTO sponsor_allowance_events (id,user_id,kind,before_cap,after_cap,before_mode,after_mode,actor_id,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id('sae'), userId, 'changed', grant.budget_cap_shannons, cap.toString(), grant.cap_mode, mode, actor.id, reason, this.iso());
      const after = this.allowanceOf(userId);
      this.audit(actor, 'sponsor_allowance_changed', 'user', userId, 'success', reason, before, after);
      return { allowance: after };
    } catch (error) { this.audit(actor, 'sponsor_allowance_changed', 'user', userId, 'denied', reason, before, { error: error.message }); throw error; }
  }
  setCohort(actor, userId, cohort, input = {}) {
    this.requireRole(actor, 'admin'); const reason = this.reasonOf(input);
    if (!COHORTS.includes(cohort)) throw badRequest('Unknown cohort.');
    const before = this.db.prepare('SELECT cohort FROM user_cohorts WHERE user_id=?').get(userId)?.cohort ?? 'unclassified';
    this.db.prepare('INSERT INTO user_cohorts (user_id,cohort,set_by,set_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET cohort=excluded.cohort,set_by=excluded.set_by,set_at=excluded.set_at').run(userId, cohort, actor.id, this.iso());
    this.audit(actor, 'cohort_set', 'user', userId, 'success', reason, { cohort: before }, { cohort });
    return { userId, cohort };
  }

  // ---------------------------------------------------------------- read models
  mask(email) { const [name, domain] = String(email).split('@'); return `${name.slice(0, 1)}***@${domain}`; }
  userRow(row) { return { id: row.id, handle: row.handle, displayName: row.display_name, emailMasked: this.mask(row.email), createdAt: row.created_at, roles: [...this.rolesOf(row.id)], cohort: this.db.prepare('SELECT cohort FROM user_cohorts WHERE user_id=?').get(row.id)?.cohort ?? 'unclassified' }; }
  searchUsers(actor, query = '') {
    this.requireRole(actor, 'admin');
    const q = `%${String(query).trim().toLowerCase().replace(/[%_]/g, '')}%`;
    const rows = this.db.prepare("SELECT * FROM users WHERE lower(handle) LIKE ? OR lower(display_name) LIKE ? OR lower(email) LIKE ? ORDER BY created_at DESC LIMIT 50").all(q, q, q);
    return { users: rows.map(row => this.userRow(row)) };
  }
  userDetail(actor, userId) {
    this.requireRole(actor, 'admin');
    const row = this.db.prepare('SELECT * FROM users WHERE id=?').get(userId); if (!row) throw notFound('User not found.');
    const count = (sql, ...p) => this.db.prepare(sql).get(...p).c;
    return { ...this.userRow(row),
      activity: { communities: count('SELECT COUNT(*) c FROM community_memberships WHERE user_id=?', userId), freeChallenges: count('SELECT COUNT(*) c FROM free_challenge_participants WHERE user_id=?', userId),
        sponsoredJoined: count('SELECT COUNT(*) c FROM challenge_participations WHERE user_id=?', userId), friends: count("SELECT COUNT(*) c FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)", userId, userId),
        lastSignIn: this.db.prepare('SELECT MAX(created_at) t FROM sessions WHERE user_id=?').get(userId).t, sharingEnabled: Boolean(this.db.prepare('SELECT enabled FROM social_sharing WHERE user_id=?').get(userId)?.enabled) },
      legacyPolicy: this.legacyPolicy(userId), sponsorAllowance: this.allowanceOf(userId), allowanceHistory: this.db.prepare('SELECT kind,before_cap,after_cap,before_mode,after_mode,reason,created_at FROM sponsor_allowance_events WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(userId),
      faucet: this.faucet ? this.faucet.userSummary(userId) : null,
      restrictions: { walletAllowListed: this.has(userId, 'wallet_user'), sponsorRevoked: Boolean(this.db.prepare('SELECT revoked_at FROM sponsor_grants WHERE user_id=? AND revoked_at IS NOT NULL').get(userId)) } };
  }

  overview(actor, { from, to } = {}) {
    this.requireRole(actor, 'admin');
    const nowDate = this.now(); const day = d => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };
    const today = day(nowDate), week = new Date(today.getTime() - 6 * 86_400_000), month = new Date(today.getTime() - 29 * 86_400_000);
    const one = (sql, ...p) => this.db.prepare(sql).get(...p).c;
    const created = since => one('SELECT COUNT(*) c FROM users WHERE created_at>=?', since.toISOString());
    const signIns = since => one('SELECT COUNT(DISTINCT user_id) c FROM sessions WHERE created_at>=?', since.toISOString());
    const rangeFrom = from ? new Date(from).toISOString() : '0000', rangeTo = to ? new Date(to).toISOString() : '9999';
    const evTotal = one('SELECT COUNT(*) c FROM analytics_events');
    const firstEvent = this.db.prepare('SELECT MIN(ts) t FROM analytics_events').get().t;
    return {
      generatedAt: nowDate.toISOString(), range: { from: from ?? null, to: to ?? null },
      users: { total: one('SELECT COUNT(*) c FROM users'), inRange: one('SELECT COUNT(*) c FROM users WHERE created_at>=? AND created_at<=?', rangeFrom, rangeTo), newToday: created(today), newThisWeek: created(week), newThisMonth: created(month),
        signedInToday: signIns(today), signedInThisWeek: signIns(week), signedInThisMonth: signIns(month),
        note: 'Sign-ins count accounts with a new login session in the period. They are NOT active users: app opens were not tracked before analytics began.' },
      trackingBegan: firstEvent, trackedEvents: evTotal,
      communities: { total: one('SELECT COUNT(*) c FROM communities'), memberships: one('SELECT COUNT(*) c FROM community_memberships') },
      challenges: { freeActive: one("SELECT COUNT(*) c FROM free_challenges WHERE status='active' AND ends_on>=?", today.toISOString().slice(0, 10)), freeCompleted: one("SELECT COUNT(*) c FROM free_challenges WHERE ends_on<?", today.toISOString().slice(0, 10)),
        sponsoredTotal: one('SELECT COUNT(*) c FROM sponsored_challenges'), sponsoredActive: one("SELECT COUNT(*) c FROM sponsored_challenges WHERE status='active' AND funding_status='confirmed'"), sponsoredClosed: one('SELECT COUNT(*) c FROM sponsored_challenges WHERE closed_at IS NOT NULL') },
      wallet: { walletUsers: one('SELECT COUNT(*) c FROM wallet_access'), sponsors: one('SELECT COUNT(*) c FROM sponsor_grants WHERE revoked_at IS NULL') },
      reviews: { pending: one("SELECT COUNT(*) c FROM testnet_demo_activity_evidence WHERE status='pending'") },
      feedback: { total: one('SELECT COUNT(*) c FROM feedback'), open: one("SELECT COUNT(*) c FROM feedback f LEFT JOIN feedback_triage t ON t.feedback_id=f.id WHERE COALESCE(t.state,'open')='open'") },
      recent: this.db.prepare('SELECT action,created_at FROM audit_events ORDER BY created_at DESC LIMIT 10').all(),
    };
  }
  communities(actor) {
    this.requireRole(actor, 'admin');
    return { communities: this.db.prepare(`SELECT c.id,c.name,c.visibility,c.created_at,u.handle owner,(SELECT COUNT(*) FROM community_memberships m WHERE m.community_id=c.id) members,
      (SELECT COUNT(*) FROM free_challenges f WHERE f.community_id=c.id) challenges FROM communities c JOIN users u ON u.id=c.owner_id ORDER BY c.created_at DESC LIMIT 100`).all() };
  }
  challenges(actor) {
    this.requireRole(actor, 'admin');
    const free = this.db.prepare(`SELECT f.id,f.title,f.kind,f.status,f.starts_on,f.ends_on,(SELECT COUNT(*) FROM free_challenge_participants p WHERE p.challenge_id=f.id) participants FROM free_challenges f ORDER BY f.created_at DESC LIMIT 100`).all();
    const sponsored = this.db.prepare(`SELECT s.id,s.title,s.status,s.funding_status,s.budget_shannons,s.reserved_shannons,s.paid_shannons,s.allocation_mode,s.closed_at,s.ends_on,u.handle sponsor,
      (SELECT COUNT(*) FROM challenge_participations p WHERE p.challenge_id=s.id) participants,
      (SELECT COUNT(*) FROM testnet_demo_activity_evidence e WHERE e.challenge_id=s.id AND e.status='pending') pending_reviews FROM sponsored_challenges s JOIN users u ON u.id=s.sponsor_id ORDER BY s.created_at DESC LIMIT 100`).all();
    return { free, sponsored };
  }
  feedbackList(actor) {
    this.requireRole(actor, 'admin');
    return { items: this.db.prepare(`SELECT f.id,f.category,f.message,f.app_version,f.screen,f.created_at,COALESCE(u.handle,'unknown reporter') handle,f.source,t.kind,COALESCE(t.state,'open') state,t.note FROM feedback f LEFT JOIN users u ON u.id=f.user_id LEFT JOIN feedback_triage t ON t.feedback_id=f.id ORDER BY f.created_at DESC LIMIT 200`).all() };
  }
  triageFeedback(actor, feedbackId, input) {
    this.requireRole(actor, 'admin');
    if (!this.db.prepare('SELECT 1 FROM feedback WHERE id=?').get(feedbackId)) throw notFound('Feedback not found.');
    const kind = ['bug', 'suggestion', 'usability', 'other'].includes(input.kind) ? input.kind : null; const state = ['resolved', 'investigating', 'planned'].includes(input.state) ? input.state : 'open';
    this.db.prepare('INSERT INTO feedback_triage (feedback_id,kind,state,note,updated_by,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(feedback_id) DO UPDATE SET kind=excluded.kind,state=excluded.state,note=excluded.note,updated_by=excluded.updated_by,updated_at=excluded.updated_at')
      .run(feedbackId, kind, state, String(input.note ?? '').slice(0, 300), actor.id, this.iso());
    this.audit(actor, 'feedback_triaged', 'feedback', feedbackId, 'success', input.note ? String(input.note).slice(0, 100) : null, undefined, { kind, state });
    return { feedbackId, kind, state };
  }
  auditLog(actor, { limit = 100 } = {}) {
    this.requireRole(actor, 'admin');
    const rows = this.db.prepare(`SELECT a.id,a.action,a.target_type,a.target_id,a.outcome,a.reason,a.before_json,a.after_json,a.created_at,u.handle actor FROM admin_audit a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT ?`).all(Math.min(500, Number(limit) || 100));
    return { entries: rows.map(row => ({ ...row, before: row.before_json ? JSON.parse(row.before_json) : null, after: row.after_json ? JSON.parse(row.after_json) : null, before_json: undefined, after_json: undefined })) };
  }

  /** Money view. Shows every concept separately: wallet liabilities, escrow, Fiber liquidity, sponsor allowances and faucet budget are never mixed. */
  async finance(actor) {
    this.requireRole(actor, 'admin');
    const rec = await this.service.wallet.reconcile();
    const one = (sql, ...p) => this.db.prepare(sql).get(...p);
    const sponsorGrants = this.db.prepare('SELECT g.user_id,u.handle,g.cap_mode,g.budget_cap_shannons,g.allocated_shannons,g.revoked_at FROM sponsor_grants g JOIN users u ON u.id=g.user_id').all();
    const warnings = [];
    if (!rec.ledgerBalanced) warnings.push('The ledger does not balance. Stop and investigate before any payment.');
    if (rec.negativeAccounts.length) warnings.push('A ledger account is negative.');
    if (rec.totalBackingShannons === null) warnings.push('The Walk Fiber node is not reachable; liquidity is unknown.');
    else if (rec.covered === false) warnings.push('Fiber backing is lower than wallet liabilities.');
    const uncertainClaims = one("SELECT COUNT(*) c FROM reward_claims WHERE send_attempted=1 AND status NOT IN ('paid','failed')").c;
    const uncertainWithdrawals = one("SELECT COUNT(*) c FROM wallet_withdrawals WHERE send_attempted=1 AND status NOT IN ('paid','failed')").c;
    const faucet = this.faucet ? await this.faucet.snapshot() : null;
    const channelsOf = async client => { try { const list = await client.listChannels(); return list.map(c => ({ state: c.state?.state_name ?? c.state, localShannons: String(BigInt(c.local_balance)), remoteShannons: String(BigInt(c.remote_balance)) })); } catch { return null; } };
    const nodes = { walkNode: await channelsOf(this.service.fiber), faucetPayerNode: this.faucet ? await channelsOf(this.faucet.payer) : null };
    if (nodes.walkNode === null) warnings.push('Walk Fiber node channels could not be read.');
    if (uncertainClaims + uncertainWithdrawals + (faucet?.uncertainRequests ?? 0)) warnings.push('There are payments with an uncertain outcome. They are reconciled by lookup, never resent automatically.');
    return { reconciliation: rec, deposits: { credited: one("SELECT COUNT(*) c FROM wallet_deposits WHERE status='credited'").c, pending: one("SELECT COUNT(*) c FROM wallet_deposits WHERE status='pending' AND expires_at>?", this.iso()).c },
      withdrawals: { paid: one("SELECT COUNT(*) c FROM wallet_withdrawals WHERE status='paid'").c, inProgress: one("SELECT COUNT(*) c FROM wallet_withdrawals WHERE status NOT IN ('paid','failed')").c },
      uncertain: { claims: uncertainClaims, withdrawals: uncertainWithdrawals, faucet: faucet?.uncertainRequests ?? 0 },
      sponsorGrants: sponsorGrants.map(g => ({ handle: g.handle, capMode: g.cap_mode, capShannons: g.cap_mode === 'none' ? null : g.budget_cap_shannons, allocatedShannons: g.allocated_shannons, revoked: Boolean(g.revoked_at) })),
      faucet, nodes, warnings, recentFinancialAudit: this.db.prepare("SELECT action,created_at FROM audit_events WHERE action LIKE 'wallet.%' OR action LIKE 'faucet.%' ORDER BY created_at DESC LIMIT 10").all() };
  }
}

export const visitorHash = (secret, value) => createHash('sha256').update(`${secret}|${value}`).digest('hex').slice(0, 24);
export const randomSecretHex = () => randomBytes(32).toString('hex');
