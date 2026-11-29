function isCredentialField(field: string): boolean {
  let decoded: string;
  try { decoded = decodeURIComponent(field); }
  catch { return true; } // Malformed field names must not expose their values.
  const key = decoded.replace(/[_-]/g, '');
  return /^(?:code|sessionstate|authorization|auth|bearer|signature|sig|previewurl|\w*(?:token|ticket|secret|password|apikey))$/i.test(key);
}

/** Reporter strings only; this does not sanitize Playwright trace archives. */
export function redact(value: string): string {
  let safe = value.replace(/https?:\/\/[^\s/"'<>]*preview\.localhost(?::\d+)?[^\s"'<>]*/gi, '[preview URL redacted]')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token redacted]')
    .replace(/("([^"\\]+)"\s*:\s*)"(?:\\.|[^"\\])*"/g,
      (match: string, prefix: string, field: string) => isCredentialField(field) ? `${prefix}"[redacted]"` : match)
    .replace(/([?&#]([^?&#=\s"'<>]+)=)[^&#\s"'<>]*/g,
      (match: string, prefix: string, field: string) => isCredentialField(field) ? `${prefix}[redacted]` : match);
  for (const key of ['E2E_PASSWORD', 'DEMO_PASSWORD', 'FORGEKIT_KEYCLOAK_ADMIN_PASSWORD', 'FORGEKIT_DEPLOY_ENCRYPTION_KEY']) {
    const secret = process.env[key];
    if (secret) safe = safe.replaceAll(secret, '[redacted]');
  }
  return safe;
}
