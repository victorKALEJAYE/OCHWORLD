import { AreaPicker } from "@/frontend/components/home/area-picker";
import { getAreas } from "@/backend/discovery/queries";
import { getChosenArea } from "@/backend/discovery/service";

/** Loads the areas and the visitor's choice for the area picker. Left out if areas can't load. */
export async function AreaBar() {
  const [areas, chosen] = await Promise.all([getAreas().catch(() => null), getChosenArea()]);
  if (!areas || areas.length === 0) return null;
  return <AreaPicker areas={areas.map(({ slug, name, centre }) => ({ slug, name, centre }))} current={chosen?.slug ?? null} />;
}
