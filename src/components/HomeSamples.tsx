import { connection } from "next/server";
import { readSamples } from "./home-reads";
import { SampleCards } from "./SampleCards";

/** 01's "Open a sample report" from the sample wallets' saved audits; nothing when none can be read. */
export async function HomeSamples() {
  await connection();
  return <SampleCards samples={await readSamples()} />;
}
