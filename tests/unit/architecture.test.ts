/**
 * Module boundaries (docs/plans/2026-12-architecture-proposal.md §2, AGENTS.md).
 * Reads every import in src/ and fails when a layer reaches somewhere it must
 * not. Don't weaken a rule to make a change pass: move the code instead.
 *
 * Layout since 16 Dec 2026 (owner: frontend / algorithms / backend / supabase):
 * app/ (routes), frontend/components/, frontend/client/ (browser services),
 * algorithms/, backend/ (server-only), shared/ (incl. shared/config and
 * shared/content). Database code is in supabase/ at the top.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..", "src");

type Import = { file: string; spec: string; typeOnly: boolean; line: number };

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const files = walk(ROOT).map((path) => {
  const source = readFileSync(path, "utf8");
  const file = relative(ROOT, path).split(sep).join("/");
  const imports: Import[] = [];
  const re = /^\s*(import|export)\s+(type\s+)?[^;]*?\s+from\s+["']([^"']+)["']/gm;
  for (const m of source.matchAll(re)) {
    const line = source.slice(0, m.index).split("\n").length;
    imports.push({ file, spec: m[3], typeOnly: Boolean(m[2]), line });
  }
  return { file, imports, isClient: /^\s*["']use client["']/.test(source) };
});

/** "frontend/components/x.tsx" -> "components", "backend/x.ts" -> "backend", "shared/config/x.ts" -> "shared". */
function layerOf(path: string) {
  const [top, sub] = path.split("/");
  return top === "frontend" ? sub : top;
}
const layer = (file: string) => layerOf(file);
const target = (spec: string) => (spec.startsWith("@/") ? layerOf(spec.slice(2)) : null);

function violations(check: (f: (typeof files)[number], i: Import) => string | null) {
  const found: string[] = [];
  for (const f of files) for (const i of f.imports) {
    const why = check(f, i);
    if (why) found.push(`src/${i.file}:${i.line} imports "${i.spec}": ${why}`);
  }
  return found;
}

test("the old src/lib folder is gone", () => {
  assert.deepEqual(violations((_, i) => (i.spec.startsWith("@/lib/") ? "lib/ was split into backend/, shared/ and frontend/client/" : null)), []);
});

test("nothing imports the pre-restructure folders", () => {
  const old = /^@\/(components|client|server|config|content)(\/|$)/;
  assert.deepEqual(
    violations((_, i) => (old.test(i.spec) ? "moved: components and client to frontend/, server to backend/, config and content to shared/" : null)),
    []
  );
});

test("shared/ is usable on both sides: it imports only shared (config and content live inside it)", () => {
  const allowed = new Set(["shared"]);
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "shared") return null;
      const t = target(i.spec);
      return t && !allowed.has(t) ? "shared code must not depend on app, frontend, backend or algorithms" : null;
    }),
    []
  );
});

test("algorithms/ are pure: no framework, database or app imports", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "algorithms") return null;
      if (/^(react|next|@supabase)(\/|$)/.test(i.spec)) return "algorithms take data in and return results; no framework or database";
      const t = target(i.spec);
      if (!t || t === "shared") return t === "shared" && !i.typeOnly ? "algorithms may only import shared *types*" : null;
      if (t !== "algorithms") return "algorithms must not import app, frontend or backend";
      const [, own] = f.file.split("/");
      const [, , other, rest] = i.spec.split("/");
      return other !== own && rest !== undefined && rest !== "index" ? "use the other module's index.ts only" : null;
    }),
    []
  );
});

test("backend/ never imports UI or browser code", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "backend") return null;
      const t = target(i.spec);
      return t === "app" || t === "components" || t === "client" ? "backend code must not depend on UI or the browser client" : null;
    }),
    []
  );
});

test("frontend/client/ (browser services) never imports backend code or UI", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "client") return null;
      const t = target(i.spec);
      if (t === "backend" && i.typeOnly) return null;
      return t === "app" || t === "components" || t === "backend" ? "browser services stay independent of backend code and UI" : null;
    }),
    []
  );
});

test("frontend/components/ never import routes or database clients", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "components") return null;
      if (target(i.spec) === "app") return "components must not depend on routes";
      if (i.spec.startsWith("@/backend/db/") && !i.typeOnly) return "components must not create database clients; use a backend/<domain> function";
      return null;
    }),
    []
  );
});

test("client components reach the backend only through server actions", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (!f.isClient || target(i.spec) !== "backend" || i.typeOnly) return null;
      return /\/(actions|admin-actions)$/.test(i.spec) ? null : "client components may import server actions or types only";
    }),
    []
  );
});
