import { connection } from "next/server";
import { SAMPLE_WALLETS } from "@/config/samples";
import { HERO_LABEL } from "./home-data";
import { readSampleAudit } from "./home-reads";
import { SampleHeroCard } from "./SampleHeroCard";

/** 01's hero card from the "Costlier swaps" sample's saved audit; nothing when it cannot be read. */
export async function HomeSampleHero() {
  await connection();
  const sample = SAMPLE_WALLETS.find((s) => s.label === HERO_LABEL);
  const audit = sample ? await readSampleAudit(sample.address) : null;
  return audit ? <SampleHeroCard audit={audit} label={HERO_LABEL} /> : null;
}
