import { expect, it } from 'vitest';
import { deriveTencentKeys, signTencentV3 } from '../src/tencent-signer';
import { signAliyunV3 } from '../src/aliyun-signer';

it('腾讯云签名方法 v3 示例逐项匹配载荷、规范请求、派生密钥和签名', () => {
  const secretKey = '*'.repeat(32), secretId = 'AKID' + secretKey;
  const signed = signTencentV3({ secretId, secretKey }, {
    service: 'cvm', host: 'cvm.tencentcloudapi.com', action: 'DescribeInstances', version: '2017-03-12',
    region: 'ap-guangzhou', timestamp: 1551113065,
    payload: String.raw`{"Limit": 1, "Filters": [{"Values": ["\u672a\u547d\u540d"], "Name": "instance-name"}]}`,
  });
  expect(signed.payloadHash).toBe('35e9c5b0e3ae67532d3c9f17ead6c90222632e5b1ff7f6e89887f1398934f064');
  expect(signed.canonicalRequestHash).toBe('7019a55be8395899b900fb5564e4200d984910f34794a27cb3fb7d10ff6a1e84');
  const keys = deriveTencentKeys(secretKey, '2019-02-25', 'cvm');
  expect(keys.secretDate.toString('hex')).toBe('da98fb70dcf6b112dc21038d1eeeb3a95c74b4dcb12c1131f864f6066bd02be0');
  expect(keys.secretService.toString('hex')).toBe('8d70cbefb03939f929db64d32dc2ba89b1095620119fe3e050e2b18c5bd2752f');
  expect(keys.secretSigning.toString('hex')).toBe('b596b923aad85185e2d1f6659d2a062e0a86731226e021e61bfe06f7ed05f5af');
  expect(signed.authorization).toBe(`TC3-HMAC-SHA256 Credential=${secretId}/2019-02-25/cvm/tc3_request, `
    + 'SignedHeaders=content-type;host;x-tc-action, Signature=10b1a37a7301a02ca19a647ad722d5e43b4b3cff309d421d85b46093f6ab6c4f');
});

const credentials = { accessKeyId: 'YourAccessKeyId', accessKeySecret: 'YourAccessKeySecret' };
const input = {
  host: 'ecs.cn-shanghai.aliyuncs.com', action: 'RunInstances', version: '2014-05-26',
  date: new Date('2023-10-26T10:22:32Z'), nonce: '3156853299f313e23d1673dc12e1703d',
  query: { RegionId: 'cn-shanghai', ImageId: 'win2019_1809_x64_dtc_zh-cn_40G_alibase_20230811.vhd' },
};
it('阿里云 V3 签名示例匹配空载荷、规范请求和完整授权头', () => {
  const signed = signAliyunV3(credentials, input);
  expect(signed.headers['x-acs-content-sha256']).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  expect(signed.canonicalRequestHash).toBe('7ea06492da5221eba5297e897ce16e55f964061054b7695beedaac1145b1e259');
  expect(signed.authorization).toBe('ACS3-HMAC-SHA256 Credential=YourAccessKeyId,'
    + 'SignedHeaders=host;x-acs-action;x-acs-content-sha256;x-acs-date;x-acs-signature-nonce;x-acs-version,'
    + 'Signature=06563a9e1b43f5dfe96b81484da74bceab24a1d853912eee15083a6f0f3283c0');
});
it('阿里云 RPC 使用 RFC3986 编码参数名和值', () => {
  const signed = signAliyunV3(credentials, { ...input, query: { Remark: "中 !'()*", 'A+': '80/80' } });
  expect(signed.query).toBe('A%2B=80%2F80&Remark=%E4%B8%AD%20%21%27%28%29%2A');
});
