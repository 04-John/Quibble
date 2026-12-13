import { readIndexPage } from "@/app/costs/index-read";

/**
 * Whether a mint is known NOT to be tracked: absent from the index's tracked tokens. Only then does the
 * any-token loading state say its trades are being fetched; when the index cannot be read, nothing is
 * claimed (false), so the plain skeleton shows.
 */
export async function knownUntracked(mint: string): Promise<boolean> {
  const index = await readIndexPage();
  if (!index || index.tokens.length === 0) return false;
  return !index.tokens.some((t) => t.mint === mint);
}
