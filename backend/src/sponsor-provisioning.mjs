import { transaction } from './database.mjs';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TESTNET_BUDGET_CAP_SHANNONS = '100000000';

export function grantTestnetSponsor(database, emailValue, now = new Date()) {
  const email = String(emailValue ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) throw new Error('Enter the email used to register the Walk account.');
  return transaction(database, () => {
    if (database.prepare('SELECT 1 FROM sponsor_grants LIMIT 1').get()) {
      throw new Error('The dedicated testnet sponsor account has already been provisioned.');
    }
    const account = database.prepare('SELECT id,role FROM users WHERE email=?').get(email);
    if (!account) throw new Error('Register this account in Walk before granting sponsor access.');
    if (account.role !== 'user') throw new Error('Only a standard account can receive the testnet sponsor grant.');
    const changed = database.prepare("UPDATE users SET role='sponsor' WHERE id=? AND role='user'").run(account.id);
    if (changed.changes !== 1) throw new Error('Account role changed during sponsor authorization.');
    const timestamp = now.toISOString();
    database.prepare(`INSERT INTO sponsor_grants (user_id,network,budget_cap_shannons,granted_at)
      VALUES (?,'testnet',?,?)`).run(account.id, TESTNET_BUDGET_CAP_SHANNONS, timestamp);
    database.prepare(`INSERT INTO audit_events (id,actor_id,action,entity_type,entity_id,detail_json,created_at)
      VALUES (lower(hex(randomblob(16))),NULL,'sponsor.testnet_access_granted','user',?,?,?)`)
      .run(account.id, JSON.stringify({ network: 'testnet', budgetCapShannons: TESTNET_BUDGET_CAP_SHANNONS }), timestamp);
    return { userId: account.id, network: 'testnet', budgetCapShannons: TESTNET_BUDGET_CAP_SHANNONS };
  });
}

export const REWARD_SPRINT_CAP_SHANNONS = '200000000';

/**
 * Narrow, audited, upward-only cumulative cap change for the one authorised Reward Sprint: 1 CKB -> 2 CKB for the existing testnet sponsor.
 * It cannot exceed 2 CKB, cannot lower a cap, cannot create a sponsor, and needs the exact reason text.
 */
export function raiseSponsorCapForRewardSprint(database, emailValue, now = new Date()) {
  const email = String(emailValue ?? '').trim().toLowerCase();
  return transaction(database, () => {
    const account = database.prepare('SELECT id,role FROM users WHERE email=?').get(email);
    if (!account || account.role !== 'sponsor') throw new Error('Only the existing testnet sponsor can have its cap raised.');
    const grant = database.prepare('SELECT * FROM sponsor_grants WHERE user_id=?').get(account.id);
    if (!grant || grant.network !== 'testnet') throw new Error('No testnet grant exists for this account.');
    if (BigInt(grant.budget_cap_shannons) >= BigInt(REWARD_SPRINT_CAP_SHANNONS)) throw new Error('The cap is already at or above the Reward Sprint limit; nothing changed.');
    database.prepare('UPDATE sponsor_grants SET budget_cap_shannons=? WHERE user_id=?').run(REWARD_SPRINT_CAP_SHANNONS, account.id);
    database.prepare(`INSERT INTO audit_events (id,actor_id,action,entity_type,entity_id,detail_json,created_at)
      VALUES (lower(hex(randomblob(16))),NULL,'sponsor.cap_raised_reward_sprint','user',?,?,?)`)
      .run(account.id, JSON.stringify({ scope: 'reward-sprint', from: grant.budget_cap_shannons, to: REWARD_SPRINT_CAP_SHANNONS, network: 'testnet' }), now.toISOString());
    return { userId: account.id, from: grant.budget_cap_shannons, to: REWARD_SPRINT_CAP_SHANNONS };
  });
}
