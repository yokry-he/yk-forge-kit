/** Reporter strings only; never print original browser errors or credential-bearing URLs. */
export function redact(value: string): string {
  let safe = value.replace(/https?:\/\/[^\s/"'<>]*preview\.localhost(?::\d+)?[^\s"'<>]*/gi, '[preview URL redacted]')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token redacted]')
    .replace(/("(?:password|api[_-]?key|[\w-]*token|secret|authorization|previewUrl)"\s*:\s*)"(?:\\.|[^"\\])*"/gi, '$1"[redacted]"')
    .replace(/([?&](?:code|token|access_token|id_token|session_state)=)[^&\s"']+/gi, '$1[redacted]');
  for (const key of ['E2E_PASSWORD', 'DEMO_PASSWORD', 'FORGEKIT_KEYCLOAK_ADMIN_PASSWORD', 'FORGEKIT_DEPLOY_ENCRYPTION_KEY']) {
    const secret = process.env[key];
    if (secret) safe = safe.replaceAll(secret, '[redacted]');
  }
  return safe;
}
