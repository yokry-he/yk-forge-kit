/** Credential masking shared by every provider. Secret values are never even partially revealed. */
export function maskCredentialValue(value: string, secret: boolean): string {
  if (secret) return '********';
  if (value.length <= 6) return `${value.slice(0, 1)}****`;
  if (value.length <= 12) return `${value.slice(0, 3)}****${value.slice(-3)}`;
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}