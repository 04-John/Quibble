import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { PretradeMissing } from "@/components/PretradeMissing";
import { PretradeResult } from "@/components/PretradeResult";
import { isOn } from "@/config/features";
import { ApiError, PretradeResponse } from "@/types/api";
import busySol from "../../../../../tests/fixtures/api/pretrade-busy-sol.json";
import busySol10kSell from "../../../../../tests/fixtures/api/pretrade-busy-sol-10k-sell.json";
import busySol4kBuy from "../../../../../tests/fixtures/api/pretrade-busy-sol-4k-buy.json";
import thinPeaq from "../../../../../tests/fixtures/api/pretrade-thin-peaq.json";
import thinPeaq20kBuy from "../../../../../tests/fixtures/api/pretrade-thin-peaq-20k-buy.json";
import untracked from "../../../../../tests/fixtures/api/pretrade-untracked.json";
import untrackedFee from "../../../../../tests/fixtures/api/pretrade-untracked-fee.json";
import untrackedNofee from "../../../../../tests/fixtures/api/pretrade-untracked-nofee.json";
import liveStacymas from "../../../../../tests/fixtures/api/pretrade-live-stacymas-1000-buy.json";
import liveClaudia from "../../../../../tests/fixtures/api/pretrade-live-claudia-1000-buy.json";
import liveMelania from "../../../../../tests/fixtures/api/pretrade-live-melania-1000-buy.json";
import liveRay from "../../../../../tests/fixtures/api/pretrade-live-ray-1000-buy.json";
import liveOpenai from "../../../../../tests/fixtures/api/pretrade-live-openai-1000-buy.json";
import liveMu from "../../../../../tests/fixtures/api/pretrade-live-mu-1000-buy.json";
import liveTrump from "../../../../../tests/fixtures/api/pretrade-live-trump-1000-buy.json";
import liveAntfun from "../../../../../tests/fixtures/api/pretrade-live-antfun-1000-buy.json";
import liveWeth from "../../../../../tests/fixtures/api/pretrade-live-weth-1000-buy.json";
import liveNopools from "../../../../../tests/fixtures/api/pretrade-live-nopools-1000-buy.json";
import liveSol from "../../../../../tests/fixtures/api/pretrade-live-sol-1000-buy.json";
import liveMew from "../../../../../tests/fixtures/api/pretrade-live-mew-1000-buy.json";
import liveWethLarge1000 from "../../../../../tests/fixtures/api/pretrade-live-weth-large-1000-buy.json";
import liveWethLarge10000 from "../../../../../tests/fixtures/api/pretrade-live-weth-large-10000-buy.json";
import liveBonkTop100 from "../../../../../tests/fixtures/api/pretrade-live-bonk-top-100-buy.json";
import liveBonkTop1000 from "../../../../../tests/fixtures/api/pretrade-live-bonk-top-1000-buy.json";
import liveBonkTop10000 from "../../../../../tests/fixtures/api/pretrade-live-bonk-top-10000-buy.json";
import liveSolTop1000 from "../../../../../tests/fixtures/api/pretrade-live-sol-top-1000-buy.json";
import liveMewTop1000 from "../../../../../tests/fixtures/api/pretrade-live-mew-top-1000-buy.json";
import mintOpenai from "../../../../../tests/fixtures/onchain/mint-parsed-openai.json";
import infoOpenai from "../../../../../tests/fixtures/coingecko/token-info-openai.json";
import mintBonk from "../../../../../tests/fixtures/onchain/mint-parsed-bonk.json";
import infoBonk from "../../../../../tests/fixtures/coingecko/token-info-bonk.json";
import { fetchedPretradeBody, type FetchedInputs } from "@/data/pretrade-fetch";
import { honeypotFact, mintFacts } from "@/data/token-facts";
import type { TokenFacts } from "@/types/api";

// Development only: 12 Pre-trade check against lane A's saved responses (tests/fixtures/api/pretrade-<name>.json).
// Imported at build time: no file is read at run time. 404 in production.
type Saved = { _meta: { request: string; status: number }; body: unknown };
const messageOf = (body: unknown) => {
  const e = ApiError.safeParse(body);
  return e.success ? e.data.message : null;
};
const FILES: Record<string, Saved> = {
  "busy-sol": busySol,
  "busy-sol-4k-buy": busySol4kBuy,
  "busy-sol-10k-sell": busySol10kSell,
  "thin-peaq": thinPeaq,
  "thin-peaq-20k-buy": thinPeaq20kBuy,
  untracked,
  "untracked-fee": untrackedFee,
  "untracked-nofee": untrackedNofee,
  // Lane A's live checks with any-token pre-trade on (run 49071147408, 13 Dec 2026).
  "live-stacymas": liveStacymas,
  "live-claudia": liveClaudia,
  "live-melania": liveMelania,
  "live-ray": liveRay,
  "live-openai": liveOpenai,
  "live-mu": liveMu,
  "live-trump": liveTrump,
  "live-antfun": liveAntfun,
  "live-weth": liveWeth,
  "live-nopools": liveNopools,
  "live-sol": liveSol,
  "live-mew": liveMew,
  "live-weth-large-1000": liveWethLarge1000,
  "live-weth-large-10000": liveWethLarge10000,
  // Thin coverage: tracked tokens with pools fetched on request (lane A, 13 Dec 2026, runs 49114801728 and 49115093965).
  "live-bonk-top-100": liveBonkTop100,
  "live-bonk-top-1000": liveBonkTop1000,
  "live-bonk-top-10000": liveBonkTop10000,
  "live-sol-top-1000": liveSolTop1000,
  "live-mew-top-1000": liveMewTop1000,
};

// The production check comes before params are read, and the rest is in Suspense, as /dev/skeletons/[name]
// does: reading params outside Suspense failed the production build (Vercel, from efae818).
export default function CheckResultPreview(props: { params: Promise<{ name: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={null}>
      <Preview params={props.params} />
    </Suspense>
  );
}

/** A token's facts as lane A's route builds them, from its saved mint account and token info (13 Dec 2026). */
function factsOf(mint: { _meta: { fetched_at: string }; response: unknown }, info: { response: unknown }): TokenFacts {
  const r = (mint.response as { result: { context: { slot: number }; value: { owner: string; data: unknown } | null } }).result;
  const raw = (info.response as { data: { attributes: { is_honeypot?: unknown } } }).data.attributes.is_honeypot;
  return { ...mintFacts({ slot: r.context.slot, value: r.value }), honeypot: honeypotFact(raw), readAt: Math.floor(Date.parse(mint._meta.fetched_at) / 1000) };
}

/**
 * Owner's item 3 (13 Dec 2026): saved responses with the facts read for the same token, and the any-token responses
 * rebuilt from their saved inputs, which now carry each pool's largest size under 1%.
 */
function withNew(name: string): PretradeResponse | null {
  if (name === "facts-openai") return { ...PretradeResponse.parse(liveOpenai.body), tokenFacts: factsOf(mintOpenai, infoOpenai) };
  if (name === "facts-bonk") return { ...PretradeResponse.parse(liveBonkTop1000.body), tokenFacts: factsOf(mintBonk, infoBonk) };
  const rebuilt: Record<string, { inputs: unknown; body: unknown }> = { "sizes-fee": untrackedFee, "sizes-nofee": untrackedNofee };
  if (!Object.hasOwn(rebuilt, name)) return null;
  const f = rebuilt[name];
  const b = PretradeResponse.parse(f.body);
  return PretradeResponse.parse(fetchedPretradeBody({ inputs: f.inputs as FetchedInputs, sizeUsd: b.sizeUsd, side: b.side, now: b.asOf }));
}

async function Preview({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const fresh = withNew(name);
  if (fresh) {
    return (
      <AppShell>
        <PretradeResult res={fresh} />
      </AppShell>
    );
  }
  const saved = Object.hasOwn(FILES, name) ? FILES[name] : null;
  if (!saved) notFound();
  if (saved._meta.status === 404) {
    const mint = new URL(`http://x${saved._meta.request}`).searchParams.get("mint")!;
    return (
      <AppShell>
        <PretradeMissing mint={mint} read={{ kind: "not_found", message: messageOf(saved.body) }} anyToken={isOn("anyTokenPretrade")} />
      </AppShell>
    );
  }
  return (
    <AppShell>
      <PretradeResult res={PretradeResponse.parse(saved.body)} />
    </AppShell>
  );
}
