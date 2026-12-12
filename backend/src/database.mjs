import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { migratePlatform } from './platform-schema.mjs';

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      handle TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK (role IN ('user', 'sponsor', 'admin')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sponsor_grants (
      user_id TEXT PRIMARY KEY,
      network TEXT NOT NULL CHECK (network = 'testnet'),
      budget_cap_shannons TEXT NOT NULL CHECK (budget_cap_shannons IN ('100000000','200000000')),
      allocated_shannons TEXT NOT NULL DEFAULT '0',
      granted_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS communities (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
      owner_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS community_memberships (
      community_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'moderator', 'member')),
      joined_at TEXT NOT NULL,
      PRIMARY KEY (community_id, user_id),
      FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS community_invitations (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_by TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      max_uses INTEGER NOT NULL CHECK (max_uses BETWEEN 1 AND 100),
      uses INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0),
      created_at TEXT NOT NULL,
      FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_nonces (
      nonce_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS testnet_demo_activity_nonces (
      nonce_hash TEXT PRIMARY KEY,
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS testnet_demo_activity_evidence (
      id TEXT PRIMARY KEY,
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      evidence_hash TEXT NOT NULL UNIQUE,
      total_steps INTEGER NOT NULL CHECK (total_steps BETWEEN 0 AND 900000),
      summary_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
      reviewed_by TEXT,
      review_acknowledged INTEGER NOT NULL DEFAULT 0 CHECK (review_acknowledged IN (0,1)),
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS testnet_demo_activity_record_hashes (
      record_hash TEXT PRIMARY KEY,
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      evidence_id TEXT NOT NULL,
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (evidence_id) REFERENCES testnet_demo_activity_evidence(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verified_activity (
      user_id TEXT NOT NULL,
      local_date TEXT NOT NULL,
      steps INTEGER NOT NULL CHECK (steps BETWEEN 0 AND 200000),
      source TEXT NOT NULL CHECK (source = 'health-connect'),
      evidence_hash TEXT NOT NULL UNIQUE,
      attestation_id TEXT NOT NULL,
      captured_at TEXT NOT NULL,
      PRIMARY KEY (user_id, local_date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verified_activity_records (
      record_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      local_date TEXT NOT NULL,
      data_origin TEXT NOT NULL,
      recording_method INTEGER NOT NULL CHECK (recording_method IN (1,2)),
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      steps INTEGER NOT NULL CHECK (steps BETWEEN 1 AND 50000),
      evidence_hash TEXT NOT NULL,
      captured_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sponsored_challenges (
      id TEXT PRIMARY KEY,
      sponsor_id TEXT NOT NULL,
      community_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      target_steps INTEGER NOT NULL CHECK (target_steps > 0),
      starts_on TEXT NOT NULL,
      ends_on TEXT NOT NULL,
      reward_per_user TEXT NOT NULL,
      budget_shannons TEXT NOT NULL,
      reserved_shannons TEXT NOT NULL DEFAULT '0',
      paid_shannons TEXT NOT NULL DEFAULT '0',
      funding_status TEXT NOT NULL CHECK (funding_status IN ('pending', 'confirmed', 'failed')),
      funding_invoice TEXT NOT NULL,
      funding_payment_hash TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'completed', 'cancelled')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (sponsor_id) REFERENCES users(id) ON DELETE RESTRICT,
      FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS challenge_participations (
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (challenge_id, user_id),
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reward_claims (
      id TEXT PRIMARY KEY,
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      amount_shannons TEXT NOT NULL,
      payout_invoice TEXT NOT NULL,
      payout_payment_hash TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('queued', 'paying', 'paid', 'failed')),
      send_attempted INTEGER NOT NULL DEFAULT 0 CHECK (send_attempted IN (0,1)),
      fiber_payment_hash TEXT,
      failure_reason TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT,
      UNIQUE (challenge_id, user_id),
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE RESTRICT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS wallet_txns (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      ref TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS wallet_ledger (
      id TEXT PRIMARY KEY,
      txn_id TEXT NOT NULL,
      account TEXT NOT NULL,
      delta_shannons INTEGER NOT NULL CHECK (delta_shannons <> 0),
      created_at TEXT NOT NULL,
      FOREIGN KEY (txn_id) REFERENCES wallet_txns(id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS wallet_ledger_account ON wallet_ledger(account);
    CREATE TRIGGER IF NOT EXISTS wallet_ledger_no_update BEFORE UPDATE ON wallet_ledger BEGIN SELECT RAISE(ABORT,'wallet ledger is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS wallet_ledger_no_delete BEFORE DELETE ON wallet_ledger BEGIN SELECT RAISE(ABORT,'wallet ledger is append-only'); END;
    CREATE TABLE IF NOT EXISTS wallet_deposits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount_shannons INTEGER NOT NULL CHECK (amount_shannons > 0),
      payment_hash TEXT NOT NULL UNIQUE,
      invoice TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','credited','expired')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      credited_at TEXT,
      origin_claim_id TEXT UNIQUE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS wallet_access (
      user_id TEXT PRIMARY KEY,
      granted_by TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS wallet_withdrawals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount_shannons INTEGER NOT NULL CHECK (amount_shannons > 0),
      invoice TEXT NOT NULL,
      payment_hash TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('requested','sending','uncertain','paid','failed')),
      send_attempted INTEGER NOT NULL DEFAULT 0,
      fiber_payment_hash TEXT,
      fee_shannons INTEGER NOT NULL DEFAULT 0,
      failure_reason TEXT,
      created_at TEXT NOT NULL,
      settled_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_activity_date ON verified_activity(local_date);
    CREATE INDEX IF NOT EXISTS idx_activity_records_user_date ON verified_activity_records(user_id,local_date);
    CREATE INDEX IF NOT EXISTS idx_demo_activity_review ON testnet_demo_activity_evidence(challenge_id,status,created_at);
    CREATE INDEX IF NOT EXISTS idx_demo_activity_user ON testnet_demo_activity_evidence(user_id,challenge_id,status);
    CREATE INDEX IF NOT EXISTS idx_claim_status ON reward_claims(status);
    CREATE INDEX IF NOT EXISTS idx_membership_user ON community_memberships(user_id);

    -- Cross-account evidence registry. Identity hashes are NOT scoped to an account, so the same Health
    -- Connect record cannot back a reward through a second account. Intervals support near-duplicate matching.
    CREATE TABLE IF NOT EXISTS testnet_demo_record_registry (
      evidence_id TEXT NOT NULL,
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      id_hash TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      steps INTEGER NOT NULL,
      PRIMARY KEY (challenge_id, id_hash),
      FOREIGN KEY (evidence_id) REFERENCES testnet_demo_activity_evidence(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_registry_challenge_user ON testnet_demo_record_registry(challenge_id,user_id);

    -- One app install may back only one reward account per challenge. The install id is random, app-scoped
    -- and survives account switching; it does NOT survive reinstalling or clearing app data.
    CREATE TABLE IF NOT EXISTS testnet_demo_device_bindings (
      challenge_id TEXT NOT NULL,
      device_hash TEXT NOT NULL,
      user_id TEXT NOT NULL,
      bound_at TEXT NOT NULL,
      PRIMARY KEY (challenge_id, device_hash),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- Opt-in, self-reported daily totals for social features ONLY. Never used for sponsor rewards,
    -- which require the separate verified or human-reviewed evidence tables.
    CREATE TABLE IF NOT EXISTS social_sharing (
      user_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS social_daily_steps (
      user_id TEXT NOT NULL,
      local_date TEXT NOT NULL,
      steps INTEGER NOT NULL CHECK (steps BETWEEN 0 AND 100000),
      reported_at TEXT NOT NULL,
      PRIMARY KEY (user_id, local_date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_social_steps_date ON social_daily_steps(local_date);
    CREATE TABLE IF NOT EXISTS testnet_demo_review_events (
      id TEXT PRIMARY KEY,
      evidence_id TEXT NOT NULL,
      reviewer_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('hold','request_evidence','note','approve','reject')),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (evidence_id) REFERENCES testnet_demo_activity_evidence(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS test_races (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('race','team')),
      title TEXT NOT NULL,
      community_id TEXT,
      target_steps INTEGER NOT NULL CHECK (target_steps BETWEEN 50 AND 20000),
      duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 5 AND 1440),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS test_race_participants (
      race_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      device_hash TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      steps INTEGER NOT NULL DEFAULT 0 CHECK (steps BETWEEN 0 AND 20000),
      updated_at TEXT NOT NULL,
      finished_at TEXT,
      PRIMARY KEY (race_id, user_id),
      UNIQUE (race_id, device_hash),
      FOREIGN KEY (race_id) REFERENCES test_races(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS social_device_links (
      id TEXT PRIMARY KEY,
      device_hash TEXT NOT NULL,
      user_id TEXT NOT NULL,
      first_date TEXT NOT NULL,
      linked_at TEXT NOT NULL,
      unlinked_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_social_link_active ON social_device_links(device_hash) WHERE unlinked_at IS NULL;
    CREATE TABLE IF NOT EXISTS free_challenges (
      id TEXT PRIMARY KEY,
      creator_id TEXT NOT NULL,
      community_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      template TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('total','days')),
      target INTEGER NOT NULL,
      daily_steps INTEGER,
      starts_on TEXT NOT NULL,
      ends_on TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK (visibility IN ('public','private')),
      participation TEXT NOT NULL CHECK (participation IN ('individual','community')),
      invite_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS free_challenge_participants (
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      joined_on TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (challenge_id, user_id),
      FOREIGN KEY (challenge_id) REFERENCES free_challenges(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS friendships (
      id TEXT PRIMARY KEY,
      requester_id TEXT NOT NULL,
      addressee_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined')),
      created_at TEXT NOT NULL,
      responded_at TEXT,
      CHECK (requester_id <> addressee_id),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_friend_pair ON friendships(min(requester_id,addressee_id), max(requester_id,addressee_id));
    CREATE TABLE IF NOT EXISTS friend_settings (
      user_id TEXT PRIMARY KEY,
      discoverable INTEGER NOT NULL DEFAULT 1,
      friends_see_steps INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS free_challenge_invites (
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      invited_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (challenge_id, user_id),
      FOREIGN KEY (challenge_id) REFERENCES free_challenges(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('bug','confusing','idea','other')),
      message TEXT NOT NULL,
      app_version TEXT,
      screen TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS community_goals (
      community_id TEXT PRIMARY KEY,
      weekly_steps INTEGER NOT NULL CHECK (weekly_steps BETWEEN 1000 AND 10000000),
      set_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE
    );
  `);
  // Feedback reported by people outside the app (messages, calls) has no account: the reporter stays unknown rather than being invented.
  const feedbackUser = database.prepare('PRAGMA table_info(feedback)').all().find(column => column.name === 'user_id');
  if (feedbackUser?.notnull) {
    database.exec("ALTER TABLE feedback RENAME TO feedback_old; CREATE TABLE feedback (id TEXT PRIMARY KEY, user_id TEXT, category TEXT NOT NULL CHECK (category IN ('bug','confusing','idea','other')), message TEXT NOT NULL, app_version TEXT, screen TEXT, created_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'in-app', FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE); INSERT INTO feedback (id,user_id,category,message,app_version,screen,created_at) SELECT id,user_id,category,message,app_version,screen,created_at FROM feedback_old; DROP TABLE feedback_old;");
  }
  if (!database.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'daily_step_goal')) database.exec('ALTER TABLE users ADD COLUMN daily_step_goal INTEGER');
  const challengeColumns = database.prepare('PRAGMA table_info(sponsored_challenges)').all().map(column => column.name);
  if (!challengeColumns.includes('window_minutes')) database.exec('ALTER TABLE sponsored_challenges ADD COLUMN window_minutes INTEGER');
  // Where a campaign may be found: public (Discover and the public list), unlisted (link only), development (link only and clearly marked as a test). Joined people and the sponsor always keep access.
  if (!challengeColumns.includes('visibility')) database.exec("ALTER TABLE sponsored_challenges ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','unlisted','development'))");
  // Explicit winner capacity chosen by the sponsor. NULL = as many rewards as the budget funds (the original behaviour).
  if (!challengeColumns.includes('max_rewarded')) database.exec('ALTER TABLE sponsored_challenges ADD COLUMN max_rewarded INTEGER CHECK (max_rewarded IS NULL OR max_rewarded >= 1)');
  if (!challengeColumns.includes('milestone_mode')) database.exec("ALTER TABLE sponsored_challenges ADD COLUMN milestone_mode TEXT CHECK (milestone_mode IS NULL OR milestone_mode IN ('cumulative','highest'))");
  // Allocation policy. NULL = legacy "first valid claim wins" (campaigns created before this existed). 'reserved-at-join' = a reward place and
  // the participant's maximum entitlement are reserved when they join, so claiming only collects an entitlement that already exists.
  if (!challengeColumns.includes('allocation_mode')) database.exec("ALTER TABLE sponsored_challenges ADD COLUMN allocation_mode TEXT CHECK (allocation_mode IS NULL OR allocation_mode IN ('reserved-at-join'))");
  if (!challengeColumns.includes('max_per_participant')) database.exec('ALTER TABLE sponsored_challenges ADD COLUMN max_per_participant TEXT');
  if (!challengeColumns.includes('claim_deadline')) database.exec('ALTER TABLE sponsored_challenges ADD COLUMN claim_deadline TEXT');
  const evidenceColumns = database.prepare('PRAGMA table_info(testnet_demo_activity_evidence)').all().map(c => c.name);
  if (!evidenceColumns.includes('resolved_via')) database.exec('ALTER TABLE testnet_demo_activity_evidence ADD COLUMN resolved_via TEXT');
  if (!challengeColumns.includes('cover')) database.exec('ALTER TABLE sponsored_challenges ADD COLUMN cover TEXT');
  if (!challengeColumns.includes('closed_at')) database.exec('ALTER TABLE sponsored_challenges ADD COLUMN closed_at TEXT');
  database.exec(`
    CREATE TABLE IF NOT EXISTS reward_places (
      challenge_id TEXT NOT NULL, user_id TEXT NOT NULL,
      reserved_shannons TEXT NOT NULL, claimed_shannons TEXT NOT NULL DEFAULT '0', released_shannons TEXT NOT NULL DEFAULT '0',
      created_at TEXT NOT NULL,
      PRIMARY KEY (challenge_id, user_id),
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE CASCADE
    );
  `);
  database.exec(`
    CREATE TABLE IF NOT EXISTS campaign_milestones (
      challenge_id TEXT NOT NULL, idx INTEGER NOT NULL, title TEXT NOT NULL,
      target_steps INTEGER NOT NULL CHECK (target_steps > 0), reward_shannons TEXT NOT NULL,
      PRIMARY KEY (challenge_id, idx),
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS milestone_claims (
      id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL, idx INTEGER NOT NULL, user_id TEXT NOT NULL,
      amount_shannons TEXT NOT NULL, created_at TEXT NOT NULL,
      UNIQUE (challenge_id, idx, user_id),
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE CASCADE
    );
  `);
  const communityColumns = database.prepare('PRAGMA table_info(communities)').all().map(column => column.name);
  if (!communityColumns.includes('visibility')) {
    database.exec("ALTER TABLE communities ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private'))");
  }
  const sponsorGrantColumns = database.prepare('PRAGMA table_info(sponsor_grants)').all().map(column => column.name);
  if (!sponsorGrantColumns.includes('allocated_shannons')) {
    database.exec("ALTER TABLE sponsor_grants ADD COLUMN allocated_shannons TEXT NOT NULL DEFAULT '0'");
  }
  // The cap was fixed at 1 CKB; the audited Reward Sprint raise needs 2 CKB to be representable. Rebuild once, keeping every row.
  const grantSql = database.prepare("SELECT sql FROM sqlite_master WHERE name='sponsor_grants'").get()?.sql ?? '';
  if (grantSql.includes("budget_cap_shannons = '100000000'")) {
    database.exec('BEGIN');
    try {
      database.exec(`CREATE TABLE sponsor_grants_new (
        user_id TEXT PRIMARY KEY, network TEXT NOT NULL CHECK (network = 'testnet'),
        budget_cap_shannons TEXT NOT NULL CHECK (budget_cap_shannons IN ('100000000','200000000')),
        allocated_shannons TEXT NOT NULL DEFAULT '0', granted_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT);
        INSERT INTO sponsor_grants_new (user_id,network,budget_cap_shannons,allocated_shannons,granted_at) SELECT user_id,network,budget_cap_shannons,allocated_shannons,granted_at FROM sponsor_grants;
        DROP TABLE sponsor_grants; ALTER TABLE sponsor_grants_new RENAME TO sponsor_grants;`);
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  const depositColumns = database.prepare('PRAGMA table_info(wallet_deposits)').all().map(column => column.name);
  if (!depositColumns.includes('dismissed_at')) database.exec('ALTER TABLE wallet_deposits ADD COLUMN dismissed_at TEXT');
  const rewardClaimColumns = database.prepare('PRAGMA table_info(reward_claims)').all().map(column => column.name);
  if (!rewardClaimColumns.includes('send_attempted')) {
    database.exec('ALTER TABLE reward_claims ADD COLUMN send_attempted INTEGER NOT NULL DEFAULT 0 CHECK (send_attempted IN (0,1))');
  }
  database.exec(`UPDATE users SET role='user'
    WHERE role='admin' OR (role='sponsor' AND NOT EXISTS(
      SELECT 1 FROM sponsor_grants g WHERE g.user_id=users.id
    ))`);
  migratePlatform(database);
  return database;
}

const transactionDepth = new WeakMap();

/** Runs work atomically. Re-entrant: a nested call becomes a savepoint, so a failure inside it rolls back only its own writes
 *  and an outer transaction can safely call code that also uses transaction(). Work must be synchronous. */
export function transaction(database, work) {
  const depth = transactionDepth.get(database) ?? 0;
  const savepoint = `walk_sp_${depth}`;
  database.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
  transactionDepth.set(database, depth + 1);
  try {
    const result = work();
    transactionDepth.set(database, depth);
    database.exec(depth === 0 ? 'COMMIT' : `RELEASE ${savepoint}`);
    return result;
  } catch (error) {
    transactionDepth.set(database, depth);
    database.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
    throw error;
  }
}
