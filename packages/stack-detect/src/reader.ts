import { constants, lstat, open, readdir, realpath } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

/**
 * 抽象文件读取器：检测器只依赖它，磁盘实现仅用于真实目录。CLI/API/Worker 共用一个探测入口。
 * 相对路径统一用 '/' 分隔、不带前导斜杠；读取仅在明确存在的普通文件上发生。
 */
export interface SourceEntry {
  path: string;
  type: 'file' | 'dir';
}

export interface SourceReader {
  /** 递归列出根目录下所有文件与目录（path 为相对根的正斜杠路径，不含 '.'）。 */
  list(): Promise<SourceEntry[]>;
  /** 以 UTF-8 读取普通文件内容；不存在或为目录时抛错。 */
  read(path: string): Promise<string>;
}

const skipNames = new Set(['node_modules', '.git', '.pnpm-store', '.forgekit', 'target', 'vendor', '.venv', 'venv', '__pycache__']);

/** 从磁盘目录构造读取器；跳过依赖/构建产物目录，拒绝软链接与越界路径。 */
export async function diskReader(root: string): Promise<SourceReader> {
  const directory = resolve(root);
  if (!(await lstat(directory)).isDirectory()) throw new Error('unsafe_source_root');
  const base = await realpath(directory);
  return {
    async list() {
      const entries: SourceEntry[] = [];
      const walk = async (dir: string) => {
        for (const name of await readdir(dir)) {
          if (name === '.' || name === '..' || skipNames.has(name)) continue;
          const full = join(dir, name);
          const info = await lstat(full);
          const rel = relative(base, full).split(sep).join('/');
          if (name.includes('\\') || info.isSymbolicLink() || (info.isFile() && info.nlink !== 1)) throw new Error('unsafe_source_path');
          if (info.isDirectory()) {
            entries.push({ path: rel, type: 'dir' });
            await walk(full);
          } else if (info.isFile()) {
            entries.push({ path: rel, type: 'file' });
          }
        }
      };
      await walk(base);
      entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
      return entries;
    },
    async read(path: string) {
      const parts = path.split('/');
      if (parts.some(p => !p || p === '..' || p === '.' || p.includes('\\') || p.includes(':') || skipNames.has(p))) {
        throw new Error('unsafe_source_path');
      }
      // 只接受已封存的只读快照。逐级排除链接，再通过同一文件描述符检查和读取。
      let parent = base;
      for (const name of parts.slice(0, -1)) {
        parent = join(parent, name);
        if (!(await lstat(parent)).isDirectory()) throw new Error('unsafe_source_path');
      }
      const file = await open(join(base, ...parts), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await file.stat();
        if (!info.isFile() || info.nlink !== 1) throw new Error('source_entry_not_file');
        if (info.size > 1024 * 1024) throw new Error('source_manifest_too_large');
        return await file.readFile('utf8');
      } finally { await file.close(); }
    },
  };
}

/** 测试用内存读取器；构造后检测器即可在不落盘的情况下运行。 */
export function memoryReader(files: Record<string, string>): SourceReader {
  const map = new Map(Object.entries(files));
  return {
    async list() {
      const dirs = new Set<string>();
      const entries: SourceEntry[] = [];
      for (const path of map.keys()) {
        const parts = path.split('/');
        for (let i = 1; i < parts.length; i++) {
          const dir = parts.slice(0, i).join('/');
          if (!dirs.has(dir)) { dirs.add(dir); entries.push({ path: dir, type: 'dir' }); }
        }
      }
      for (const path of map.keys()) entries.push({ path, type: 'file' });
      entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
      return entries;
    },
    async read(path: string) {
      const value = map.get(path);
      if (value === undefined) throw new Error('source_entry_not_file');
      return value;
    },
  };
}
