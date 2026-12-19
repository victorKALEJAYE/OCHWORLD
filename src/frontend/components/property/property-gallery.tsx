import Image from "next/image";
import { Building2 } from "lucide-react";
import type { PropertyImage } from "@/shared/properties/types";
import { cardUrlFor } from "@/shared/media";
import { MobileGallery } from "@/frontend/components/property/mobile-gallery";

/**
 * One wide photo and up to three smaller ones below (phones: swipe through all). With no photos, a neutral
 * placeholder keeps the page layout intact.
 */
export function PropertyGallery({ images, title }: { images: PropertyImage[]; title: string }) {
  if (images.length === 0) {
    return (
      <div className="grid aspect-[16/9] place-items-center rounded-xl bg-muted text-muted-foreground sm:aspect-[21/9]">
        <div className="flex flex-col items-center gap-2 text-sm">
          <Building2 className="size-10" aria-hidden="true" />
          No photos yet
        </div>
      </div>
    );
  }

  const [main, ...rest] = images;
  const thumbs = rest.slice(0, 3);

  // Desktop (owner's 15 Dec 2026 design): one wide photo, up to three below.
  return (
    <>
      <MobileGallery images={images} title={title} />
      <div className="hidden space-y-2 md:block">
        <div className="relative aspect-[2/1] overflow-hidden rounded-xl bg-muted">
          <Image src={main.url} alt={main.alt || title} fill priority sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover" />
        </div>
        {thumbs.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {thumbs.map((img, i) => (
              <div key={img.url} className="relative aspect-[5/2] overflow-hidden rounded-xl bg-muted">
                <Image src={cardUrlFor(img.url)} alt={img.alt || `${title}, photo ${i + 2}`} fill sizes="20vw" className="object-cover" />
                {i === thumbs.length - 1 && rest.length > thumbs.length && (
                  <span className="absolute inset-0 grid place-items-center bg-black/50 text-sm font-bold text-white">+{rest.length - thumbs.length} photos</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
