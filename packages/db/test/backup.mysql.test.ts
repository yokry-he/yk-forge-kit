import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createConnection, type RowDataPacket } from 'mysql2/promise';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import { describe, expect, it } from 'vitest';
import { createDatabaseClient } from '../src/index';
import { requireDisposableTestDatabase } from '../src/integration-guard';

const script = resolve(import.meta.dirname, '../../..', 'scripts/backup.mjs');
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

describe.skipIf(process.env.FORGEKIT_DB_INTEGRATION !== '1')('B27 MySQL backup/restore', () => {
  it('roundtrips into an isolated database/directory, refuses overwrite, detects corrupt migrations and excludes the master key', async () => {
    const baseUrl = requireDisposableTestDatabase(process.env);
    const nonce = randomUUID().replaceAll('-', '');
    const sourceName = `forgekit_b27_source_${nonce}`;
    const targetName = `forgekit_b27_target_${nonce}`;
    const sourceUrl = new URL(baseUrl); sourceUrl.pathname = `/${sourceName}`;
    const targetUrl = new URL(baseUrl); targetUrl.pathname = `/${targetName}`;
    const admin = await createConnection(baseUrl);
    const work = await mkdtemp(join(tmpdir(), 'b27-mysql-'));
    const artifacts = join(work, 'artifacts'), restored = join(work, 'restored');
    const backups = join(work, 'backups');
    const key = randomBytes(32).toString('hex');
    const env = { ...process.env, DATABASE_URL: sourceUrl.toString(), FORGEKIT_DEPLOY_ENCRYPTION_KEY: key,
      FORGEKIT_ARTIFACT_DIR: artifacts, FORGEKIT_BACKUP_DIR: backups, FORGEKIT_BACKUP_KEEP_LAST: '2' };
    const run = (args: string[]) => new Promise<{ code: number | null; output: string }>((done, reject) => {
      const child = spawn(process.execPath, [script, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
      child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
      child.once('error', reject);
      child.once('close', (code) => done({ code, output }));
    });
    let source: ReturnType<typeof createDatabaseClient> | undefined;
    try {
      await admin.query(`CREATE DATABASE \`${sourceName}\``);
      source = createDatabaseClient(sourceUrl.toString());
      await migrate(source.db, { migrationsFolder: resolve(import.meta.dirname, '../drizzle') });
      const connection = await createConnection(sourceUrl.toString());
      try {
        await connection.query('INSERT INTO projects (id, slug, name, template, features) VALUES (?, ?, ?, ?, ?)',
          [randomUUID(), `b27-${nonce}`, '备份往返验证', 'vue-web', '[]']);
        await connection.query('CREATE TABLE b27_probe (id INT PRIMARY KEY, value VARBINARY(100)) ENGINE=InnoDB');
        await connection.query('CREATE TABLE b27_audit (id INT PRIMARY KEY) ENGINE=InnoDB');
        await connection.query('CREATE TRIGGER b27_insert AFTER INSERT ON b27_probe FOR EACH ROW INSERT INTO b27_audit VALUES (NEW.id)');
        await connection.query('CREATE PROCEDURE b27_count() SELECT COUNT(*) FROM b27_probe');
        await connection.query('INSERT INTO b27_probe VALUES (1, ?)', [Buffer.from([0, 1, 2, 255])]);
      } finally { await connection.end(); }
      const build = randomUUID(), snapshot = `${build}/${randomUUID()}`, staging = `${build}/.staging-${randomUUID()}`;
      await mkdir(join(artifacts, snapshot, 'empty'), { recursive: true });
      const content = Buffer.from('<html>备份 drill</html>\0\xff');
      await writeFile(join(artifacts, snapshot, 'index.html'), content);
      const stagingLikeContent = '{"committed":true}';
      await mkdir(join(artifacts, snapshot, '.staging-assets'));
      await writeFile(join(artifacts, snapshot, '.staging-assets/data.json'), stagingLikeContent);
      await mkdir(join(artifacts, staging));
      await writeFile(join(artifacts, staging, 'private'), key);
      let result = await run(['create']);
      expect(result.code, result.output).toBe(0);
      const [name] = (await readdir(backups)).filter((entry) => entry.startsWith('backup-'));
      expect(name).toBeDefined();
      const backup = join(backups, name!);
      result = await run(['verify', '--backup', backup]);
      expect(result.code, result.output).toBe(0);
      const manifestBytes = await readFile(join(backup, 'manifest.json'));
      const manifest = JSON.parse(manifestBytes.toString()) as {
        key_fingerprint: string; database: { row_counts: Record<string, string> };
        migrations: Array<{ hash: string }>;
        directories: string[];
        files: Array<{ path: string; kind: string; artifact_path?: string; sha256: string; size: number; content_sha256: string; content_size: number }>;
      };
      expect(manifest.key_fingerprint).toBe(hash(Buffer.from(key, 'hex')).slice(0, 24));
      expect(manifestBytes.includes(Buffer.from(key))).toBe(false);
      expect(manifest.files.filter((entry) => entry.kind === 'artifact').map((entry) => entry.artifact_path))
        .toEqual([`${snapshot}/.staging-assets/data.json`, `${snapshot}/index.html`]);
      expect(manifest.directories).not.toContain(staging);
      for (const entry of manifest.files) {
        const raw = gunzipSync(await readFile(join(backup, entry.path)));
        expect(raw.includes(Buffer.from(key))).toBe(false);
      }
      const restoreArgs = ['restore', '--backup', backup, '--database', targetName, '--artifacts-dir', restored];
      result = await run(restoreArgs);
      expect(result.code, result.output).toBe(0);
      expect(result.output).toContain('migrations=matched');
      expect(hash(await readFile(join(restored, snapshot, 'index.html')))).toBe(hash(content));
      expect(await readFile(join(restored, snapshot, '.staging-assets/data.json'), 'utf8')).toBe(stagingLikeContent);
      expect(await readdir(join(restored, snapshot, 'empty'))).toEqual([]);
      expect(await readdir(join(restored, build))).toHaveLength(1);
      const target = await createConnection(targetUrl.toString());
      try {
        for (const [table, count] of Object.entries(manifest.database.row_counts)) {
          const [rows] = await target.query<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM \`${table}\``);
          expect(String(rows[0]?.n)).toBe(count);
        }
        const [rows] = await target.query<RowDataPacket[]>('SELECT HEX(value) AS value FROM b27_probe');
        expect(rows[0]?.value).toBe('000102FF');
        const [routines] = await target.query<RowDataPacket[]>('SHOW PROCEDURE STATUS WHERE Db = ?', [targetName]);
        expect(routines.some((row) => row.Name === 'b27_count')).toBe(true);
        await target.query('INSERT INTO b27_probe VALUES (2, NULL)');
        const [audit] = await target.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM b27_audit');
        expect(Number(audit[0]?.n)).toBe(2);
      } finally { await target.end(); }
      result = await run(restoreArgs);
      expect(result.code).toBe(1); expect(result.output).toContain('target_not_empty');
      result = await run([...restoreArgs, '--yes-overwrite']);
      expect(result.code, result.output).toBe(0);
      // Database-only refusal (artifacts directory absent) and artifacts-only refusal
      // (database absent) must both happen before CREATE/DROP/DELETE operations.
      result = await run(['restore', '--backup', backup, '--database', targetName, '--artifacts-dir', join(work, 'new-dir')]);
      expect(result.output).toContain('target_not_empty');
      await admin.query(`DROP DATABASE \`${targetName}\``);
      result = await run(restoreArgs);
      expect(result.output).toContain('target_not_empty');
      const [absent] = await admin.query<RowDataPacket[]>('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [targetName]);
      expect(absent).toHaveLength(0);
      await writeFile(join(artifacts, 'leaked-key'), key);
      result = await run(['create']);
      expect(result.code).toBe(1); expect(result.output).toContain('encryption_key_found');
      expect(result.output).not.toContain(key);
      await rm(join(artifacts, 'leaked-key'));
      expect((await readdir(backups)).filter((entry) => entry.startsWith('.incomplete-'))).toEqual([]);
      // Valid checksums alone are insufficient: a dump with altered applied migration
      // hashes must fail the post-import check, keeping the existing artifacts intact.
      const dump = manifest.files.find((entry) => entry.kind === 'database')!;
      const sql = gunzipSync(await readFile(join(backup, dump.path))).toString();
      const firstMigration = manifest.migrations[0]!.hash;
      expect(sql).toContain(firstMigration);
      const changed = Buffer.from(sql.replaceAll(firstMigration, 'e'.repeat(64)));
      const compressed = gzipSync(changed);
      Object.assign(dump, { sha256: hash(compressed), size: compressed.length, content_sha256: hash(changed), content_size: changed.length });
      await writeFile(join(backup, dump.path), compressed);
      const updatedManifest = JSON.stringify(manifest);
      await writeFile(join(backup, 'manifest.json'), updatedManifest);
      await writeFile(join(backup, 'manifest.sha256'), hash(updatedManifest) + '\n');
      result = await run([...restoreArgs, '--force']);
      expect(result.code).toBe(1); expect(result.output).toContain('migration_state_mismatch');
      expect(hash(await readFile(join(restored, snapshot, 'index.html')))).toBe(hash(content));
    } finally {
      if (source) await source.close();
      try {
        await admin.query(`DROP DATABASE IF EXISTS \`${targetName}\``);
        await admin.query(`DROP DATABASE IF EXISTS \`${sourceName}\``);
      } finally { await admin.end(); await rm(work, { recursive: true, force: true }); }
    }
  }, 120_000);
});
