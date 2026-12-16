import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PropertyDetailView } from "@/frontend/components/property/property-detail-view";
import { PropertyViewTracker } from "@/frontend/components/property/property-view-tracker";
import { getViewer } from "@/backend/auth/viewer";
import { getDistrict, getDistrictRatings, type DistrictRatings } from "@/backend/explore/queries";
import { formatPrice } from "@/shared/format";
import { getInspectionSettings, getInspectionTypes } from "@/backend/inspections/queries";
import { getTransportTypes } from "@/backend/transport/queries";
import { getFavouriteIds, getPropertyBySlug, getSimilarProperties, isPropertySaved } from "@/backend/properties/queries";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const property = await getPropertyBySlug(slug).catch(() => null);
  if (!property) return { title: "Property not found" };

  const description = `${formatPrice(property.price, property.rentPeriod)} · ${property.district}, Abuja. ${
    property.description?.slice(0, 140) ?? ""
  }`.trim();
  return {
    title: `${property.title} in ${property.district}`,
    description,
    openGraph: { title: property.title, description, images: property.images.slice(0, 1).map((i) => i.url) },
  };
}

export default async function PropertyPage({ params }: Props) {
  const { slug } = await params;
  const property = await getPropertyBySlug(slug); // cached: shared with generateMetadata
  if (!property) notFound();

  const viewer = await getViewer();
  const [similar, saved, ratings, inspection] = await Promise.all([
    getSimilarProperties(property.districtSlug, property.id).catch(() => []),
    viewer ? isPropertySaved(property.id).catch(() => false) : false,
    // The district's team ratings, shown as "Location rating". Extra information: never breaks the page.
    getDistrict(property.districtSlug)
      .then((d) => (d ? getDistrictRatings(d.id) : {}))
      .catch((): DistrictRatings => ({})),
    // Inspection booking: hidden (never an error) until it is set up.
    // No vehicle types (or a failure loading them) just hides the transport option.
    Promise.all([
      getInspectionTypes(),
      getInspectionSettings(),
      getTransportTypes().catch((error) => {
        console.error(error);
        return [];
      }),
    ])
      .then(([types, settings, transportTypes]) => ({
        types,
        transportTypes: transportTypes ?? [],
        holdMinutes: settings.holdMinutes,
        payLater: !settings.onlinePaymentRequired,
      }))
      .catch(() => null),
  ]);

  const similarFavouriteIds = await getFavouriteIds(similar.map((p) => p.id));

  return (
    <>
      <PropertyViewTracker
        propertyId={property.id}
        facts={{
          district: property.districtSlug,
          propertyType: property.propertyType,
          listingType: property.listingType,
          price: property.price,
        }}
      />
      <PropertyDetailView
        property={property}
        similar={similar}
        viewer={viewer}
        saved={saved}
        ratings={ratings}
        similarFavouriteIds={similarFavouriteIds}
        inspection={inspection}
      />
    </>
  );
}
