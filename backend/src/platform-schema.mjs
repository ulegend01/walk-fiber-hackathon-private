/** Additive schema for roles, administration, allowances, the faucet and analytics.
 *  Nothing here edits an existing financial row: the sponsor_grants rebuild copies every row exactly as it is. */
export function migratePlatform(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('wallet_user','sponsor','reviewer','reward_participant','admin','super_admin')),
      granted_by TEXT NOT NULL, reason TEXT, granted_at TEXT NOT NULL, revoked_at TEXT, revoked_by TEXT,
      PRIMARY KEY (user_id, role),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS admin_audit (
      id TEXT PRIMARY KEY, actor_id TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT,
      outcome TEXT NOT NULL, reason TEXT, before_json TEXT, after_json TEXT, created_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS admin_audit_no_update BEFORE UPDATE ON admin_audit BEGIN SELECT RAISE(ABORT, 'admin_audit is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS admin_audit_no_delete BEFORE DELETE ON admin_audit BEGIN SELECT RAISE(ABORT, 'admin_audit is append-only'); END;
    CREATE TABLE IF NOT EXISTS admin_credentials (
      user_id TEXT PRIMARY KEY, totp_secret_enc TEXT NOT NULL, totp_confirmed INTEGER NOT NULL DEFAULT 0,
      last_totp_step INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS sponsor_allowance_events (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL,
      before_cap TEXT, after_cap TEXT, before_mode TEXT, after_mode TEXT,
      actor_id TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS faucet_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 1,
      global_budget_shannons TEXT NOT NULL DEFAULT '0', per_request_max_shannons TEXT NOT NULL DEFAULT '0',
      per_user_total_max_shannons TEXT NOT NULL DEFAULT '0', per_user_daily_max_shannons TEXT NOT NULL DEFAULT '0',
      min_reserve_shannons TEXT NOT NULL DEFAULT '0', updated_at TEXT, updated_by TEXT
    );
    INSERT OR IGNORE INTO faucet_config (id) VALUES (1);
    CREATE TABLE IF NOT EXISTS faucet_allowances (
      user_id TEXT PRIMARY KEY, total_cap_shannons TEXT NOT NULL, note TEXT, set_by TEXT NOT NULL, updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS faucet_requests (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ref_kind TEXT NOT NULL CHECK (ref_kind IN ('wallet_deposit','campaign_funding')), ref_id TEXT NOT NULL,
      payment_hash TEXT NOT NULL UNIQUE, amount_shannons TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sending','settled','failed','uncertain')),
      attempts INTEGER NOT NULL DEFAULT 0, detail TEXT, requester_hash TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, settled_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS faucet_requests_user ON faucet_requests (user_id, created_at);
    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, install_id TEXT, session_id TEXT, name TEXT NOT NULL, props_json TEXT
    );
    CREATE INDEX IF NOT EXISTS analytics_events_name_ts ON analytics_events (name, ts);
    CREATE INDEX IF NOT EXISTS analytics_events_user_ts ON analytics_events (user_id, ts);
    CREATE TABLE IF NOT EXISTS download_requests (
      id TEXT PRIMARY KEY, ts TEXT NOT NULL, client_class TEXT NOT NULL, visitor_hash TEXT, source TEXT
    );
    CREATE TABLE IF NOT EXISTS user_cohorts (
      user_id TEXT PRIMARY KEY, cohort TEXT NOT NULL CHECK (cohort IN ('founder_owner','team_member','internal_tester','assisted_tester','independent_tester','ordinary_user','synthetic','unclassified')),
      set_by TEXT NOT NULL, set_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS feedback_triage (
      feedback_id TEXT PRIMARY KEY, kind TEXT CHECK (kind IN ('bug','suggestion','usability','other')), state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','investigating','planned','resolved')),
      note TEXT, updated_by TEXT, updated_at TEXT
    );
  `);
  // Older databases only allowed open/resolved. Rebuild the table once so feedback can also be investigating or planned (rows are kept).
  if (!/investigating/.test(database.prepare("SELECT sql FROM sqlite_master WHERE name='feedback_triage'").get()?.sql ?? 'investigating')) {
    database.exec("ALTER TABLE feedback_triage RENAME TO feedback_triage_old; CREATE TABLE feedback_triage (feedback_id TEXT PRIMARY KEY, kind TEXT CHECK (kind IN ('bug','suggestion','usability','other')), state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','investigating','planned','resolved')), note TEXT, updated_by TEXT, updated_at TEXT); INSERT INTO feedback_triage SELECT feedback_id,kind,state,note,updated_by,updated_at FROM feedback_triage_old; DROP TABLE feedback_triage_old;");
  }
  database.exec(`
    CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_by TEXT, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS user_restrictions (
      user_id TEXT NOT NULL, capability TEXT NOT NULL CHECK (capability IN ('wallet','faucet','sponsor','participate','review')),
      reason TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL, lifted_at TEXT, lifted_by TEXT,
      PRIMARY KEY (user_id, capability), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS system_health (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, check_name TEXT NOT NULL, ok INTEGER NOT NULL, detail TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_system_health_ts ON system_health (check_name, ts);
  `);
  const addColumn = (table, column, definition) => { if (!database.prepare(`PRAGMA table_info(${table})`).all().some(x => x.name === column)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`); };
  addColumn('faucet_config', 'cooldown_seconds', 'INTEGER NOT NULL DEFAULT 0');
  // Resilient analytics: each event has a client-made id (a retry can never double count), the app version/build, and the time the person acted (ts) versus the time it arrived.
  addColumn('analytics_events', 'event_id', 'TEXT');
  addColumn('analytics_events', 'received_at', 'TEXT');
  addColumn('analytics_events', 'app_version', 'TEXT');
  addColumn('analytics_events', 'build', 'INTEGER');
  database.exec('CREATE UNIQUE INDEX IF NOT EXISTS analytics_events_event_id ON analytics_events (event_id) WHERE event_id IS NOT NULL');
  database.exec(`
    CREATE TABLE IF NOT EXISTS mirror_clicks (id TEXT PRIMARY KEY, ts TEXT NOT NULL, client_class TEXT NOT NULL, visitor_hash TEXT);
    CREATE TABLE IF NOT EXISTS sync_diagnostics (
      id TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, kind TEXT NOT NULL, outcome TEXT NOT NULL CHECK (outcome IN ('accepted','rejected','error')), reason TEXT NOT NULL, days INTEGER, detail TEXT
    );
    CREATE INDEX IF NOT EXISTS sync_diagnostics_user ON sync_diagnostics (user_id, ts);
  `);
  addColumn('faucet_requests', 'via', "TEXT NOT NULL DEFAULT 'pasted'");
  addColumn('admin_sessions', 'step_up_until', 'TEXT');
  const cohortSql = database.prepare("SELECT sql FROM sqlite_master WHERE name='user_cohorts'").get()?.sql ?? '';
  if (cohortSql.includes("'owner_test'") || (cohortSql && !cohortSql.includes('assisted_tester'))) {
    database.exec('BEGIN');
    try {
      database.exec(`
        CREATE TABLE user_cohorts_new (
          user_id TEXT PRIMARY KEY, cohort TEXT NOT NULL CHECK (cohort IN ('founder_owner','team_member','internal_tester','assisted_tester','independent_tester','ordinary_user','synthetic','unclassified')),
          set_by TEXT NOT NULL, set_at TEXT NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT);
        INSERT INTO user_cohorts_new (user_id,cohort,set_by,set_at) SELECT user_id,
          CASE cohort WHEN 'owner_test' THEN 'founder_owner' WHEN 'development' THEN 'internal_tester' WHEN 'independent' THEN 'independent_tester' ELSE cohort END, set_by, set_at FROM user_cohorts;
        DROP TABLE user_cohorts; ALTER TABLE user_cohorts_new RENAME TO user_cohorts;`);
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  const columns = database.prepare('PRAGMA table_info(sponsor_grants)').all().map(column => column.name);
  const grantSql = database.prepare("SELECT sql FROM sqlite_master WHERE name='sponsor_grants'").get()?.sql ?? '';
  if (grantSql.includes("IN ('100000000','200000000')") || !columns.includes('cap_mode')) {
    database.exec('BEGIN');
    try {
      database.exec(`
        CREATE TABLE sponsor_grants_new (
          user_id TEXT PRIMARY KEY, network TEXT NOT NULL CHECK (network = 'testnet'),
          budget_cap_shannons TEXT NOT NULL, allocated_shannons TEXT NOT NULL DEFAULT '0', granted_at TEXT NOT NULL,
          cap_mode TEXT NOT NULL DEFAULT 'capped' CHECK (cap_mode IN ('capped','none')), revoked_at TEXT,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT);
        INSERT INTO sponsor_grants_new (user_id,network,budget_cap_shannons,allocated_shannons,granted_at)
          SELECT user_id,network,budget_cap_shannons,allocated_shannons,granted_at FROM sponsor_grants;
        DROP TABLE sponsor_grants; ALTER TABLE sponsor_grants_new RENAME TO sponsor_grants;`);
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
}
