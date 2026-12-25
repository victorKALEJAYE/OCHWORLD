"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { fieldClasses } from "@/frontend/components/ui/input";
import { cn } from "@/shared/utils";

type Choice = { value: string; label: string; group?: string; disabled: boolean; index: number };
type Place = { left: number; width: number; maxHeight: number; top?: number; bottom?: number };

/** Lists longer than this get a search box. */
const SEARCH_FROM = 10;
const LAPTOP = "(min-width: 768px)";

function readChoices(select: HTMLSelectElement): Choice[] {
  return Array.from(select.options)
    .map((o, index) => {
      const group = o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : undefined;
      return { value: o.value, label: o.label.trim(), group, disabled: o.disabled, index };
    })
    // "Choose one" is only a prompt when an answer is required.
    .filter((c) => !(select.required && c.value === ""));
}

/** The visible label's own words, without the field inside it. */
function labelOf(select: HTMLSelectElement): string {
  const own = select.getAttribute("aria-label");
  if (own) return own;
  const label = select.labels?.[0];
  if (!label) return "Choose an option";
  const copy = label.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("select, button, svg, p").forEach((el) => el.remove());
  return copy.textContent?.trim() || "Choose an option";
}

/**
 * OCHWORLD drop-down. Used exactly like a native <select> (same props and
 * <option>/<optgroup> children), and a real <select> stays underneath: it
 * carries the value in forms, works before (or without) JavaScript, and tells
 * React about changes. On top: a button that opens a panel under the field on
 * laptops and a sheet from the bottom on phones, with search for long lists.
 * Code that sets the select's value itself must dispatch a "change" event.
 */
const Select = React.forwardRef<HTMLSelectElement, React.ComponentProps<"select">>(
  ({ className, children, onInvalid, onChange, ...props }, ref) => {
    const select = React.useRef<HTMLSelectElement>(null);
    const button = React.useRef<HTMLButtonElement>(null);
    React.useImperativeHandle(ref, () => select.current as HTMLSelectElement);

    const [ready, setReady] = React.useState(false);
    const [open, setOpen] = React.useState(false);
    const [missing, setMissing] = React.useState(false);
    const [shown, setShown] = React.useState({ text: "", empty: true, label: "" });
    const messageId = React.useId();

    const sync = React.useCallback(() => {
      const el = select.current;
      if (!el) return;
      const next = { text: el.selectedOptions[0]?.label.trim() ?? "", empty: el.value === "", label: labelOf(el) };
      setShown((old) => (old.text === next.text && old.empty === next.empty && old.label === next.label ? old : next));
    }, []);

    // After every render: the value, the options or the label may have changed.
    React.useLayoutEffect(sync);
    React.useEffect(() => {
      setReady(true);
      const form = select.current?.form;
      const onReset = () => setTimeout(sync);
      form?.addEventListener("reset", onReset);
      return () => form?.removeEventListener("reset", onReset);
    }, [sync]);

    const close = React.useCallback((refocus = true) => {
      setOpen(false);
      if (refocus) button.current?.focus();
    }, []);

    function choose(index: number) {
      const el = select.current;
      if (el && el.selectedIndex !== index) {
        el.selectedIndex = index;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      close();
    }

    const invalid = missing || props["aria-invalid"];
    return (
      <div className="relative min-w-0">
        <select
          ref={select}
          {...props}
          tabIndex={ready ? -1 : props.tabIndex}
          aria-hidden={ready || undefined}
          className={cn(fieldClasses, "appearance-none pr-10", className, ready && "pointer-events-none absolute inset-0 opacity-0")}
          onFocus={() => ready && button.current?.focus()}
          onChange={(e) => {
            setMissing(false);
            onChange?.(e);
            sync();
          }}
          onInvalid={(e) => {
            onInvalid?.(e);
            if (!ready) return;
            // Our own message in place of the browser's bubble, which can't point at a hidden field.
            e.preventDefault();
            setMissing(true);
            const first = e.currentTarget.form?.querySelector("input:invalid, select:invalid, textarea:invalid");
            if (!first || first === e.currentTarget) setTimeout(() => button.current?.focus());
          }}
        >
          {children}
        </select>
        {ready ? (
          <button
            ref={button}
            type="button"
            disabled={props.disabled}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={`${shown.label}: ${shown.text || "nothing chosen"}`}
            aria-describedby={missing ? messageId : props["aria-describedby"]}
            data-invalid={invalid && invalid !== "false" ? "" : undefined}
            onClick={() => setOpen((o) => !o)}
            onKeyDown={(e) => {
              if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                e.preventDefault();
                setOpen(true);
              }
            }}
            className={cn(
              fieldClasses,
              "items-center justify-between gap-2 text-left hover:border-primary",
              "data-[invalid]:border-destructive",
              className,
              open && "border-primary ring-2 ring-primary/30"
            )}
          >
            <span className={cn("truncate", shown.empty ? "text-muted-foreground" : "font-medium")}>{shown.text}</span>
            <ChevronDown
              aria-hidden="true"
              className={cn("size-4 shrink-0 text-primary-ink transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")}
            />
          </button>
        ) : (
          <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-primary-ink" />
        )}
        {missing && (
          <p id={messageId} className="mt-1.5 text-xs font-medium text-destructive">
            Please choose one.
          </p>
        )}
        {open && select.current && button.current && (
          <Choices
            title={shown.label}
            choices={readChoices(select.current)}
            selected={select.current.selectedIndex}
            anchor={button.current}
            onChoose={choose}
            onClose={close}
          />
        )}
      </div>
    );
  }
);
Select.displayName = "Select";

/** The open list: a panel by the field on laptops, a bottom sheet on phones. */
function Choices({
  title,
  choices,
  selected,
  anchor,
  onChoose,
  onClose,
}: {
  title: string;
  choices: Choice[];
  selected: number;
  anchor: HTMLElement;
  onChoose: (index: number) => void;
  onClose: (refocus?: boolean) => void;
}) {
  const id = React.useId();
  const panel = React.useRef<HTMLDivElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const search = React.useRef<HTMLInputElement>(null);
  const typed = React.useRef({ text: "", at: 0 });
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(selected);
  const [laptop] = React.useState(() => window.matchMedia(LAPTOP).matches);
  const [place, setPlace] = React.useState<Place | null>(null);
  const searchable = choices.length > SEARCH_FROM;

  const wanted = query.trim().toLowerCase();
  const visible = wanted ? choices.filter((c) => `${c.label} ${c.group ?? ""}`.toLowerCase().includes(wanted)) : choices;
  const usable = visible.filter((c) => !c.disabled);
  const current = usable.find((c) => c.index === active) ?? usable[0];

  React.useLayoutEffect(() => {
    if (!laptop) return;
    const position = () => {
      const r = anchor.getBoundingClientRect();
      const width = Math.min(Math.max(r.width, 232), window.innerWidth - 16);
      const below = window.innerHeight - r.bottom - 16;
      const above = r.top - 16;
      const up = below < 260 && above > below;
      setPlace({
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
        width,
        maxHeight: Math.min(384, up ? above : below),
        ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [anchor, laptop]);

  // On phones the search box isn't focused for you: that would raise the keyboard over the list.
  React.useEffect(() => {
    (laptop && searchable ? search.current : list.current)?.focus({ preventScroll: true });
    if (laptop) {
      const outside = (e: PointerEvent) => {
        const target = e.target as Node;
        if (!panel.current?.contains(target) && !anchor.contains(target)) onClose(false);
      };
      document.addEventListener("pointerdown", outside);
      return () => document.removeEventListener("pointerdown", outside);
    }
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [anchor, laptop, searchable, onClose]);

  // Keep the highlighted choice in view, without moving the page behind.
  const currentIndex = current?.index;
  React.useEffect(() => {
    const row = currentIndex === undefined ? null : document.getElementById(`${id}-${currentIndex}`);
    if (!row || !list.current) return;
    const r = row.getBoundingClientRect();
    const box = list.current.getBoundingClientRect();
    if (r.top < box.top) list.current.scrollTop -= box.top - r.top + 8;
    else if (r.bottom > box.bottom) list.current.scrollTop += r.bottom - box.bottom + 8;
  }, [currentIndex, id, place]);

  function onKeyDown(e: React.KeyboardEvent) {
    // A chooser opened inside another dialog must not close that dialog too.
    e.stopPropagation();
    const at = current ? usable.indexOf(current) : -1;
    const go = (i: number) => {
      e.preventDefault();
      const next = usable[Math.max(0, Math.min(usable.length - 1, i))];
      if (next) setActive(next.index);
    };
    const inSearch = e.target === search.current;
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home" && !inSearch) go(0);
    else if (e.key === "End" && !inSearch) go(usable.length - 1);
    else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab") {
      if (laptop) onClose();
      else e.preventDefault();
    } else if (e.key === "Enter" || (e.key === " " && !inSearch)) {
      if ((e.target as HTMLElement).closest("button")) return;
      e.preventDefault();
      if (current) onChoose(current.index);
    } else if (!inSearch && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Typing jumps to the first choice that starts with those letters.
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 800 ? typed.current.text : "") + e.key.toLowerCase(), at: now };
      const match = usable.find((c) => c.label.toLowerCase().startsWith(typed.current.text));
      if (match) setActive(match.index);
    }
  }

  const activeId = current ? `${id}-${current.index}` : undefined;
  const groups: { name?: string; items: Choice[] }[] = [];
  for (const c of visible) {
    const last = groups[groups.length - 1];
    if (last && last.name === c.group) last.items.push(c);
    else groups.push({ name: c.group, items: [c] });
  }

  return createPortal(
    <div onKeyDown={onKeyDown}>
      {!laptop && (
        <div aria-hidden="true" onClick={() => onClose()} className="fixed inset-0 z-[60] bg-black/50 duration-200 animate-in fade-in motion-reduce:animate-none" />
      )}
      <div
        ref={panel}
        // Off screen (not hidden) until placed: a hidden panel could not take the focus.
        style={laptop ? (place ?? { left: -9999, top: 0 }) : undefined}
        className={cn(
          "fixed z-[60] flex flex-col overflow-hidden bg-background text-foreground motion-reduce:animate-none",
          laptop
            ? "rounded-2xl border border-primary/40 shadow-elevated duration-150 animate-in fade-in zoom-in-95"
            : "inset-x-0 bottom-0 max-h-[80dvh] rounded-t-3xl border-t-2 border-t-primary shadow-elevated duration-300 animate-in fade-in slide-in-from-bottom-8"
        )}
      >
        {!laptop && (
          <>
            <span aria-hidden="true" className="mx-auto mt-2 block h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30" />
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-2">
              <p className="font-display text-lg font-bold">{title}</p>
              <button type="button" onClick={() => onClose()} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
        {searchable && (
          <div className={cn("relative shrink-0 border-b", laptop ? "p-2" : "px-4 pb-3")}>
            <Search aria-hidden="true" className={cn("pointer-events-none absolute size-4 text-primary-ink", laptop ? "left-5 top-[1.375rem]" : "left-8 top-3.5")} />
            <input
              ref={search}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type to search"
              aria-label={`Search: ${title}`}
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={`${id}-list`}
              aria-activedescendant={activeId}
              autoComplete="off"
              className={cn(
                "w-full rounded-full bg-muted pl-10 pr-4 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary/40",
                laptop ? "h-11 text-sm" : "h-11 text-base"
              )}
            />
          </div>
        )}
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={title}
          aria-activedescendant={activeId}
          tabIndex={-1}
          className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none [scrollbar-width:thin]", laptop ? "p-1.5" : "px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-1")}
        >
          {visible.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</p>}
          {groups.map((g, i) => (
            <div key={`${g.name ?? ""}-${i}`} role={g.name ? "group" : "presentation"} aria-label={g.name}>
              {g.name && (
                <p aria-hidden="true" className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-primary-ink">
                  {g.name}
                </p>
              )}
              {g.items.map((c) => {
                const chosen = c.index === selected;
                return (
                  <div
                    key={c.index}
                    id={`${id}-${c.index}`}
                    role="option"
                    aria-selected={chosen}
                    aria-disabled={c.disabled || undefined}
                    onClick={() => !c.disabled && onChoose(c.index)}
                    onPointerMove={() => laptop && !c.disabled && active !== c.index && setActive(c.index)}
                    className={cn(
                      "flex cursor-pointer select-none items-center justify-between gap-3 rounded-xl px-3",
                      laptop ? "min-h-10 py-2 text-sm" : "min-h-12 py-2.5 text-base",
                      c.index === currentIndex && !chosen && "bg-muted",
                      chosen && "bg-primary/15 font-semibold",
                      chosen && c.index === currentIndex && "bg-primary/25",
                      c.value === "" && !chosen && "text-muted-foreground",
                      c.disabled && "cursor-not-allowed opacity-50"
                    )}
                  >
                    <span className="min-w-0">{c.label}</span>
                    {chosen && (
                      <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full bg-black text-brand-gold">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}

export { Select };
