/**
 * Module boundaries (docs/plans/2026-12-architecture-proposal.md §2, AGENTS.md).
 * Reads every import in src/ and fails when a layer reaches somewhere it must
 * not. Don't weaken a rule to make a change pass: move the code instead.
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

const layer = (file: string) => file.split("/")[0];
const target = (spec: string) => (spec.startsWith("@/") ? spec.slice(2).split("/")[0] : null);

function violations(check: (f: (typeof files)[number], i: Import) => string | null) {
  const found: string[] = [];
  for (const f of files) for (const i of f.imports) {
    const why = check(f, i);
    if (why) found.push(`src/${i.file}:${i.line} imports "${i.spec}": ${why}`);
  }
  return found;
}

test("the old src/lib folder is gone", () => {
  assert.deepEqual(violations((_, i) => (i.spec.startsWith("@/lib/") ? "lib/ was split into server/, shared/ and client/" : null)), []);
});

test("shared/ is usable on both sides: it imports only shared, config and content", () => {
  const allowed = new Set(["shared", "config", "content"]);
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "shared") return null;
      const t = target(i.spec);
      return t && !allowed.has(t) ? "shared code must not depend on app, components, server, client or algorithms" : null;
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
      if (t !== "algorithms") return "algorithms must not import app, components, server or client";
      const [, own] = f.file.split("/");
      const [, , other, rest] = i.spec.split("/");
      return other !== own && rest !== undefined && rest !== "index" ? "use the other module's index.ts only" : null;
    }),
    []
  );
});

test("server/ never imports UI or browser code", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "server") return null;
      const t = target(i.spec);
      return t === "app" || t === "components" || t === "client" ? "server code must not depend on UI or the browser client" : null;
    }),
    []
  );
});

test("client/ (browser services) never imports server code or UI", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "client") return null;
      const t = target(i.spec);
      if (t === "server" && i.typeOnly) return null;
      return t === "app" || t === "components" || t === "server" ? "browser services stay independent of server code and UI" : null;
    }),
    []
  );
});

test("components/ never import routes or database clients", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (layer(f.file) !== "components") return null;
      if (target(i.spec) === "app") return "components must not depend on routes";
      if (i.spec.startsWith("@/server/db/") && !i.typeOnly) return "components must not create database clients; use a server/<domain> function";
      return null;
    }),
    []
  );
});

test("client components reach the server only through server actions", () => {
  assert.deepEqual(
    violations((f, i) => {
      if (!f.isClient || target(i.spec) !== "server" || i.typeOnly) return null;
      return /\/(actions|admin-actions)$/.test(i.spec) ? null : "client components may import server actions or types only";
    }),
    []
  );
});
