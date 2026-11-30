import { TemplateManifestSchema, TemplateValuesSchema, type TemplateDescriptor, type TemplateField,
  type TemplateOccurrence, type TemplateScalar, type TemplateValues, type TemplateVariableGroup } from '@forgekit/contracts';

export const SCANNER_VERSION = 'b29-json-v1';
export type TemplateFileMap = Record<string, string | Uint8Array>;
export interface TemplateProcessingPolicy { include?: string[]; exclude?: string[]; jsonFiles?: string[] }
export class TemplateVariableError extends Error {
  constructor(readonly code: string, readonly location?: TemplateOccurrence, readonly paths: string[] = []) {
    super(`模板变量错误（${code}）${location ? `：${location.file}:${location.line}:${location.column}` : ''}${paths.length ? `：${paths.join('、')}` : ''}。`);
    this.name = 'TemplateVariableError';
  }
}
function fail(code: string, location?: TemplateOccurrence, paths?: string[]): never { throw new TemplateVariableError(code, location, paths); }
const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
function validPath(path: string, location?: TemplateOccurrence): void {
  if (path.length > 200 || !/^[a-z][A-Za-z0-9_]*(\.[a-z][A-Za-z0-9_]*)+$/.test(path) || path.split('.').some(x => forbidden.has(x))) fail('invalid_path', location);
  if (path.split('.').some(x => /^(secret|secrets|password|credentials|privateKey|accessToken|apiKey)$/i.test(x))) fail('secret_reference', location);
}
export function safeTemplatePath(path: string): string {
  if (!path || path.length > 1024 || path.startsWith('/') || /[\\\x00-\x1f\x7f:]/.test(path) || path.split('/').some(x => !x || x === '.' || x === '..')) fail('unsafe_file_path');
  if (path.includes('$M{')) fail('token_in_filename', { file: path, line: 1, column: 1 });
  return path;
}
/** Small explicit glob dialect: star, double star and question mark; root files are included. */
function glob(pattern: string, path: string): boolean {
  if (pattern.length > 1024 || /[\[\]{}]/.test(pattern)) fail('invalid_processing_policy');
  let expression = '^';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i]!;
    if (char === '*' && pattern[i + 1] === '*') {
      i++;
      if (pattern[i + 1] === '/') { i++; expression += '(?:.*/)?'; } else expression += '.*';
    } else if (char === '*') expression += '[^/]*';
    else if (char === '?') expression += '[^/]';
    else expression += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(expression + '$').test(path);
}
function excluded(path: string): boolean {
  const parts = path.split('/'), name = parts.at(-1)!;
  return parts.some(x => ['.git', 'node_modules', 'dist', '.output', '.nuxt', 'target', 'coverage', 'build', '.cache', '.vite', '.next', '.turbo', '.parcel-cache'].includes(x)) ||
    name === 'forgekit.template.json' || /^\.env(?:\.|$)/.test(name) ||
    /^(?:pnpm-lock\.yaml|package-lock\.json|yarn\.lock|npm-shrinkwrap\.json|bun\.lockb?|Cargo\.lock|composer\.lock|Gemfile\.lock|Pipfile\.lock|poetry\.lock|uv\.lock|go\.sum|deno\.lock)$/.test(name) ||
    path.endsWith('.forgekit/assets.lock.json') || /\.(?:pem|key|p8|ppk|p12|pfx|jks|keystore)$/i.test(name) ||
    /^(?:credentials(?:\..*)?|secrets(?:\..*)?|service-account[^/]*\.json|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|\.npmrc|\.netrc)$/i.test(name);
}
function decode(path: string, content: string | Uint8Array): string | null {
  const signatures = [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x47, 0x49, 0x46, 0x38], [0x50, 0x4b, 3, 4], [0x7f, 0x45, 0x4c, 0x46], [0x25, 0x50, 0x44, 0x46], [0x1f, 0x8b], [0x4d, 0x5a]];
  if (signatures.some(signature => signature.every((value, index) => (typeof content === 'string' ? content.charCodeAt(index) : content[index]) === value))) return null;
  if (/\.(?:png|jpe?g|gif|webp|ico|avif|pdf|zip|gz|woff2?|ttf|eot|mp[34]|wasm|exe|dll|so|bin)$/i.test(path)) return null;
  if (typeof content === 'string') {
    if (content.includes('\0')) return null;
    // Reject lone UTF-16 surrogates rather than silently encoding replacement characters.
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(content)) return null;
    return content;
  }
  if (content.includes(0)) return null;

  try { return new TextDecoder('utf-8', { fatal: true }).decode(content); } catch { return null; }
}
interface Token { start: number; end: number; path: string; escaped: boolean; quoted: boolean; location: TemplateOccurrence }
function lex(file: string, source: string): Token[] {
  const tokens: Token[] = [];
  let quoted = false, slash = false, line = 1, column = 1;
  for (let i = 0; i < source.length;) {
    if (source.startsWith('$M{', i)) {
      const location = { file, line, column }, escaped = source[i + 3] === '{';
      const close = source.indexOf(escaped ? '}}' : '}', i + (escaped ? 4 : 3));
      if (close < 0) fail('unclosed_token', location);
      const path = source.slice(i + (escaped ? 4 : 3), close);
      validPath(path, location);
      const end = close + (escaped ? 2 : 1);
      tokens.push({ start: i, end, path, escaped, quoted, location });
      column += end - i; i = end;
    } else {
      const char = source[i++]!;
      if (char === '"' && !slash) quoted = !quoted;
      slash = char === '\\' && !slash;
      if (char === '\n') { line++; column = 1; } else column++;
    }
  }
  return tokens;
}
function replace(source: string, tokens: Token[], value: (token: Token) => string): string {
  let result = '', previous = 0;
  for (const token of tokens) {
    const part = source.slice(previous, token.start) + value(token);
    if (result.length + part.length > 32 * 1024 * 1024) fail('output_size_limit', token.location);
    result += part; previous = token.end;
  }
  return result + source.slice(previous);
}
export interface TemplateScan {
  groups: TemplateVariableGroup[]; skippedFiles: number;
  /** Renderer internals are never persisted in the descriptor cache. */
  documents: Map<string, { source: string; tokens: Token[]; json: boolean }>;
}
export function scanTemplateVariables(files: TemplateFileMap, policy: TemplateProcessingPolicy = {}): TemplateScan {
  const paths = Object.keys(files).sort(order);
  if (paths.length > 10000) fail('file_limit');
  const fields = new Map<string, TemplateField>(), documents: TemplateScan['documents'] = new Map();
  let size = 0, skippedFiles = 0, occurrenceCount = 0;
  for (const file of paths) {
    safeTemplatePath(file);
    const content = files[file]!;
    size += typeof content === 'string' ? new TextEncoder().encode(content).length : content.byteLength;
    if (size > 32 * 1024 * 1024) fail('file_size_limit');
    if (excluded(file) || (policy.exclude ?? []).some(p => glob(p, file)) || !(policy.include ?? ['**/*']).some(p => glob(p, file))) { skippedFiles++; continue; }
    const source = decode(file, content);
    if (source === null) { skippedFiles++; continue; }
    const tokens = lex(file, source);
    if (!tokens.length) continue;
    const json = (policy.jsonFiles ?? ['**/template-config.json']).some(p => glob(p, file)) && file.endsWith('.json');
    for (const token of tokens.filter(t => !t.escaped)) {
      if (!json) fail('unsupported_context', token.location);
      if (token.quoted) fail('json_value_required', token.location);
      const field = fields.get(token.path) ?? { path: token.path, label: token.path, type: 'string', required: true, occurrences: [] };
      field.occurrences.push(token.location); fields.set(token.path, field);
      if (++occurrenceCount > 10000 || fields.size > 256) fail('variable_limit', token.location);
    }
    if (json) {
      try { JSON.parse(replace(source, tokens, t => t.escaped ? (t.quoted ? `$M{${t.path}}` : JSON.stringify(`$M{${t.path}}`)) : 'null')); }
      catch { fail('invalid_json_context', tokens[0]!.location); }
    }
    documents.set(file, { source, tokens, json });
  }
  const sorted = [...fields.keys()].sort(order);
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i + 1]?.startsWith(sorted[i]! + '.')) fail('conflicting_paths', undefined, [sorted[i]!, sorted[i + 1]!]);
  }
  if (own(files, 'forgekit.template.json')) {
    const manifestText = decode('forgekit.template.json', files['forgekit.template.json']!);
    let value: unknown;
    try { value = JSON.parse(manifestText ?? ''); } catch { fail('invalid_enrichment'); }
    if (value && typeof value === 'object' && 'variables' in value && value.variables && typeof value.variables === 'object') {
      for (const path of Object.keys(value.variables)) validPath(path);
    }
    const result = TemplateManifestSchema.safeParse(value);
    if (!result.success) fail('invalid_enrichment');
    for (const [path, enrichment] of Object.entries(result.data.variables)) {
      validPath(path);
      const field = fields.get(path);
      if (!field) fail('undetected_enrichment', undefined, [path]);
      Object.assign(field, enrichment);
    }
  }
  for (const field of fields.values()) {
    const v = field.validation;
    if ((field.type === 'enum' && (!field.options || new Set(field.options).size !== field.options.length)) ||
      (field.type !== 'enum' && field.options !== undefined) ||
      (v && (((v.minLength !== undefined || v.maxLength !== undefined || v.format !== undefined) && !['string', 'enum'].includes(field.type)) ||
        ((v.min !== undefined || v.max !== undefined || v.integer !== undefined) && field.type !== 'number') ||
        (v.minLength !== undefined && v.maxLength !== undefined && v.minLength > v.maxLength) ||
        (v.min !== undefined && v.max !== undefined && v.min > v.max)))) fail('invalid_enrichment', undefined, [field.path]);
    if (!field.required && !own(field, 'default')) fail('optional_default_required', undefined, [field.path]);
    if (own(field, 'default') && !validValue(field, field.default!)) fail('invalid_default', undefined, [field.path]);
  }
  const groups = new Map<string, TemplateField[]>();
  for (const path of sorted) { const group = path.split('.')[0]!; const list = groups.get(group) ?? []; list.push(fields.get(path)!); groups.set(group, list); }
  return { groups: [...groups].map(([name, fields]) => ({ name, fields })), skippedFiles, documents };
}
function validValue(field: TemplateField, value: TemplateScalar): boolean {
  if (typeof value !== (field.type === 'enum' ? 'string' : field.type)) return false;
  if (typeof value === 'string' && (value.length > 16384 || (field.required && !value.trim()))) return false;
  if (typeof value === 'number' && !Number.isFinite(value)) return false;
  if (field.type === 'enum' && !field.options!.includes(value as string)) return false;
  const v = field.validation;
  if (typeof value === 'number' && v && ((v.integer && !Number.isInteger(value)) || (v.min !== undefined && value < v.min) || (v.max !== undefined && value > v.max))) return false;
  if (typeof value === 'string' && v) {
    if ((v.minLength !== undefined && value.length < v.minLength) || (v.maxLength !== undefined && value.length > v.maxLength)) return false;
    if (v.format === 'desktop-identifier' && !/^[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z][A-Za-z0-9-]*)+$/.test(value)) return false;
    if (v.format === 'weapp-appid' && value !== '' && !/^wx[a-fA-F0-9]{16}$/.test(value)) return false;
    if (v.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
    if (v.format === 'http-url') {
      try { const url = new URL(value); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false; } catch { return false; }
    }
  }
  return true;
}
export function validateTemplateValues(groups: TemplateVariableGroup[], input: unknown): TemplateValues {
  const parsed = TemplateValuesSchema.safeParse(input);
  if (!parsed.success) fail('invalid_values');
  const fields = groups.flatMap(g => g.fields), known = new Set(fields.map(f => f.path));
  const unknown = Object.keys(input as object).filter(key => !known.has(key)).sort(order);
  if (unknown.length) fail('unknown_keys', undefined, unknown);
  const values: TemplateValues = Object.create(null) as TemplateValues;
  const missing: string[] = [];
  for (const field of fields) {
    const value = own(parsed.data, field.path) ? parsed.data[field.path] : field.default;
    if (value === undefined) { missing.push(field.path); continue; }
    if (!validValue(field, value)) fail('invalid_value', undefined, [field.path]);
    values[field.path] = value;
  }
  if (missing.length) fail('missing_keys', undefined, missing);
  return values;
}
export function substituteTemplateVariables<T extends TemplateFileMap>(files: T, scan: TemplateScan, input: unknown): T {
  const values = validateTemplateValues(scan.groups, input);
  const output = { ...files };
  let outputBytes = 0;
  for (const [file, { source, tokens, json }] of scan.documents) {
    const result = replace(source, tokens, t => t.escaped ? (json && !t.quoted ? JSON.stringify(`$M{${t.path}}`) : `$M{${t.path}}`) : JSON.stringify(values[t.path]));
    outputBytes += new TextEncoder().encode(result).length;
    if (outputBytes > 32 * 1024 * 1024) fail('output_size_limit');
    if (json) { try { JSON.parse(result); } catch { fail('invalid_rendered_json', tokens[0]?.location); } }
    output[file as keyof T] = result as T[keyof T];
  }
  // Enrichment is build-time metadata, not application configuration.
  delete output['forgekit.template.json'];
  return output;
}
export async function sha256(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(bytes));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** Length-delimited UTF-8 paths and raw unresolved contents; traversal order cannot change identity. */
export async function fileMapDigest(files: TemplateFileMap): Promise<string> {
  const encoder = new TextEncoder(), chunks: Uint8Array[] = [];
  for (const path of Object.keys(files).sort(order)) {
    safeTemplatePath(path);
    for (const bytes of [encoder.encode(path), typeof files[path] === 'string' ? encoder.encode(files[path]) : files[path] as Uint8Array]) {
      chunks.push(encoder.encode(`${bytes.byteLength}:`), bytes);
    }
  }
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return sha256(bytes);
}
/** Sort object keys recursively for MySQL JSON round trips; array order remains part of the schema. */
export async function schemaDigest(groups: TemplateVariableGroup[]): Promise<string> {
  return sha256(JSON.stringify(groups, (_key, value: unknown) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => order(a, b)))
      : value));
}
export async function describeTemplateScan(scan: TemplateScan, identity: Omit<TemplateDescriptor, 'groups' | 'schemaDigest' | 'scannerVersion' | 'skippedFiles'>): Promise<TemplateDescriptor> {
  return { ...identity, groups: scan.groups, schemaDigest: await schemaDigest(scan.groups), scannerVersion: SCANNER_VERSION, skippedFiles: scan.skippedFiles };
}
