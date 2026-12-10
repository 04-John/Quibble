/**
 * The wallets screen 03 always lists, so a visitor without one sees where to get it. Detected wallets
 * are listed first; one of these that is not detected shows "Not installed" and links to its site.
 */
export const KNOWN_WALLETS = [
  { name: "Phantom", url: "https://phantom.com/" },
  { name: "Solflare", url: "https://solflare.com/" },
  { name: "Backpack", url: "https://backpack.app/" },
] as const;
