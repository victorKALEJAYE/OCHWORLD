import { permanentRedirect } from "next/navigation";

/** SnapMap moved to /areas on 16 Dec 2026 (the owner made the map the Explore page); old links still work. */
export default function SnapMapRedirect() {
  permanentRedirect("/areas");
}
