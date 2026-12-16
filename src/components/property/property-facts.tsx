import { Bath, BedDouble, Building, FileText, LandPlot, Ruler, Sofa } from "lucide-react";
import { PROPERTY_TYPE_LABELS } from "@/shared/properties/constants";

const TITLE_FACT = {
  c_of_o: "C of O",
  r_of_o: "R of O",
  deed_of_assignment: "Deed of Assignment",
  governors_consent: "Governor's Consent",
  allocation_letter: "Allocation letter",
  other: "Other document",
} as const;
import type { PropertyDetail } from "@/shared/properties/types";

/** Key facts as small cream tiles on the property page. Only shows facts the listing has. */
export function PropertyFacts({ property }: { property: PropertyDetail }) {
  const facts = [
    { icon: Building, label: "Type", value: PROPERTY_TYPE_LABELS[property.propertyType] },
    property.bedrooms !== undefined && { icon: BedDouble, label: "Bedrooms", value: String(property.bedrooms) },
    property.bathrooms !== undefined && { icon: Bath, label: "Bathrooms", value: String(property.bathrooms) },
    property.areaSqm !== undefined && {
      icon: Ruler,
      label: property.category === "land" ? "Plot size" : "Floor area",
      value: `${property.areaSqm.toLocaleString()} m²`,
    },
    property.landSizeSqm !== undefined && property.category !== "land" && {
      icon: LandPlot,
      label: "Land size",
      value: `${property.landSizeSqm.toLocaleString()} m²`,
    },
    // As stated by the agency; the page says the documents are available for inspection.
    property.titleDocument !== undefined && { icon: FileText, label: "Title (stated)", value: TITLE_FACT[property.titleDocument] },
    property.category !== "land" && {
      icon: Sofa,
      label: "Furnishing",
      value: property.isFurnished ? "Furnished" : "Unfurnished",
    },
  ].filter(Boolean) as { icon: typeof Building; label: string; value: string }[];

  return (
    <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {facts.map(({ icon: Icon, label, value }) => (
        <div key={label} className="rounded-xl bg-muted px-3.5 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </dt>
          <dd className="mt-1 text-sm font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
