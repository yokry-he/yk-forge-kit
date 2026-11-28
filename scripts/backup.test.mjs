import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { assertOverwriteAllowed, createBackup, inventory, keyFingerprint, keyGuard, migrationJournal, mysqlCommand,
  parseArgs, restoreBackup, retentionSelection, verifyBackup, writeManifest } from './backup.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const environment = { DATABASE_URL: 'mysql://operator:p%40ssword@127.0.0.1:33306/forgekit', FORGEKIT_ARTIFACT_DIR: '/tmp/b27-artifacts' };

test('strict arguments, environment defaults, overrides and retention validation', () => {
  const options = parseArgs(['create', '--database', 'scratch', '--keep-last', '3', '--max-days', '14', '--container', 'mysql-8'], environment);
  assert.equal(options.database, 'scratch'); assert.equal(options.keepLast, 3); assert.equal(options.maxDays, 14);
  assert.equal(options.container, 'mysql-8'); assert.equal(options.force, false);
  assert.equal(parseArgs(['restore', '--backup', '/tmp/snapshot', '--yes-overwrite'], environment).force, true);
  assert.equal(parseArgs(['verify', '--backup', '/tmp/snapshot'], {}).command, 'verify');
  assert.equal(parseArgs(['create'], { ...environment, FORGEKIT_BACKUP_KEEP_LAST: '0', FORGEKIT_BACKUP_MAX_DAYS: '30' }).maxDays, 30);
  for (const args of [[], ['restore'], ['create', '--unknown', 'x'], ['create', '--keep-last', '-1'],
    ['create', '--max-days', '1.5'], ['create', '--keep-last', '9007199254740992'], ['create', '--database', 'x;DROP'],
    ['create', '--container', '--privileged'], ['create', '--keep-last', '1', '--keep-last', '2'],
    ['create', '--force'], ['restore', '--backup', '/tmp/x', '--destination', '/tmp/y'],
    ['verify', '--backup', '/tmp/x', '--force']]) {
    assert.throws(() => parseArgs(args, environment));
  }
});

test('host and docker commands keep password and encryption key out of argv/environment', () => {
  for (const container of [undefined, 'mysql-8']) {
    const options = parseArgs(['create'], environment); options.container = container;
    const invocation = mysqlCommand(options, 'mysqldump', ['--single-transaction'], { FORGEKIT_DEPLOY_ENCRYPTION_KEY: 'private' });
    assert.equal(invocation.env.MYSQL_PWD, 'p@ssword');
    assert.equal(invocation.env.FORGEKIT_DEPLOY_ENCRYPTION_KEY, undefined);
    assert.equal(invocation.env.DATABASE_URL, undefined);
    assert.doesNotMatch(JSON.stringify(invocation.args), /p@ssword|p%40ssword|private/);
    assert.equal(invocation.command, container ? 'docker' : 'mysqldump');
    if (container) assert.deepEqual(invocation.args.slice(0, 8), ['exec', '-i', '--env', 'MYSQL_PWD', '--env', 'MYSQL_TEST_LOGIN_FILE', 'mysql-8', 'mysqldump']);
  }
  assert.throws(() => mysqlCommand({ ...parseArgs(['create'], environment), databaseUrl: environment.DATABASE_URL + '?ssl=false' }, 'mysql'));
});

test('retention supports count, age, disabled policies, keeps newest, and does not mutate input', () => {
  const backups = [1, 4, 2, 3].map((day) => ({ name: String(day), created_at: `2026-11-0${day}T00:00:00Z` }));
  const now = Date.parse('2026-11-05T00:00:00Z');
  assert.deepEqual(retentionSelection(backups, 2, 0, now).map((b) => b.name), ['2', '1']);
  assert.deepEqual(retentionSelection(backups, 0, 2, now).map((b) => b.name), ['2', '1']);
  assert.deepEqual(retentionSelection(backups, 0, 0, now), []);
  assert.equal(retentionSelection(backups, 1, 1, now + 1000000000).length, 3);
  assert.equal(backups[0].name, '1');
});

test('nonempty database OR artifacts requires explicit overwrite authorization', () => {
  for (const [database, artifacts] of [[true, false], [false, true], [true, true]]) {
    assert.throws(() => assertOverwriteAllowed(database, artifacts, false), /target_not_empty/);
    assert.doesNotThrow(() => assertOverwriteAllowed(database, artifacts, true));
  }
  assert.doesNotThrow(() => assertOverwriteAllowed(false, false, false));
});

test('create and restore reject the repository root and descendants before accessing storage or MySQL', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  for (const artifacts of [root, resolve(root), join(root, 'docs'), join(root, 'docs/zh-CN')]) {
    for (const command of ['create', 'restore']) {
      const args = [command, '--artifacts-dir', artifacts];
      if (command === 'restore') args.push('--backup', '/tmp/nonexistent-b27-backup');
      const options = parseArgs(args, environment);
      await assert.rejects(command === 'create' ? createBackup(options) : restoreBackup(options),
        /artifacts_must_be_outside_repository/);
    }
  }
});

test('only build-level staging UUID directories are excluded; committed staging-like content is archived and restored', async (t) => {
  const work = await mkdtemp(join(tmpdir(), 'b27-roundtrip-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  const artifacts = join(work, 'source'), restored = join(work, 'restored'), backups = join(work, 'backups');
  const build = randomUUID(), snapshot = `${build}/${randomUUID()}`, staging = `${build}/.staging-${randomUUID()}`;
  const committed = new Map([
    [`${snapshot}/index.html`, '<html>committed</html>'],
    [`${snapshot}/.staging-assets/data.json`, '{"committed":true}'],
    [`${snapshot}/.staging-${randomUUID()}/nested.json`, 'nested UUID directory'],
    [`${snapshot}/.staging-file`, 'committed file'],
    [`${build}/.staging-assets/data.json`, 'non-UUID name'],
    [`other/.staging-${randomUUID()}/data.json`, 'non-UUID build'],
    [`.staging-${randomUUID()}/data.json`, 'root directory'],
    [`${build}/.staging-${randomUUID()}`, 'file with staging UUID name'],
  ]);
  for (const [path, content] of committed) {
    await mkdir(dirname(join(artifacts, path)), { recursive: true });
    await writeFile(join(artifacts, path), content);
  }
  const empty = `${snapshot}/.staging-empty`;
  await mkdir(join(artifacts, empty));
  await mkdir(join(artifacts, staging));
  const key = randomBytes(32).toString('hex');
  await writeFile(join(artifacts, staging, 'private'), key);
  const expected = await inventory(artifacts, true);
  assert.deepEqual(expected.files, [...committed.keys()].sort());
  assert.ok(!expected.directories.includes(staging));
  assert.ok(expected.directories.includes(empty));
  assert.ok((await inventory(artifacts)).files.includes(`${staging}/private`));

  // Stub only the MySQL clients; exercise the real CLI, archive and restore paths.
  const bin = join(work, 'bin');
  await mkdir(bin);
  const migrations = (await migrationJournal()).map((entry) => `${entry.hash}\t${entry.when}`).join('\n');
  const client = `#!${process.execPath}
let sql = '';
for await (const chunk of process.stdin) sql += chunk;
if (process.argv[1].endsWith('/mysqldump')) console.log('SELECT 1;');
else if (sql.startsWith('SELECT hash, created_at')) console.log(${JSON.stringify(migrations)});
else if (sql.startsWith('SELECT DEFAULT_CHARACTER_SET_NAME')) console.log('utf8mb4\\tutf8mb4_0900_ai_ci');
`;
  for (const name of ['mysql', 'mysqldump']) await writeFile(join(bin, name), client, { mode: 0o700 });
  const env = { ...process.env, ...environment, PATH: `${bin}:${process.env.PATH}`,
    FORGEKIT_DEPLOY_ENCRYPTION_KEY: key, FORGEKIT_BACKUP_MYSQL_CONTAINER: '',
    FORGEKIT_BACKUP_GIT_REVISION: '', GITHUB_SHA: '' };
  const script = fileURLToPath(new URL('./backup.mjs', import.meta.url));
  const run = (args) => promisify(execFile)(process.execPath, [script, ...args], { env });
  await run(['create', '--artifacts-dir', artifacts, '--destination', backups, '--keep-last', '0', '--max-days', '0']);
  const [name] = await readdir(backups);
  const backup = join(backups, name);
  const manifest = await verifyBackup(backup);
  assert.deepEqual(manifest.directories, expected.directories);
  const files = manifest.files.filter((entry) => entry.kind === 'artifact');
  assert.deepEqual(files.map((entry) => entry.artifact_path), [...committed.keys()].sort());
  for (const file of files) {
    assert.equal(gunzipSync(await readFile(join(backup, file.path))).toString(), committed.get(file.artifact_path));
  }
  await run(['restore', '--backup', backup, '--artifacts-dir', restored]);
  assert.deepEqual(await inventory(restored), expected);
  for (const [path, content] of committed) assert.equal(await readFile(join(restored, path), 'utf8'), content);
});

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'b27-unit-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'artifacts'));
  const files = [];
  for (const [path, content, kind, artifact_path] of [
    ['database.sql.gz', 'SELECT 1;\n', 'database', undefined],
    ['artifacts/0.gz', 'hello artifact\0', 'artifact', 'build/index.html'],
  ]) {
    const data = Buffer.from(content), compressed = gzipSync(data);
    await writeFile(join(directory, path), compressed);
    files.push({ path, kind, ...(artifact_path ? { artifact_path } : {}), size: compressed.length, sha256: hash(compressed),
      content_size: data.length, content_sha256: hash(data) });
  }
  const key = randomBytes(32).toString('hex');
  const manifest = { format_version: 1, created_at: new Date().toISOString(), app_version: '0.0.0', git_revision: null,
    database: { name: 'forgekit', charset: 'utf8mb4', collation: 'utf8mb4_0900_ai_ci', row_counts: { projects: '1' } }, key_fingerprint: keyFingerprint(key),
    migrations: await migrationJournal(), directories: ['build', 'empty'], files };
  await writeManifest(directory, manifest, key);
  return { directory, manifest, key };
}

async function replaceManifest(directory, manifest) {
  await rm(join(directory, 'manifest.json')); await rm(join(directory, 'manifest.sha256'));
  await writeManifest(directory, manifest);
}

test('manifest creation, full gzip verification and no master key in archive', async (t) => {
  const { directory, manifest, key } = await fixture(t);
  assert.deepEqual(await verifyBackup(directory), manifest);
  for (const file of (await inventory(directory)).files) {
    assert.equal((await readFile(join(directory, file))).includes(Buffer.from(key)), false);
    assert.equal((await readFile(join(directory, file))).includes(Buffer.from(key, 'hex')), false);
  }
  assert.equal(keyFingerprint(key.toUpperCase()), keyFingerprint(key));
  assert.throws(() => keyFingerprint('bad'));
});

test('key guard refuses hexadecimal, binary and base64 key material across chunks', async () => {
  const key = randomBytes(32).toString('hex');
  for (const content of [Buffer.from(key), Buffer.from(key.toUpperCase()), Buffer.from(key, 'hex'), Buffer.from(Buffer.from(key, 'hex').toString('base64'))]) {
    await assert.rejects(pipeline(Readable.from([Buffer.from('prefix'), content.subarray(0, 10), content.subarray(10)]),
      keyGuard(key), new Writable({ write(_data, _encoding, done) { done(); } })), /encryption_key_found/);
  }
});

test('manifest tampering is detected before restore contacts the target', async (t) => {
  const { directory } = await fixture(t);
  await writeFile(join(directory, 'manifest.json'), '{"password":"do-not-log"}');
  await assert.rejects(verifyBackup(directory), /manifest_checksum_mismatch/);
  await assert.rejects(restoreBackup(parseArgs(['restore', '--backup', directory], environment)), /manifest_checksum_mismatch/);
});

test('compressed data, raw content hash and unexpected entries detect tampering', async (t) => {
  const { directory, manifest } = await fixture(t);
  await writeFile(join(directory, 'artifacts/0.gz'), gzipSync('tampered'));
  await assert.rejects(verifyBackup(directory), /backup_(checksum|size)_mismatch/);
  manifest.files[1].sha256 = hash(gzipSync('tampered'));
  manifest.files[1].size = gzipSync('tampered').length;
  await replaceManifest(directory, manifest);
  await assert.rejects(verifyBackup(directory), /backup_(checksum|size)_mismatch/);
  manifest.files[1].content_sha256 = hash('tampered'); manifest.files[1].content_size = 8;
  await replaceManifest(directory, manifest);
  await verifyBackup(directory);
  await writeFile(join(directory, 'extra'), 'unexpected');
  await assert.rejects(verifyBackup(directory), /unexpected_backup_entries/);
});

test('unsafe manifests, duplicate entries, symlinks and key-bearing metadata are refused', async (t) => {
  const { directory, manifest, key } = await fixture(t);
  for (const path of ['../escape', '/absolute', 'build/../../escape', 'build\\escape']) {
    const changed = structuredClone(manifest); changed.files[1].artifact_path = path;
    await assert.rejects(writeManifest(directory, changed), /unsafe_manifest_path/);
  }
  const duplicate = structuredClone(manifest); duplicate.files.push(duplicate.files[1]);
  await assert.rejects(writeManifest(directory, duplicate), /duplicate_manifest_path/);
  const secret = structuredClone(manifest); secret.files[1].artifact_path = key;
  await assert.rejects(writeManifest(directory, secret, key), /encryption_key_found/);
  await rm(join(directory, 'artifacts/0.gz')); await symlink('/etc/passwd', join(directory, 'artifacts/0.gz'));
  await assert.rejects(verifyBackup(directory), /unsafe_file/);
});
