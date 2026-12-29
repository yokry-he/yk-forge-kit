import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { cloudAccountAAD, decryptCloudAccount, encryptCloudAccount } from '../src/deploy-secrets';

describe('V1-1 cloud account credential storage', () => {
  it('uses random IVs and binds ciphertext to the project and account', () => {
    const key = randomBytes(32), text = JSON.stringify({ accessKeyId: 'AKID', secretAccessKey: 'secret' });
    const a = encryptCloudAccount(text, key, 'project', 'account'), b = encryptCloudAccount(text, key, 'project', 'account');
    expect(a).not.toBe(b); expect(a).not.toContain('secret'); expect(a).not.toContain('AKID');
    expect(decryptCloudAccount(a, key, 'project', 'account').toString()).toBe(text);
    for (const [wrongKey, project, account] of [[randomBytes(32), 'project', 'account'], [key, 'other', 'account'], [key, 'project', 'other']] as const) {
      expect(() => decryptCloudAccount(a, wrongKey, project, account)).toThrow('deploy_key_decryption_failed');
    }
  });

  it('uses a purpose-separated AAD distinct from other namespaces', () => {
    expect(cloudAccountAAD('project', 'account')).toBe('cloud-account:["project","account"]');
    expect(cloudAccountAAD('project', 'account')).not.toBe('b12:project:account');
  });
});