/** The owner's policies: complete, in order, and free of slips. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRIVACY_NOTICE } from "@/shared/content/legal/privacy-notice";
import { TERMS } from "@/shared/content/legal/terms";
import type { LegalDocumentText } from "@/shared/content/legal/types";

const clauses = (doc: LegalDocumentText) => doc.sections.map((s) => s.blocks.flatMap((b) => ("p" in b ? [b.p] : [])));

for (const [name, doc, sections] of [["Terms", TERMS, 22], ["Privacy Notice", PRIVACY_NOTICE, 19]] as const) {
  test(`${name}: every section and clause is there, in order`, () => {
    assert.equal(doc.sections.length, sections);
    clauses(doc).forEach((list, i) => {
      assert.ok(doc.sections[i].title.startsWith(`${i + 1}. `), doc.sections[i].title);
      const numbered = list.filter((p) => /^\d+\.\d+\./.test(p));
      numbered.forEach((p, j) => assert.ok(p.startsWith(`${i + 1}.${j + 1}. `), p.slice(0, 40)));
      assert.ok(numbered.length > 0);
    });
    assert.ok(!JSON.stringify(doc).includes("QAZ"));
  });
}
