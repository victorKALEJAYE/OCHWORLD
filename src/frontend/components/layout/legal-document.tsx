import { ScrollToHash } from "@/frontend/components/layout/scroll-to-hash";
import { siteConfig } from "@/shared/config/site";
import type { LegalBlock, LegalDocumentText } from "@/shared/content/legal/types";

const LIST_STYLE = { letter: "list-[lower-alpha]", number: "list-decimal", bullet: "list-disc" } as const;

/** "1.2. Text" with the number hanging in the margin. */
function Clause({ text }: { text: string }) {
  const m = text.match(/^(\d+\.\d+\.) (.*)$/);
  if (!m) return <p>{text}</p>;
  return (
    <p className="grid grid-cols-[2.75rem_1fr]">
      <span className="font-semibold text-foreground">{m[1]} </span>
      <span>{m[2]}</span>
    </p>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if ("p" in block) return <Clause text={block.p} />;
  if ("sub" in block) return <h3 className="pt-2 font-semibold text-foreground">{block.sub}</h3>;
  if ("list" in block) {
    return (
      <ul className={`${LIST_STYLE[block.list]} space-y-1.5 pl-6 sm:pl-[4.25rem]`}>
        {block.items.map((item) => (
          <li key={item.text} className="pl-1">
            {item.more ? <strong className="text-foreground">{item.text}</strong> : item.text}
            {item.more?.map((m) => (
              <p key={m} className="mt-1">
                {m}
              </p>
            ))}
          </li>
        ))}
      </ul>
    );
  }
  // The Word file leaves some details blank: the telephone is the site's own line, the rest wait for the owner.
  const rows = block.details.map(([label, value]) => [label, value || (label === "Telephone" ? siteConfig.phoneDisplay : "")]).filter(([, value]) => value);
  return (
    <dl className="divide-y rounded-2xl border bg-card px-4">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 py-3">
          <dt>{label}</dt>
          <dd className="font-semibold text-foreground">
            {/^[\d ]+$/.test(value) ? (
              <a href={`tel:${value.replaceAll(" ", "")}`} className="underline">
                {value}
              </a>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const sectionId = (title: string) => `section-${parseInt(title, 10)}`;

/** A policy page (Terms, Privacy Notice): the owner's text with a contents list. `children` go under it. */
export function LegalDocument({ doc, children }: { doc: LegalDocumentText; children?: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <ScrollToHash />
      <p className="eyebrow">{siteConfig.name}</p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{doc.title}</h1>
      {doc.subtitle && <p className="mt-3 text-muted-foreground">{doc.subtitle}</p>}
      <p className="mt-2 text-sm text-muted-foreground">Last updated {doc.updated}</p>

      <details className="mt-6 rounded-2xl border bg-card p-4">
        <summary className="cursor-pointer font-semibold">On this page</summary>
        <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {doc.sections.map((s) => (
            <li key={s.title}>
              <a href={`#${sectionId(s.title)}`} className="hover:underline">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </details>

      <div className="mt-8 space-y-9 text-[0.95rem] leading-relaxed text-muted-foreground">
        {doc.sections.map((s) => (
          <section key={s.title} id={sectionId(s.title)} className="scroll-mt-24 space-y-3">
            <h2 className="text-xl font-bold text-foreground">{s.title}</h2>
            {s.blocks.map((b, i) => (
              <Block key={i} block={b} />
            ))}
          </section>
        ))}
      </div>
      {children}
    </main>
  );
}
