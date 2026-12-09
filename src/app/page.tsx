import { Suspense } from "react";
import { HomeByQuery } from "@/components/HomeByQuery";
import { HomeLanding } from "@/components/HomeLanding";

/** Screen 01 Home, or 02 for an invalid address. The landing page is the static shell while the query is read. */
export default function Home(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<HomeLanding />}>
      <HomeByQuery searchParams={props.searchParams} />
    </Suspense>
  );
}
