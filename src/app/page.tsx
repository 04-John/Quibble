import { Logo } from "@/components/Logo";
import { PageTransition } from "@/components/PageTransition";
import { SwapLoader } from "@/components/SwapLoader";

// Placeholder until screen 01 is built. It carries no figures.
export default function Home() {
  return (
    <PageTransition>
      <main className="wrap stack enter g6 pt24">
        <Logo size="lg" />
        <p className="lg ink2">See what your swaps really cost. The audit is being built.</p>
        <SwapLoader label="Loading the report" />
      </main>
    </PageTransition>
  );
}
