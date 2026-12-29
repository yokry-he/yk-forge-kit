import { link, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { detectStack, diskReader } from '../src/index.js';

it('只读取快照中的普通清单，拒绝链接、越界路径与超大清单', async () => {
  const root = await mkdtemp(join(tmpdir(), 'forgekit-stack-'));
  try {
    const reader = await diskReader(root);
    await mkdir(join(root, 'api'));
    await writeFile(join(root, 'api/go.mod'), 'module api');
    await mkdir(join(root, 'web'));
    await writeFile(join(root, 'web/package.json'), '{"dependencies":{"vite":"6"}}');
    expect((await detectStack(reader)).mode).toBe('compose');
    await expect(reader.read('../package.json')).rejects.toThrow('unsafe_source_path');
    await writeFile(join(root, 'requirements.txt'), Buffer.alloc(1024 * 1024 + 1));
    await expect(reader.read('requirements.txt')).rejects.toThrow('source_manifest_too_large');
    await symlink(join(root, 'api'), join(root, 'linked'));
    await expect(reader.list()).rejects.toThrow('unsafe_source_path');
    await expect(reader.read('linked/go.mod')).rejects.toThrow('unsafe_source_path');
    await link(join(root, 'api/go.mod'), join(root, 'go.mod'));
    await expect(reader.read('go.mod')).rejects.toThrow('source_entry_not_file');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
