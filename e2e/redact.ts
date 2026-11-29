/** Reporter strings only; never print original browser errors or credential-bearing URLs. */
export function redact(value: string): string {
  let safe = value.replace(/https?:\/\/[^\s/"'<>]*preview\.localhost(?::\d+)?[^\s"'<>]*/gi, '[preview URL redacted]')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token redacted]')
    .replace(/([?&](?:code|token|access_token|id_token|session_state)=)[^&\s"']+/gi, '$1[redacted]');
  for (const key of ['E2E_PASSWORD', 'DEMO_PASSWORD', 'FORGEKIT_KEYCLOAK_ADMIN_PASSWORD']) {
    const secret = process.env[key];
    if (secret) safe = safe.replaceAll(secret, '[redacted]');
  }
  return safe;
}
