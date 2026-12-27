import { lazy, Suspense, type ComponentProps } from "react";
import { Skeleton } from "../../components/ui";

const FieldMap = lazy(() => import("./FieldMap"));

/** The map library is large, so it loads after the rest of the page is already usable. */
export default function LazyFieldMap(props: ComponentProps<typeof FieldMap>) {
  return (
    <Suspense fallback={<Skeleton lines={7} />}>
      <FieldMap {...props} />
    </Suspense>
  );
}
