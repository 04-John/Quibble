import Link from "next/link";
import { SAMPLE_WALLETS } from "@/config/samples";
import { shortAddress } from "./format";
import { sampleHref } from "./home-data";
import { readSamples } from "./home-reads";
import { SampleCards } from "./SampleCards";

/**
 * The three sample wallets on /audit's start page: the home page's cards, from their saved reports; when
 * those cannot be read, the samples as plain links (each opens its saved report, never a new audit).
 */
export async function AuditSamples() {
  const samples = await readSamples();
  if (samples.length > 0) return <SampleCards samples={samples} />;
  return (
    <section className="stack g4" aria-label="Sample reports">
      <h2 className="h2">Open a sample report</h2>
      <div className="rows stack g2">
        {SAMPLE_WALLETS.map((s) => (
          <Link key={s.address} className="card hov row between g3" href={sampleHref(s.address)}>
            <span className="h3">{s.label}</span>
            <span className="mono sm ink2">{shortAddress(s.address)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
