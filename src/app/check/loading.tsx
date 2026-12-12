import { TokensSkeleton } from "@/components/TokensSkeleton";

/** Screen 11 loading: shows at once on navigation, until the token list arrives (DESIGN.md, Skeletons). */
export default function Loading() {
  return <TokensSkeleton />;
}
