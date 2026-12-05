// Scrub secrets from log text. The collector runs in a public repo's GitHub
// Actions logs, and database errors print the host name, which GitHub's own
// masking (exact secret values only) does not catch.

/** Every secret fragment worth hiding, taken from the environment: whole values plus the parts of DATABASE_URL. */
export function secretFragments(env: Record<string, string | undefined>): string[] {
  const out = new Set<string>();
  for (const k of ["DATABASE_URL", "COINGECKO_API_KEY", "COLLECT_SECRET", "SOLANA_RPC_URL"]) {
    const v = env[k];
    if (v) out.add(v);
  }
  for (const k of ["DATABASE_URL", "SOLANA_RPC_URL"]) {
    const v = env[k];
    if (!v) continue;
    try {
      const u = new URL(v);
      if (u.hostname) {
        out.add(u.hostname);
        out.add(u.hostname.replace("-pooler.", ".")); // Neon's direct host
        const first = u.hostname.split(".")[0];
        if (first.length >= 8) out.add(first.replace(/-pooler$/, "")); // endpoint id
      }
      if (u.username) out.add(decodeURIComponent(u.username));
      if (u.password) out.add(decodeURIComponent(u.password));
      for (const [, val] of u.searchParams) if (val.length >= 16) out.add(val); // keys passed as query parameters
    } catch {
      // not a URL; the whole value is already covered
    }
  }
  // Longest first, so a whole URL is replaced before its parts; skip fragments too short to be secret.
  return [...out].filter((s) => s.length >= 6).sort((a, b) => b.length - a.length);
}

export function makeRedactor(env: Record<string, string | undefined>): (text: string) => string {
  const fragments = secretFragments(env);
  return (text) => {
    let s = text;
    for (const f of fragments) s = s.split(f).join("[redacted]");
    // Any connection string that slipped through.
    return s.replace(/postgres(?:ql)?:\/\/[^\s'"]+/g, "postgresql://[redacted]");
  };
}
