"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { Input, fieldClasses } from "@/frontend/components/ui/input";
import { Select } from "@/frontend/components/ui/select";
import { requestCampaign, type AdFormState } from "@/backend/ads/actions";
import { reviewCampaign, savePackage } from "@/backend/ads/admin-actions";
import type { AdPackage, AdPlacement } from "@/shared/ads";
import { formatNaira } from "@/shared/format";
import { cn } from "@/shared/utils";

const IDLE: AdFormState = { status: "idle" };

function Status({ state }: { state: AdFormState }) {
  if (state.status === "idle") return null;
  return (
    <p role="status" className={cn("text-sm", state.status === "success" ? "text-success" : "text-destructive")}>
      {state.message}
    </p>
  );
}

function Submit({ pending, children, variant }: { pending: boolean; children: React.ReactNode; variant?: "outline" | "destructive" }) {
  return (
    <Button type="submit" size="sm" variant={variant} disabled={pending}>
      {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {children}
    </Button>
  );
}

/** An owner or admin asks to promote one of their published listings. */
export function CampaignRequestForm({
  listings,
  packages,
  placements,
}: {
  listings: { id: string; title: string }[];
  packages: AdPackage[];
  placements: AdPlacement[];
}) {
  const [state, action, pending] = useActionState(requestCampaign, IDLE);
  const placementName = (key: string) => placements.find((p) => p.key === key)?.name ?? key;
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="space-y-1 text-sm font-semibold">
        Listing
        <Select name="propertyId" required defaultValue="">
          <option value="" disabled>
            Choose a published listing
          </option>
          {listings.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </Select>
      </label>
      <label className="space-y-1 text-sm font-semibold">
        Package
        <Select name="packageId" required defaultValue="">
          <option value="" disabled>
            Choose where and for how long
          </option>
          {packages.map((p) => (
            <option key={p.id} value={p.id}>
              {placementName(p.placement)} · {p.name} · {p.days} days · {formatNaira(p.priceNaira)}
            </option>
          ))}
        </Select>
      </label>
      <Submit pending={pending}>Send for review</Submit>
      <div className="sm:col-span-3">
        <Status state={state} />
      </div>
    </form>
  );
}

const ORG_TYPES = [
  { value: "agency", label: "Property managers" },
  { value: "landlord", label: "Landlords" },
  { value: "developer", label: "Developers" },
] as const;

/** OCHWORLD team: add or edit a package and its price. */
export function PackageForm({ placements, pkg }: { placements: AdPlacement[]; pkg?: AdPackage }) {
  const [state, action, pending] = useActionState(savePackage, IDLE);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {pkg && <input type="hidden" name="id" value={pkg.id} />}
      <label className="space-y-1 text-sm font-semibold">
        Placement
        <Select name="placement" defaultValue={pkg?.placement ?? placements[0]?.key} disabled={!!pkg} required>
          {placements.map((p) => (
            <option key={p.key} value={p.key}>
              {p.name}
            </option>
          ))}
        </Select>
        {pkg && <input type="hidden" name="placement" value={pkg.placement} />}
      </label>
      <label className="space-y-1 text-sm font-semibold">
        Name
        <Input name="name" defaultValue={pkg?.name} placeholder="e.g. Search, 7 days" required minLength={3} maxLength={80} className="h-9" />
      </label>
      <label className="space-y-1 text-sm font-semibold">
        Days
        <Input type="number" name="days" defaultValue={pkg?.days ?? 7} min={1} max={365} required className="h-9" />
      </label>
      <label className="space-y-1 text-sm font-semibold">
        Price (₦)
        <Input type="number" name="priceNaira" defaultValue={pkg?.priceNaira} min={1000} step={500} required className="h-9" />
      </label>
      <label className="space-y-1 text-sm font-semibold">
        View cap (optional)
        <Input type="number" name="impressionsCap" defaultValue={pkg?.impressionsCap ?? ""} min={100} className="h-9" />
        <span className="block text-xs font-normal text-muted-foreground">Stops showing once reached. Leave empty for no cap.</span>
      </label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2">
        Description (optional)
        <textarea name="description" defaultValue={pkg?.description ?? ""} maxLength={300} rows={2} className={cn(fieldClasses, "h-auto py-2")} />
      </label>
      <fieldset className="space-y-1 text-sm">
        <legend className="font-semibold">Who may buy it</legend>
        {ORG_TYPES.map((t) => (
          <label key={t.value} className="flex items-center gap-2">
            <input type="checkbox" name="organizationTypes" value={t.value} defaultChecked={pkg ? pkg.organizationTypes.includes(t.value) : true} className="size-4" />
            {t.label}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={pkg?.isActive ?? false} className="size-4" /> On sale
        </label>
        <Submit pending={pending}>{pkg ? "Save package" : "Add package"}</Submit>
        <Status state={state} />
      </div>
    </form>
  );
}

/** OCHWORLD team: approve, or reject with a reason the account will see. */
export function CampaignReviewForm({ campaignId }: { campaignId: string }) {
  const [state, action, pending] = useActionState(reviewCampaign, IDLE);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="campaignId" value={campaignId} />
      <label className="block space-y-1 text-sm font-semibold">
        Reason, if rejecting
        <Input name="reason" maxLength={500} placeholder="e.g. Photos don't match the listing" className="h-9" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" name="decision" value="approve" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Approve
        </Button>
        <Button type="submit" size="sm" variant="outline" name="decision" value="reject" disabled={pending}>
          Reject
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}
