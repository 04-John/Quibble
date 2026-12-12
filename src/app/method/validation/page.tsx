import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageTransition } from "@/components/PageTransition";
import { conventionOpenText, conventionRows, VALIDATION } from "@/components/validation-data";
import { ValidationView } from "@/components/ValidationView";

export const metadata: Metadata = { title: "Validation results" };

/** `/method/validation`: screen 15 Validation results, from lane A's published Phase 5 run (static files). */
export default function ValidationPage() {
  return (
    <AppShell>
      <PageTransition>
        <ValidationView v={VALIDATION} convention={conventionRows()} open={conventionOpenText()} />
      </PageTransition>
    </AppShell>
  );
}
