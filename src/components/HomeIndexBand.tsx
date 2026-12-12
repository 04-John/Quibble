import Link from "next/link";
import type { IndexResponse } from "@/types/api";
import { indexBand } from "./home-data";

/**
 * 01's dark Execution index band: the median total cost in bp that 10 leads with, the trades analysed and
 * the pools tracked, and the way to 10. Nothing at all when the index cannot give those figures.
 */
export function HomeIndexBand({ index }: { index: IndexResponse }) {
  const b = indexBand(index);
  if (!b) return null;
  return (
    <section className="hero big row items-center gap-x-10 gap-y-5" aria-label="Execution index">
      <div className="stack g1 grow basis-[280px]">
        <span className="tag hi self-start mb-1.5">Execution index</span>
        <span className="num-xl hi">{b.headline}</span>
        <span className="sm ink2">{b.caption}</span>
      </div>
      <div className="stack">
        <span className="num-lg">{b.trades}</span>
        <span className="cap ink2">Trades analysed</span>
      </div>
      <div className="stack">
        <span className="num-lg">{b.pools}</span>
        <span className="cap ink2">Pools tracked</span>
      </div>
      <Link className="btn pri" href="/costs">
        Open the index
      </Link>
    </section>
  );
}
