import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { isSolanaAddress } from "@/components/address";
import { ShareImage } from "@/components/ShareImage";
import { SHARE_IMAGE_SIZE } from "@/components/share-image-tokens";
import { AuditResponse } from "@/types/api";

const asset = (path: string) => readFile(join(process.cwd(), "public", path));

/**
 * `GET /r/[address]/card`: the 1200 by 630 share image of the wallet's latest saved audit, read
 * from `GET /api/audit/latest` (which never starts an audit). 404 when no audit is saved.
 */
export async function GET(request: Request, { params }: { params: Promise<{ address: string }> }) {
  const wallet = decodeURIComponent((await params).address).trim();
  if (!isSolanaAddress(wallet)) return new Response("Not a Solana wallet address.", { status: 400 });
  const res = await fetch(new URL(`/api/audit/latest?address=${encodeURIComponent(wallet)}`, request.url), { cache: "no-store" });
  if (res.status === 404) return new Response("No saved report for this wallet yet.", { status: 404 });
  const parsed = AuditResponse.safeParse(res.ok ? await res.json() : null);
  if (!parsed.success) return new Response("The saved report could not be read.", { status: 502 });

  const [bricolage, sansMedium, sansBold, logo] = await Promise.all([
    asset("fonts/BricolageGrotesque-ExtraBold.ttf"),
    asset("fonts/GoogleSansFlex-Medium.ttf"),
    asset("fonts/GoogleSansFlex-Bold.ttf"),
    asset("logo/quibble-logo-dark.svg"),
  ]);
  return new ImageResponse(<ShareImage audit={parsed.data} logo={`data:image/svg+xml;base64,${logo.toString("base64")}`} />, {
    ...SHARE_IMAGE_SIZE,
    fonts: [
      { name: "Bricolage Grotesque", data: bricolage, weight: 800, style: "normal" },
      { name: "Google Sans Flex", data: sansMedium, weight: 500, style: "normal" },
      { name: "Google Sans Flex", data: sansBold, weight: 700, style: "normal" },
    ],
    headers: {
      "cache-control": "public, s-maxage=60, stale-while-revalidate=300",
      "content-disposition": `inline; filename="quibble-${wallet.slice(0, 4)}-${wallet.slice(-4)}.png"`,
    },
  });
}
