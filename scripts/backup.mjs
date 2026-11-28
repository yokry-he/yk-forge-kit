import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { PassThrough, Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip, createGunzip } from 'node:zlib';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const backupName = /^backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-f0-9-]{36}$/;
const sha = (value) => createHash('sha256').update(value).digest('hex');
const fail = (message) => { throw new Error(message); };
const identifier = (value) => /^[A-Za-z0-9_]{1,64}$/.test(value) ? value : fail('invalid_database_or_table_name');
const quote = (value) => '`' + identifier(value) + '`';
const contained = (parent, child) => child === parent || child.startsWith(parent + sep);

export function parseArgs(args, env = process.env) {
  const [command, ...rest] = args;
  if (!['create', 'restore', 'verify'].includes(command)) fail('usage: backup.mjs create|restore|verify [options]');
  const values = {};
  const allowed = new Set(command === 'verify' ? ['backup'] : command === 'restore'
    ? ['backup', 'database', 'artifacts-dir', 'container']
    : ['database', 'artifacts-dir', 'destination', 'container', 'keep-last', 'max-days']);
  let force = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (flag === '--force' || flag === '--yes-overwrite') {
      if (command !== 'restore' || force) fail('invalid_or_duplicate_option');
      force = true; continue;
    }
    const name = flag?.slice(2);
    if (!flag?.startsWith('--') || !allowed.has(name) || values[name] !== undefined ||
        !rest[i + 1] || rest[i + 1].startsWith('--')) fail('invalid_or_duplicate_option');
    values[name] = rest[++i];
  }
  const integer = (value, fallback) => {
    if (value === undefined || value === '') return fallback;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) fail('invalid_retention');
    return Number(value);
  };
  const options = {
    command, force, backup: values.backup && resolve(values.backup),
    database: values.database, databaseUrl: env.DATABASE_URL,
    artifactsDir: values['artifacts-dir'] ?? env.FORGEKIT_ARTIFACT_DIR,
    destination: resolve(values.destination ?? env.FORGEKIT_BACKUP_DIR ?? './backups'),
    container: values.container ?? env.FORGEKIT_BACKUP_MYSQL_CONTAINER,
    keepLast: integer(values['keep-last'] ?? env.FORGEKIT_BACKUP_KEEP_LAST, 7),
    maxDays: integer(values['max-days'] ?? env.FORGEKIT_BACKUP_MAX_DAYS, 0),
  };
  if (options.database) identifier(options.database);
  if (options.container && !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(options.container)) fail('invalid_container');
  if (command !== 'create' && !options.backup) fail('backup_directory_required');
  if (command !== 'verify' && (!options.artifactsDir || !options.databaseUrl)) fail('DATABASE_URL_and_artifacts_dir_required');
  if (options.artifactsDir) options.artifactsDir = resolve(options.artifactsDir);
  return options;
}

export function keyFingerprint(value) {
  if (!value) return null;
  if (!/^[a-fA-F0-9]{64}$/.test(value)) fail('invalid_encryption_key');
  return sha(Buffer.from(value, 'hex')).slice(0, 24);
}

// A bounded streaming guard: platform key material is never serialized, even if
// accidentally copied into an artifact or database value. No input is logged.
export function keyGuard(value) {
  keyFingerprint(value);
  const patterns = value ? [value, value.toLowerCase(), value.toUpperCase(), Buffer.from(value, 'hex'),
    Buffer.from(value, 'hex').toString('base64')].map((v) => Buffer.isBuffer(v) ? v : Buffer.from(v)) : [];
  let tail = Buffer.alloc(0);
  return new Transform({ transform(chunk, _encoding, done) {
    const bytes = Buffer.concat([tail, chunk]);
    if (patterns.some((pattern) => bytes.includes(pattern))) return done(new Error('encryption_key_found_in_backup_input'));
    tail = bytes.subarray(-63);
    done(null, chunk);
  } });
}

// All storage must be private to the operator. Reject symlinks in ancestors as
// well as entries; never follow links into credentials or outside the target.
export async function checkedDirectory(path, create = false) {
  path = resolve(path);
  let current = sep;
  for (const part of path.split(sep).filter(Boolean)) {
    current = join(current, part);
    if (create) await mkdir(current, { mode: 0o700 }).catch((error) => { if (error.code !== 'EEXIST') throw error; });
    const stat = await lstat(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail('unsafe_directory');
  }
  return path;
}

async function regularFile(path) {
  await checkedDirectory(dirname(path));
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) fail('unsafe_file');
  return stat;
}

export async function inventory(directory, skipStaging = false) {
  await checkedDirectory(directory);
  const files = [], directories = [];
  async function visit(prefix, depth) {
    if (depth > 64) fail('directory_depth_limit');
    for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      safeRelative(path);
      const stat = await lstat(join(directory, path));
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        if (skipStaging && depth === 1 && uuid.test(prefix) && entry.name.startsWith('.staging-') &&
            uuid.test(entry.name.slice('.staging-'.length))) continue;
        directories.push(path); await visit(path, depth + 1);
      } else {
        await regularFile(join(directory, path)); files.push(path);
      }
    }
  }
  await visit('', 0);
  return { files: files.sort(), directories: directories.sort() };
}

function safeRelative(path) {
  if (typeof path !== 'string' || !path || /[\\\x00-\x1f:]/.test(path) ||
      path.split('/').some((p) => !p || p === '.' || p === '..')) fail('unsafe_manifest_path');
  return path;
}

function meter(limit = Number.MAX_SAFE_INTEGER) {
  const hash = createHash('sha256'); let size = 0;
  return {
    stream: new Transform({ transform(chunk, _encoding, done) {
      hash.update(chunk); size += chunk.length;
      done(size > limit ? new Error('backup_size_mismatch') : null, chunk);
    } }),
    result: () => ({ sha256: hash.digest('hex'), size }),
  };
}

async function compress(input, destination, key) {
  const content = meter(), compressed = meter();
  await pipeline(input, keyGuard(key), content.stream, createGzip(), compressed.stream,
    createWriteStream(destination, { flags: 'wx', mode: 0o600 }));
  const original = content.result();
  return { ...compressed.result(), content_sha256: original.sha256, content_size: original.size };
}

async function expand(source, entry, output = new Writable({ write(_chunk, _encoding, done) { done(); } })) {
  await regularFile(source);
  const compressed = meter(entry.size), content = meter(entry.content_size);
  await pipeline(createReadStream(source, { flags: constants.O_RDONLY | constants.O_NOFOLLOW }), compressed.stream,
    createGunzip(), content.stream, output);
  const a = compressed.result(), b = content.result();
  if (a.sha256 !== entry.sha256 || a.size !== entry.size || b.sha256 !== entry.content_sha256 ||
      b.size !== entry.content_size) fail('backup_checksum_mismatch');
}

export async function migrationJournal() {
  const directory = join(root, 'packages/db/drizzle');
  const journal = JSON.parse(await readFile(join(directory, 'meta/_journal.json'), 'utf8'));
  return Promise.all(journal.entries.map(async (entry) => ({ tag: entry.tag, when: entry.when,
    hash: sha(await readFile(join(directory, `${entry.tag}.sql`))) })));
}

function validateManifest(manifest) {
  if (manifest?.format_version !== 1 || !Number.isFinite(Date.parse(manifest.created_at)) ||
      typeof manifest.app_version !== 'string' ||
      !(manifest.git_revision === null || /^[a-fA-F0-9]{7,64}$/.test(manifest.git_revision)) ||
      !(manifest.key_fingerprint === null || /^[a-f0-9]{24}$/.test(manifest.key_fingerprint)) ||
      !Array.isArray(manifest.files) || !Array.isArray(manifest.directories) ||
      !Array.isArray(manifest.migrations) || !manifest.migrations.length ||
      !manifest.database || !manifest.database.row_counts || typeof manifest.database.row_counts !== 'object') fail('invalid_manifest');
  identifier(manifest.database.name);
  if (![manifest.database.charset, manifest.database.collation].every((value) => typeof value === 'string' && /^[a-z0-9_]+$/.test(value))) fail('invalid_manifest_database_defaults');
  for (const [table, count] of Object.entries(manifest.database.row_counts)) {
    identifier(table); if (typeof count !== 'string' || !/^\d+$/.test(count)) fail('invalid_manifest_row_count');
  }
  for (const migration of manifest.migrations) {
    if (typeof migration.tag !== 'string' || !Number.isSafeInteger(migration.when) || !/^[a-f0-9]{64}$/.test(migration.hash)) fail('invalid_manifest_migrations');
  }
  const paths = new Set(), artifactPaths = new Set(manifest.directories.map(safeRelative));
  if (artifactPaths.size !== manifest.directories.length) fail('duplicate_manifest_path');
  let databases = 0;
  for (const file of manifest.files) {
    if (!(file.kind === 'database' && file.path === 'database.sql.gz') &&
        !(file.kind === 'artifact' && /^artifacts\/\d+\.gz$/.test(file.path))) fail('invalid_manifest_file');
    if (paths.has(file.path)) fail('duplicate_manifest_path');
    paths.add(file.path);
    if (file.kind === 'database') databases++;
    else {
      safeRelative(file.artifact_path);
      if (artifactPaths.has(file.artifact_path)) fail('duplicate_manifest_path');
      artifactPaths.add(file.artifact_path);
    }
    if (![file.sha256, file.content_sha256].every((v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)) ||
        ![file.size, file.content_size].every((v) => Number.isSafeInteger(v) && v >= 0)) fail('invalid_manifest_digest');
  }
  if (databases !== 1) fail('invalid_manifest_database');
  for (const path of artifactPaths) {
    let parent = path;
    while (parent.includes('/')) {
      parent = parent.slice(0, parent.lastIndexOf('/'));
      if (!manifest.directories.includes(parent)) fail('missing_manifest_directory');
    }
  }
  return manifest;
}

export async function writeManifest(directory, manifest, key) {
  validateManifest(manifest);
  const data = JSON.stringify(manifest, null, 2) + '\n';
  await pipeline(Readable.from([data]), keyGuard(key), new Writable({ write(_chunk, _encoding, done) { done(); } }));
  await writeFile(join(directory, 'manifest.json'), data, { mode: 0o600, flag: 'wx' });
  await writeFile(join(directory, 'manifest.sha256'), sha(data) + '\n', { mode: 0o600, flag: 'wx' });
}

export async function verifyBackup(directory) {
  await checkedDirectory(directory);
  await regularFile(join(directory, 'manifest.json'));
  await regularFile(join(directory, 'manifest.sha256'));
  const data = await readFile(join(directory, 'manifest.json'));
  if ((await readFile(join(directory, 'manifest.sha256'), 'utf8')).trim() !== sha(data)) fail('manifest_checksum_mismatch');
  const manifest = validateManifest(JSON.parse(data.toString('utf8')));
  const actual = await inventory(directory);
  const expected = [...manifest.files.map((file) => file.path), 'manifest.json', 'manifest.sha256'].sort();
  if (JSON.stringify(actual.files) !== JSON.stringify(expected) ||
      actual.directories.some((path) => path !== 'artifacts')) fail('unexpected_backup_entries');
  for (const file of manifest.files) await expand(join(directory, file.path), file);
  return manifest;
}

// Passwords and SQL are supplied via environment/stdin, never argv. Raw client
// diagnostics can contain SQL/values and are deliberately not forwarded.
export function mysqlCommand(options, tool, extra = [], env = process.env) {
  let url;
  try { url = new URL(options.databaseUrl); } catch { fail('invalid_DATABASE_URL'); }
  if (url.protocol !== 'mysql:' || url.search || url.hash) fail('unsupported_DATABASE_URL');
  const database = identifier(options.database ?? decodeURIComponent(url.pathname.slice(1)));
  const args = ['--no-defaults', '--protocol=TCP', '--host', url.hostname, '--port', url.port || '3306',
    '--user', decodeURIComponent(url.username), '--default-character-set=utf8mb4', ...extra];
  const childEnv = { ...env, MYSQL_PWD: decodeURIComponent(url.password), DATABASE_URL: undefined,
    FORGEKIT_DEPLOY_ENCRYPTION_KEY: undefined, MYSQL_TEST_LOGIN_FILE: '/dev/null' };
  return { database, command: options.container ? 'docker' : tool,
    args: options.container ? ['exec', '-i', '--env', 'MYSQL_PWD', '--env', 'MYSQL_TEST_LOGIN_FILE', options.container, tool, ...args] : args,
    env: childEnv };
}

async function client(options, tool, args, consume, input) {
  const config = mysqlCommand(options, tool, args);
  const child = spawn(config.command, config.args, { env: config.env, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stderr.resume();
  const finished = new Promise((done, reject) => {
    child.once('error', () => reject(new Error(`${tool}_start_failed`)));
    child.once('close', (code) => code === 0 ? done() : reject(new Error(`${tool}_failed_check_connection_permissions_and_client_version`)));
  });
  const tasks = [finished, consume(child.stdout)];
  if (input) tasks.push(pipeline(input, child.stdin));
  else child.stdin.end();
  try { await Promise.all(tasks); }
  catch (error) { child.kill('SIGTERM'); await Promise.allSettled(tasks); throw error; }
}

export async function query(options, sql, database) {
  let text = '';
  await client(options, 'mysql', ['--batch', '--raw', '--skip-column-names', ...(database ? [database] : [])],
    async (stdout) => {
      for await (const chunk of stdout) {
        text += chunk;
        if (text.length > 64 * 1024 * 1024) fail('mysql_metadata_limit');
      }
    }, Readable.from([sql]));
  return text.trimEnd().split('\n').filter(Boolean).map((line) => line.split('\t'));
}

async function checkMigrations(options, database, expected) {
  const applied = await query(options, 'SELECT hash, created_at FROM __drizzle_migrations ORDER BY id;', database);
  if (JSON.stringify(applied) !== JSON.stringify(expected.map((entry) => [entry.hash, String(entry.when)]))) fail('migration_state_mismatch');
}

async function rowCounts(options, database) {
  const tables = await query(options, `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='${database}' AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME;`);
  const counts = {};
  for (const [table] of tables) {
    const [[count]] = await query(options, `SELECT COUNT(*) FROM ${quote(table)};`, database);
    counts[table] = count;
  }
  return counts;
}

export function retentionSelection(backups, keepLast, maxDays, now = Date.now()) {
  const ordered = [...backups].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  // Always preserve the newest complete backup, including when max-days is tiny.
  return ordered.filter((entry, index) => index > 0 &&
    ((keepLast > 0 && index >= keepLast) || (maxDays > 0 && now - Date.parse(entry.created_at) > maxDays * 86400000)));
}

async function prune(options) {
  const backups = [];
  for (const entry of await readdir(options.destination, { withFileTypes: true })) {
    if (!backupName.test(entry.name) || !entry.isDirectory()) continue;
    // Never remove incomplete, corrupt or unrelated directories automatically.
    try {
      const manifest = await verifyBackup(join(options.destination, entry.name));
      backups.push({ name: entry.name, created_at: manifest.created_at });
    } catch { console.warn('retention_skipped_invalid_backup'); }
  }
  for (const entry of retentionSelection(backups, options.keepLast, options.maxDays)) {
    await rm(join(options.destination, entry.name), { recursive: true });
    console.log(`retention_removed ${entry.name}`);
  }
}

function checkStoragePaths(options) {
  const artifacts = options.artifactsDir;
  if (contained(artifacts, root) || contained(root, artifacts) || artifacts === sep) fail('artifacts_must_be_outside_repository');
  for (const path of [options.backup, options.command === 'create' ? options.destination : undefined].filter(Boolean)) {
    if (contained(artifacts, path) || contained(path, artifacts)) fail('backup_and_artifacts_must_not_overlap');
  }
}

export async function createBackup(options, env = process.env) {
  checkStoragePaths(options);
  const key = env.FORGEKIT_DEPLOY_ENCRYPTION_KEY;
  const fingerprint = keyFingerprint(key);
  const database = mysqlCommand(options, 'mysql').database;
  const migrations = await migrationJournal();
  await checkMigrations(options, database, migrations);
  const [[charset, collation]] = await query(options, `SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='${database}';`);
  const nonTransactional = await query(options, `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='${database}' AND TABLE_TYPE='BASE TABLE' AND ENGINE <> 'InnoDB';`);
  if (nonTransactional.length) fail('non_transactional_tables_not_supported');
  const artifactInventory = await inventory(options.artifactsDir, true);
  await checkedDirectory(options.destination, true);
  const lock = join(options.destination, '.backup.lock');
  await mkdir(lock, { mode: 0o700 });
  let staging;
  try {
    const created = new Date().toISOString();
    const name = `backup-${created.replace(/[:.]/g, '-')}-${randomUUID()}`;
    staging = await mkdtemp(join(options.destination, '.incomplete-'));
    await mkdir(join(staging, 'artifacts'), { mode: 0o700 });
    const files = [];
    const before = await rowCounts(options, database);
    await client(options, 'mysqldump', ['--single-transaction', '--routines', '--triggers', '--events', '--hex-blob',
      '--set-gtid-purged=OFF', '--no-tablespaces', '--skip-add-locks', database], async (stdout) => {
      files.push({ kind: 'database', path: 'database.sql.gz', ...await compress(stdout, join(staging, 'database.sql.gz'), key) });
    });
    for (const [index, path] of artifactInventory.files.entries()) {
      const entry = `artifacts/${index}.gz`;
      await regularFile(join(options.artifactsDir, path));
      files.push({ kind: 'artifact', path: entry, artifact_path: path,
        ...await compress(createReadStream(join(options.artifactsDir, path), { flags: constants.O_RDONLY | constants.O_NOFOLLOW }), join(staging, entry), key) });
    }
    const after = await rowCounts(options, database);
    if (JSON.stringify(before) !== JSON.stringify(after) ||
        JSON.stringify(artifactInventory) !== JSON.stringify(await inventory(options.artifactsDir, true))) fail('source_changed_pause_all_writers');
    await checkMigrations(options, database, migrations);
    const app = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    await writeManifest(staging, { format_version: 1, created_at: created, app_version: app.version,
      git_revision: env.FORGEKIT_BACKUP_GIT_REVISION || env.GITHUB_SHA || null,
      database: { name: database, charset, collation, row_counts: after }, migrations, key_fingerprint: fingerprint,
      directories: artifactInventory.directories, files }, key);
    await verifyBackup(staging);
    const destination = join(options.destination, name);
    await rename(staging, destination); staging = undefined;
    console.log(`backup_created ${destination}`);
    await prune(options);
    return destination;
  } finally {
    if (staging) await rm(staging, { recursive: true, force: true });
    await rm(lock, { recursive: true });
  }
}

export function assertOverwriteAllowed(databaseNonempty, artifactsNonempty, force) {
  if ((databaseNonempty || artifactsNonempty) && !force) fail('target_not_empty_use_--yes-overwrite_only_after_review');
}

export async function restoreBackup(options, env = process.env) {
  checkStoragePaths(options);
  const manifest = await verifyBackup(options.backup);
  if (JSON.stringify(manifest.migrations) !== JSON.stringify(await migrationJournal())) fail('migration_journal_mismatch_use_matching_app_revision');
  const fingerprint = keyFingerprint(env.FORGEKIT_DEPLOY_ENCRYPTION_KEY);
  if (!fingerprint || !manifest.key_fingerprint || fingerprint !== manifest.key_fingerprint) console.warn('WARNING encryption_key_missing_or_fingerprint_mismatch_secrets_may_be_unreadable');
  const database = mysqlCommand(options, 'mysql').database;
  if (['mysql', 'sys', 'performance_schema', 'information_schema'].includes(database.toLowerCase())) fail('system_database_refused');
  const objects = await query(options, `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='${database}' UNION ALL SELECT ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA='${database}' UNION ALL SELECT EVENT_NAME FROM information_schema.EVENTS WHERE EVENT_SCHEMA='${database}';`);
  let artifactExists = true;
  try { await checkedDirectory(options.artifactsDir); }
  catch (error) { if (error.code !== 'ENOENT') throw error; artifactExists = false; }
  const artifactNonempty = artifactExists && (await readdir(options.artifactsDir)).length > 0;
  assertOverwriteAllowed(objects.length > 0, artifactNonempty, options.force);
  await checkedDirectory(dirname(options.artifactsDir), true);
  const lock = options.artifactsDir + '.restore.lock';
  await mkdir(lock, { mode: 0o700 });
  let staging;
  try {
    staging = await mkdtemp(join(dirname(options.artifactsDir), '.restore-'));
    for (const path of manifest.directories) await mkdir(join(staging, path), { recursive: true, mode: 0o700 });
    for (const file of manifest.files.filter((entry) => entry.kind === 'artifact')) {
      await expand(join(options.backup, file.path), file, createWriteStream(join(staging, file.artifact_path), { flags: 'wx', mode: 0o600 }));
    }
    // No target writes occur until the entire backup has passed validation and
    // artifact staging. DDL/import cannot be rolled back; keep services stopped.
    if (options.force) await query(options, `DROP DATABASE IF EXISTS ${quote(database)};`);
    await query(options, `CREATE DATABASE IF NOT EXISTS ${quote(database)} CHARACTER SET ${manifest.database.charset} COLLATE ${manifest.database.collation};`);
    await query(options, `ALTER DATABASE ${quote(database)} CHARACTER SET ${manifest.database.charset} COLLATE ${manifest.database.collation};`);
    const dump = manifest.files.find((entry) => entry.kind === 'database');
    const sql = new PassThrough();
    const importing = client(options, 'mysql', ['--binary-mode', database], async (stdout) => { for await (const _ of stdout) { /* discard */ } }, sql);
    const unpacking = expand(join(options.backup, dump.path), dump, sql);
    try { await Promise.all([importing, unpacking]); }
    catch (error) { sql.destroy(); await Promise.allSettled([importing, unpacking]); throw error; }
    await checkMigrations(options, database, manifest.migrations);
    const counts = await rowCounts(options, database);
    let matches = true;
    for (const table of new Set([...Object.keys(manifest.database.row_counts), ...Object.keys(counts)])) {
      const expected = manifest.database.row_counts[table], actual = counts[table];
      console.log(`row_count ${table} expected=${expected ?? 'missing'} actual=${actual ?? 'missing'}`);
      if (expected !== actual) matches = false;
    }
    if (!matches) fail('restored_row_counts_mismatch');
    const previous = artifactExists ? options.artifactsDir + '.previous-' + randomUUID() : undefined;
    if (previous) await rename(options.artifactsDir, previous);
    try { await rename(staging, options.artifactsDir); staging = undefined; }
    catch (error) {
      if (previous) await rename(previous, options.artifactsDir);
      throw error;
    }
    if (previous) await rm(previous, { recursive: true });
    console.log(`restore_complete database=${database} artifacts=${options.artifactsDir} migrations=matched`);
  } finally {
    if (staging) await rm(staging, { recursive: true, force: true });
    await rm(lock, { recursive: true });
  }
}

export async function main(args = process.argv.slice(2), env = process.env) {
  const options = parseArgs(args, env);
  if (options.command === 'create') return createBackup(options, env);
  if (options.command === 'restore') return restoreBackup(options, env);
  const manifest = await verifyBackup(options.backup);
  console.log(`backup_verified files=${manifest.files.length} created_at=${manifest.created_at}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    // Never print child diagnostics, URL, SQL, or arbitrary filesystem names.
    const message = error instanceof Error && /^[A-Za-z_][A-Za-z0-9_\-]*$/.test(error.message) ? error.message : 'backup_operation_failed';
    console.error(`backup_error ${message}`);
    process.exitCode = 1;
  });
}
