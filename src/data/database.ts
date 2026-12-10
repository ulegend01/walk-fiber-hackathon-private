import * as SQLite from 'expo-sqlite';

import { FREE_CHALLENGES, type ProfileInput, type UserProfile } from '../domain';

const DATABASE_NAME = 'walk.db';
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export type LocalChallenge = {
  id: string;
  title: string;
  description: string;
  kind: 'free';
  targetSteps: number;
  durationDays: number;
  joinedAt: string | null;
};

export type LocalCommunity = {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  ownerId: string;
  memberCount: number;
  createdAt: string;
};

async function migrate(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY NOT NULL,
      auth_subject_id TEXT NOT NULL UNIQUE,
      handle TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_uri TEXT,
      daily_step_goal INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hc_record_days (
      record_id TEXT PRIMARY KEY,
      days TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verified_daily_activity (
      user_id TEXT NOT NULL,
      local_date TEXT NOT NULL,
      steps INTEGER NOT NULL CHECK (steps >= 0),
      source TEXT NOT NULL CHECK (source = 'health-connect'),
      captured_at TEXT NOT NULL,
      PRIMARY KEY (user_id, local_date),
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS local_challenges (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind = 'free'),
      target_steps INTEGER NOT NULL,
      duration_days INTEGER NOT NULL,
      joined_at TEXT
    );

    CREATE TABLE IF NOT EXISTS communities (
      id TEXT PRIMARY KEY NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
      owner_id TEXT NOT NULL,
      member_count INTEGER NOT NULL DEFAULT 1 CHECK (member_count >= 1),
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS community_memberships (
      community_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'moderator', 'member')),
      joined_at TEXT NOT NULL,
      PRIMARY KEY (community_id, user_id),
      FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reward_claims (
      id TEXT PRIMARY KEY NOT NULL,
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      amount_shannons TEXT NOT NULL,
      status TEXT NOT NULL,
      fiber_payment_hash TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS test_challenge_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      steps INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL DEFAULT 'active',
      finished_at INTEGER,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sponsor_drafts (
      account_id TEXT PRIMARY KEY,
      body TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS achievement_unlocks (
      user_id TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      unlocked_on TEXT NOT NULL,
      PRIMARY KEY (user_id, achievement_id),
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
  `);
  // The goal that applied on each day is kept, so changing today's goal never rewrites earlier days.
  const columns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(verified_daily_activity)');
  if (!columns.some(column => column.name === 'goal_steps')) {
    await database.execAsync('ALTER TABLE verified_daily_activity ADD COLUMN goal_steps INTEGER');
    // Existing rows predate goal history; they take the goal in force when this update first ran.
    await database.execAsync('UPDATE verified_daily_activity SET goal_steps = (SELECT daily_step_goal FROM profiles WHERE profiles.id = verified_daily_activity.user_id) WHERE goal_steps IS NULL');
  }
}
export async function getDatabase() {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async database => {
      await migrate(database);
      return database;
    });
  }
  return databasePromise;
}

export async function getProfile(authSubjectId: string): Promise<UserProfile | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{
    id: string;
    auth_subject_id: string;
    handle: string;
    display_name: string;
    bio: string;
    avatar_uri: string | null;
    daily_step_goal: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM profiles WHERE auth_subject_id = ?', authSubjectId);

  if (!row) return null;
  return {
    id: row.id,
    authSubjectId: row.auth_subject_id,
    handle: row.handle,
    displayName: row.display_name,
    bio: row.bio,
    avatarUri: row.avatar_uri,
    dailyStepGoal: row.daily_step_goal,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function saveProfile(authSubjectId: string, input: ProfileInput) {
  const database = await getDatabase();
  const existing = await getProfile(authSubjectId);
  const now = new Date().toISOString();
  const id = existing?.id ?? `profile-${authSubjectId}`;

  await database.runAsync(
    `INSERT INTO profiles (
      id, auth_subject_id, handle, display_name, bio, avatar_uri,
      daily_step_goal, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(auth_subject_id) DO UPDATE SET
      handle = excluded.handle,
      display_name = excluded.display_name,
      bio = excluded.bio,
      avatar_uri = excluded.avatar_uri,
      daily_step_goal = excluded.daily_step_goal,
      updated_at = excluded.updated_at`,
    id,
    authSubjectId,
    input.handle,
    input.displayName,
    input.bio,
    input.avatarUri ?? null,
    input.dailyStepGoal,
    existing?.createdAt ?? now,
    now
  );
  return getProfile(authSubjectId);
}

/**
 * Stores Health Connect daily totals read on this phone. `goalSteps` is saved with each NEW day, and is
 * refreshed only for `goalFromDate` onward (normally today), so earlier days keep the goal they had.
 * The table keeps its historical name; these are ordinary tracked totals, not reward-verified evidence.
 */
/** Local-only map from a Health Connect record id to the local dates it covers (a record can span midnight). Never sent anywhere. */
export async function rememberRecordDays(records: readonly { recordId: string; days: readonly string[] }[]) {
  if (!records.length) return;
  const database = await getDatabase();
  for (const record of records) await database.runAsync('INSERT OR REPLACE INTO hc_record_days (record_id, days) VALUES (?, ?)', record.recordId, record.days.join(','));
}

/** Dates affected by the given record ids, removing the mapping for deleted ones. Unknown ids simply yield nothing. */
export async function datesForRecords(recordIds: readonly string[], forget: boolean): Promise<string[]> {
  if (!recordIds.length) return [];
  const database = await getDatabase();
  const days = new Set<string>();
  for (const recordId of recordIds) {
    const row = await database.getFirstAsync<{ days: string }>('SELECT days FROM hc_record_days WHERE record_id = ?', recordId);
    for (const day of (row?.days ?? '').split(',')) if (day) days.add(day);
    if (forget && row) await database.runAsync('DELETE FROM hc_record_days WHERE record_id = ?', recordId);
  }
  return [...days];
}

export async function upsertVerifiedActivity(
  userId: string,
  activity: readonly { localDate: string; steps: number }[],
  options: { goalSteps?: number; goalFromDate?: string } = {}
) {
  const database = await getDatabase();
  const capturedAt = new Date().toISOString();
  const goal = options.goalSteps ?? null;
  const goalFrom = options.goalFromDate ?? '9999-12-31';
  await database.withTransactionAsync(async () => {
    for (const day of activity) {
      await database.runAsync(
        `INSERT INTO verified_daily_activity
          (user_id, local_date, steps, source, captured_at, goal_steps)
         VALUES (?, ?, ?, 'health-connect', ?, ?)
         ON CONFLICT(user_id, local_date) DO UPDATE SET
          steps = excluded.steps, captured_at = excluded.captured_at,
          goal_steps = CASE WHEN excluded.local_date >= ? AND excluded.goal_steps IS NOT NULL THEN excluded.goal_steps ELSE verified_daily_activity.goal_steps END`,
        userId, day.localDate, day.steps, capturedAt, goal, goalFrom
      );
    }
  });
}

/** Days that Health Connect now reports as having no data (record deleted, source removed) go back to "no data". */
export async function clearVerifiedDays(userId: string, dates: readonly string[]) {
  if (!dates.length) return;
  const database = await getDatabase();
  await database.withTransactionAsync(async () => {
    for (const date of dates) await database.runAsync('DELETE FROM verified_daily_activity WHERE user_id=? AND local_date=?', userId, date);
  });
}

export async function getVerifiedActivity(userId: string, fromDate: string, toDate: string) {
  const database = await getDatabase();
  return database.getAllAsync<{ local_date: string; steps: number; captured_at: string; goal_steps: number | null }>(
    `SELECT local_date,steps,captured_at,goal_steps FROM verified_daily_activity
     WHERE user_id=? AND local_date BETWEEN ? AND ? ORDER BY local_date DESC`,
    userId, fromDate, toDate
  );
}

export async function getEarliestActivityDate(userId: string) {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ first: string | null }>('SELECT MIN(local_date) AS first FROM verified_daily_activity WHERE user_id=?', userId);
  return row?.first ?? null;
}

export async function getAchievementUnlocks(userId: string) {
  const database = await getDatabase();
  const rows = await database.getAllAsync<{ achievement_id: string; unlocked_on: string }>('SELECT achievement_id, unlocked_on FROM achievement_unlocks WHERE user_id=?', userId);
  return Object.fromEntries(rows.map(row => [row.achievement_id, row.unlocked_on])) as Record<string, string>;
}

/** Records the first date each achievement was seen earned; existing dates are never changed. */
export async function recordAchievementUnlocks(userId: string, achievementIds: readonly string[], unlockedOn: string) {
  if (!achievementIds.length) return;
  const database = await getDatabase();
  // Individually idempotent statements (no explicit transaction): another screen may be writing at the same moment.
  for (const achievementId of achievementIds) {
    await database.runAsync('INSERT OR IGNORE INTO achievement_unlocks (user_id, achievement_id, unlocked_on) VALUES (?, ?, ?)', userId, achievementId, unlockedOn);
  }
}

export async function ensureStarterChallenge() {
  const database = await getDatabase();
  // Existing rows (and a joined date) are never overwritten; new templates are added alongside them.
  for (const template of FREE_CHALLENGES) {
    await database.runAsync(
      `INSERT OR IGNORE INTO local_challenges
        (id, title, description, kind, target_steps, duration_days, joined_at)
       VALUES (?, ?, ?, 'free', ?, ?, NULL)`,
      template.id, template.title, template.description, template.target, template.durationDays
    );
  }
}

export async function listLocalChallenges(): Promise<LocalChallenge[]> {
  await ensureStarterChallenge();
  const database = await getDatabase();
  const rows = await database.getAllAsync<{
    id: string;
    title: string;
    description: string;
    kind: 'free';
    target_steps: number;
    duration_days: number;
    joined_at: string | null;
  }>('SELECT * FROM local_challenges ORDER BY title');
  return rows.map(row => ({
    id: row.id,
    title: row.title,
    description: row.description,
    kind: row.kind,
    targetSteps: row.target_steps,
    durationDays: row.duration_days,
    joinedAt: row.joined_at,
  }));
}

export async function joinLocalChallenge(id: string) {
  const database = await getDatabase();
  await database.runAsync(
    'UPDATE local_challenges SET joined_at = ? WHERE id = ?',
    new Date().toISOString(),
    id
  );
}

function communitySlug(name: string) {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  return `${normalized || 'community'}-${Date.now().toString(36)}`;
}

export async function createLocalCommunity(
  ownerId: string,
  input: { name: string; description: string; visibility: 'public' | 'private' }
) {
  const name = input.name.trim();
  if (name.length < 3 || name.length > 48) {
    throw new Error('Community name must be between 3 and 48 characters.');
  }
  const database = await getDatabase();
  const slug = communitySlug(name);
  const id = `community-${slug}`;
  const createdAt = new Date().toISOString();
  await database.withTransactionAsync(async () => {
    await database.runAsync(
      `INSERT INTO communities
        (id, slug, name, description, visibility, owner_id, member_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      id,
      slug,
      name,
      input.description.trim().slice(0, 240),
      input.visibility,
      ownerId,
      createdAt
    );
    await database.runAsync(
      `INSERT INTO community_memberships
        (community_id, user_id, role, joined_at)
       VALUES (?, ?, 'owner', ?)`,
      id,
      ownerId,
      createdAt
    );
  });
  return id;
}

export async function listUserCommunities(userId: string): Promise<LocalCommunity[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<{
    id: string;
    slug: string;
    name: string;
    description: string;
    visibility: 'public' | 'private';
    owner_id: string;
    member_count: number;
    created_at: string;
  }>(
    `SELECT c.* FROM communities c
     INNER JOIN community_memberships m ON m.community_id = c.id
     WHERE m.user_id = ?
     ORDER BY c.created_at DESC`,
    userId
  );
  return rows.map(row => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    visibility: row.visibility,
    ownerId: row.owner_id,
    memberCount: row.member_count,
    createdAt: row.created_at,
  }));
}

export async function getLocalCommunity(communityId: string): Promise<LocalCommunity | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ id: string; slug: string; name: string; description: string; visibility: 'public' | 'private'; owner_id: string; member_count: number; created_at: string }>(
    'SELECT * FROM communities WHERE id=?', communityId
  );
  return row ? { id: row.id, slug: row.slug, name: row.name, description: row.description, visibility: row.visibility, ownerId: row.owner_id, memberCount: row.member_count, createdAt: row.created_at } : null;
}

export async function getLocalCommunityMembers(communityId: string) {
  const database = await getDatabase();
  return database.getAllAsync<{ id: string; display_name: string; handle: string; role: string }>(
    `SELECT p.id,p.display_name,p.handle,m.role FROM community_memberships m
     JOIN profiles p ON p.id=m.user_id WHERE m.community_id=? ORDER BY m.joined_at`, communityId
  );
}

export type TestAttempt = { id: number; templateId: string; startedAt: number; steps: number; state: 'active' | 'completed' | 'expired'; finishedAt: number | null };

export async function startTestAttempt(userId: string, templateId: string) {
  const database = await getDatabase();
  const result = await database.runAsync('INSERT INTO test_challenge_attempts (user_id, template_id, started_at) VALUES (?, ?, ?)', userId, templateId, Date.now());
  return result.lastInsertRowId;
}

export async function listTestAttempts(userId: string): Promise<TestAttempt[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<{ id: number; template_id: string; started_at: number; steps: number; state: TestAttempt['state']; finished_at: number | null }>('SELECT * FROM test_challenge_attempts WHERE user_id=? ORDER BY started_at DESC LIMIT 50', userId);
  return rows.map(row => ({ id: row.id, templateId: row.template_id, startedAt: row.started_at, steps: row.steps, state: row.state, finishedAt: row.finished_at }));
}

/** Finished attempts are final: a later re-read never reopens or changes them. */
export async function updateTestAttempt(id: number, steps: number, state: TestAttempt['state']) {
  const database = await getDatabase();
  await database.runAsync("UPDATE test_challenge_attempts SET steps=?, state=?, finished_at=CASE WHEN ?='active' THEN NULL ELSE ? END WHERE id=? AND state='active'", steps, state, state, Date.now(), id);
}

/** Sponsor campaign drafts live on this phone, one per signed-in Walk account. They hold no allowance and create no obligation. */
export async function loadSponsorDraft(accountId: string): Promise<{ body: string; updatedAt: string } | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ body: string; updated_at: string }>('SELECT body, updated_at FROM sponsor_drafts WHERE account_id = ?', accountId);
  return row ? { body: row.body, updatedAt: row.updated_at } : null;
}
export async function saveSponsorDraft(accountId: string, body: string) {
  const database = await getDatabase();
  await database.runAsync('INSERT INTO sponsor_drafts (account_id, body, updated_at) VALUES (?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at', accountId, body, new Date().toISOString());
}
export async function deleteSponsorDraft(accountId: string) {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM sponsor_drafts WHERE account_id = ?', accountId);
}
