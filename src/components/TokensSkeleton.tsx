import { AppShell } from "./AppShell";
import { LoadingPage } from "./LoadingPage";
import { Skel } from "./Skel";
import { SkelCard } from "./SkelCard";
import { SkelHeader } from "./SkelHeader";

/** Screen 11 Pick a token, loading: the title, the search bar and the tracked-token cards in shapes. */
export function TokensSkeleton({ bare = false }: { bare?: boolean }) {
  const page = (
    <LoadingPage label="Loading the tracked tokens">
      <SkelHeader label="Loading tokens" />
      <Skel w="100%" h={46} shape="block" />
      <div className="grid4 g3">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <SkelCard key={i} lines={["80%", "80%"]} />
        ))}
      </div>
    </LoadingPage>
  );
  return bare ? page : <AppShell>{page}</AppShell>;
}
