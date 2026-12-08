const { assertBrowserEnvironment, DATABASE } = require('./environment.cjs');
const DEADLOCK_DETECTED = '40P01';
const LOCK_NOT_AVAILABLE = '55P03';
const ATTEMPTS = 5;
/**
 * Below the 10 s after which frontend/e2e/fixtures.ts kills this script, so a
 * reset that waits for a lock fails with the sessions holding it instead of
 * being killed without a word.
 */
const LOCK_TIMEOUT_MS = 8000;
// TypeORM's default; src/database sets no other name.
const MIGRATIONS_TABLE = 'migrations';
/**
 * One statement that empties every given table except the migrations table,
 * so a new table needs no list here. All FK-related tables go together;
 * deliberately no CASCADE and no public reset endpoint.
 */
function truncateStatement(tables) {
  const names = tables.filter(name => name !== MIGRATIONS_TABLE);
  if (!names.length) throw new Error('No tables to reset; is the schema migrated?');
  const quoted = names.map(name => `"${name.replace(/"/g, '""')}"`);
  return `TRUNCATE TABLE ${quoted.join(', ')} RESTART IDENTITY`;
}
/** The other sessions that hold locks on the app's tables, as one line each. */
async function lockHolders(client) {
  const { rows } = await client.query(
    `SELECT a.pid, a.backend_type, a.application_name, a.state,
            round(extract(epoch FROM now() - a.xact_start)::numeric, 1) AS xact_seconds,
            left(regexp_replace(a.query, '\\s+', ' ', 'g'), 200) AS query,
            string_agg(DISTINCT c.relname || ':' || l.mode, ', ') AS locks
       FROM pg_locks l
       JOIN pg_class c ON c.oid = l.relation
       JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
       JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.pid <> pg_backend_pid() AND l.granted
      GROUP BY a.pid, a.backend_type, a.application_name, a.state, a.xact_start, a.query`,
  );
  return rows.map(row => JSON.stringify(row));
}
async function truncate(client, statement) {
  // A request of the test before may still read these tables in another
  // order. Postgres then ends one side; when it is the reset, it tries again.
  for (let attempt = 1; ; attempt += 1) {
    try {
      await client.query(statement);
      return;
    } catch (error) {
      if (error.code === LOCK_NOT_AVAILABLE) {
        const holders = await lockHolders(client).catch(() => []);
        error.message = [`Reset waited ${LOCK_TIMEOUT_MS} ms for a lock; held by:`, ...holders].join('\n  ');
      }
      if (error.code !== DEADLOCK_DETECTED || attempt === ATTEMPTS) throw error;
    }
  }
}
async function reset() {
  assertBrowserEnvironment(process.env);
  const { Client } = require('pg');
  const client = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME, connectionTimeoutMillis: 5000,
    application_name: 'browser-e2e-reset', lock_timeout: LOCK_TIMEOUT_MS,
  });
  try {
    await client.connect();
    const { rows } = await client.query('SELECT current_database() AS name');
    if (rows[0]?.name !== DATABASE) throw new Error('Refusing to reset an unexpected database');
    const tables = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    await truncate(client, truncateStatement(tables.rows.map(row => row.tablename)));
  } catch (error) {
    // Said before closing: a close that hangs must not swallow the reason.
    console.error(error.message);
    process.exitCode = 1;
  } finally { await client.end(); }
}
if (require.main === module)
  reset().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { truncateStatement };
