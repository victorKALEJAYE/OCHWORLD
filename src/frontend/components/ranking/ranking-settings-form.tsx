"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { Input } from "@/frontend/components/ui/input";
import { resetRankingSettings, saveRankingSettings, type RankingFormState } from "@/backend/discovery/admin-actions";
import { RANKING_FORM_DEFAULTS, RANKING_WEIGHT_FIELDS, weightShares, type RankingSettingsForm } from "@/shared/ranking/settings";

const idle: RankingFormState = { status: "idle" };

function Status({ state }: { state: RankingFormState }) {
  if (state.status === "idle") return null;
  return (
    <p role="status" className={state.status === "success" ? "text-sm text-success" : "text-sm text-destructive"}>
      {state.message}
    </p>
  );
}

function Field({ name, label, help, value, min, max, suffix, onChange }: {
  name: string;
  label: string;
  help: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange?: (n: number) => void;
}) {
  return (
    <label className="space-y-1 text-sm font-semibold">
      {label}
      <span className="flex items-center gap-2">
        <Input
          type="number"
          name={name}
          defaultValue={value}
          min={min}
          max={max}
          required
          className="h-9 w-24"
          onChange={(e) => onChange?.(Number(e.target.value) || 0)}
        />
        {suffix && <span className="font-normal text-muted-foreground">{suffix}</span>}
      </span>
      <span className="block text-xs font-normal text-muted-foreground">
        {help} Default {RANKING_FORM_DEFAULTS[name as keyof RankingSettingsForm]}
        {suffix === "%" ? "%" : ""}.
      </span>
    </label>
  );
}

/** The team's ranking settings. Every save makes a new version (shown on the page). */
export function RankingSettingsFormView({ values }: { values: RankingSettingsForm }) {
  const [state, action, pending] = useActionState(saveRankingSettings, idle);
  const [resetState, resetAction, resetting] = useActionState(resetRankingSettings, idle);
  const [weights, setWeights] = useState(() => Object.fromEntries(RANKING_WEIGHT_FIELDS.map((f) => [f.key, values[f.key]])) as Record<string, number>);
  const shares = weightShares(weights as Parameters<typeof weightShares>[0]);

  return (
    <div className="space-y-6">
      <form action={action} className="space-y-6">
        <fieldset className="space-y-3 rounded-lg border bg-background p-4 shadow-card sm:p-6">
          <legend className="px-1 text-base font-bold">What counts, and how much</legend>
          <p className="text-sm text-muted-foreground">
            Only the proportions matter: the numbers are scaled to add up to 100%. A part with no data for a visitor (for example
            &ldquo;tastes&rdquo; for a first-time visitor) is left out and the rest share its weight.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {RANKING_WEIGHT_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1">
                <Field
                  name={f.key}
                  label={f.label}
                  help={f.help}
                  value={values[f.key]}
                  min={0}
                  max={100}
                  onChange={(n) => setWeights((w) => ({ ...w, [f.key]: n }))}
                />
                <p className="text-xs font-semibold text-primary-ink">Share now: {shares[f.key]}%</p>
              </div>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-lg border bg-background p-4 shadow-card sm:p-6">
          <legend className="px-1 text-base font-bold">Trust and repetition</legend>
          <p className="text-sm text-muted-foreground">
            Applied after the weights, so good scores elsewhere can&apos;t make up for them. 100% means no effect.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field name="unverified_multiplier" label="Unverified lister" help="Score kept by listings from property managers or owners not yet verified." value={values.unverified_multiplier} min={0} max={100} suffix="%" />
            <Field name="legacy_multiplier" label="Older listings without checks" help="Score kept by listings added before verification existed." value={values.legacy_multiplier} min={0} max={100} suffix="%" />
            <Field name="seen_multiplier" label="Already shown on the homepage" help="Score kept by a home the visitor has already been shown." value={values.seen_multiplier} min={0} max={100} suffix="%" />
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-lg border bg-background p-4 shadow-card sm:p-6">
          <legend className="px-1 text-base font-bold">Variety</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field name="freshness_days" label="“New” lasts" help="Days after which a listing no longer counts as new." value={values.freshness_days} min={1} max={365} suffix="days" />
            <Field name="max_per_organization" label="Most from one lister" help="In any 10 results in a row." value={values.max_per_organization} min={1} max={10} />
            <Field name="max_per_district" label="Most from one area" help="In the first 10 results, unless the visitor chose that area." value={values.max_per_district} min={1} max={20} />
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Save settings
          </Button>
          <Status state={state} />
        </div>
      </form>

      <form action={resetAction} className="flex flex-wrap items-center gap-4 border-t pt-4">
        <Button type="submit" variant="outline" size="sm" disabled={resetting}>
          {resetting && <Loader2 className="animate-spin" aria-hidden="true" />} Back to the defaults
        </Button>
        <Status state={resetState} />
      </form>
    </div>
  );
}
