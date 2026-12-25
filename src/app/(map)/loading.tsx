import { PageLoader } from "@/frontend/components/brand/brand-loader";

/** Shown while the map page loads. */
export default function MapLoading() {
  return <PageLoader className="min-h-dvh" />;
}
