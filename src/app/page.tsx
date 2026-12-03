import Image from "next/image";
import { PRODUCT_NAME } from "@/lib/brand";

// Placeholder until Phase 6 builds screen 01. It carries no figures.
export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-container flex-col justify-center gap-4 px-6">
      <Image src="/logo/quibble-logo-light.svg" alt={PRODUCT_NAME} width={160} height={43} priority />
      <p className="text-muted">See what your swaps really cost. The audit is being built.</p>
    </main>
  );
}
