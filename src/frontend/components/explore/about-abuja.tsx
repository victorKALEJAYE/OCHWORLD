import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { ATTRACTIONS } from "@/shared/content/explore/attractions";
import { MASTER_PLAN_NOTE, MASTER_PLAN_SECTIONS, type Source } from "@/shared/content/explore/master-plan";

/** Every fact here links to where it came from. */
function Sources({ sources }: { sources: Source[] }) {
  return (
    <p className="text-xs opacity-60">
      Sources:{" "}
      {sources.map((s, i) => (
        <span key={s.url}>
          {i > 0 && " · "}
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {s.label}
          </a>
        </span>
      ))}
    </p>
  );
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-b border-gray-500/30">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 shrink-0 opacity-60 group-open:rotate-180 motion-safe:transition-transform" aria-hidden="true" />
      </summary>
      <div className="space-y-3 pb-4 leading-relaxed">{children}</div>
    </details>
  );
}

/**
 * "About Abuja" in the map's panel (owner, 26 Dec 2026): how the city is
 * planned and what to see. It replaced the Master Plan and Attractions pages.
 * Colours are inherited, so it works on the dark panel and the light fallback.
 */
export function AboutAbuja() {
  return (
    <div className="text-sm">
      <p className="mb-2 leading-relaxed opacity-80">
        Nigeria&apos;s planned capital, built in phases from the foot of Aso Rock. Open a topic to read more, or tap an area on the map.
      </p>
      {MASTER_PLAN_SECTIONS.map((s) => (
        <Fold key={s.id} title={s.title}>
          {s.paragraphs.map((p) => (
            <p key={p.slice(0, 40)}>{p}</p>
          ))}
          {s.points && (
            <ul className="list-disc space-y-1.5 pl-5">
              {s.points.map((p) => (
                <li key={p.slice(0, 40)}>{p}</li>
              ))}
            </ul>
          )}
          <Sources sources={s.sources} />
        </Fold>
      ))}
      <Fold title="Places to see">
        <ul className="space-y-4">
          {ATTRACTIONS.map((a) => (
            <li key={a.name} className="space-y-1">
              <p className="font-semibold">{a.name}</p>
              <p className="text-xs opacity-60">
                {a.kind} · {a.area}
              </p>
              <p>{a.description}</p>
              <Sources sources={a.sources} />
            </li>
          ))}
        </ul>
      </Fold>
      <p className="mt-4">
        <span className="font-semibold">Buying land or a property?</span> Have a lawyer search the title at AGIS and check the survey before you pay.{" "}
        <Link href="/legal-services" className="font-semibold underline">
          Property legal services
        </Link>
      </p>
      <p className="mt-3 text-xs opacity-60">{MASTER_PLAN_NOTE}</p>
    </div>
  );
}
