import { AppShell } from "./AppShell";
import { LoadingPage } from "./LoadingPage";
import { SkelCard } from "./SkelCard";
import { SkelHeader } from "./SkelHeader";
import { SkelHero } from "./SkelHero";
import { SkelList } from "./SkelList";

/** Screen 22 Execution index, loading: the headline card, two charts and the token table in shapes. */
export function IndexSkeleton({ bare = false }: { bare?: boolean }) {
  const page = (
    <LoadingPage label="Loading the execution index">
      <SkelHeader label="Loading the index" />
      <SkelHero />
      <div className="grid2 g5">
        <SkelCard chart lines={["92%"]} />
        <SkelCard chart lines={["92%"]} />
      </div>
      <SkelList rows={4} figures={[120, 70, 60]} />
    </LoadingPage>
  );
  return bare ? page : <AppShell>{page}</AppShell>;
}
