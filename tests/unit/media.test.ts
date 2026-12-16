import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PHOTO_SIZES,
  cardUrlFor,
  fitWithin,
  photoFilePaths,
  retryDelay,
  startUploadSchema,
} from "@/shared/media";
import { runQueue } from "@/frontend/client/media";

test("fitWithin shrinks the longest edge and never enlarges", () => {
  assert.deepEqual(fitWithin(4032, 3024, PHOTO_SIZES.gallery), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3024, 4032, PHOTO_SIZES.card), { width: 360, height: 480 });
  assert.deepEqual(fitWithin(800, 600, PHOTO_SIZES.gallery), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(10000, 1, PHOTO_SIZES.card), { width: 480, height: 1 });
});

test("cards use the 480 px twin of new photos and the single file of old ones", () => {
  const base = "https://x.supabase.co/storage/v1/object/public/property-images/org/listing/";
  assert.equal(cardUrlFor(`${base}abc-1600.webp`), `${base}abc-480.webp`);
  assert.equal(cardUrlFor(`${base}abc-1600.jpg`), `${base}abc-480.jpg`);
  assert.equal(cardUrlFor(`${base}old-photo.jpg`), `${base}old-photo.jpg`);
  assert.equal(cardUrlFor(`${base}abc-1600.webp?x=1`), `${base}abc-1600.webp?x=1`);
});

test("deleting a photo removes both of its files", () => {
  assert.deepEqual(photoFilePaths("o/l/a-1600.webp"), ["o/l/a-1600.webp", "o/l/a-480.webp"]);
  assert.deepEqual(photoFilePaths("o/l/old.jpg"), ["o/l/old.jpg"]);
});

test("retries back off: 600 ms, 1.2 s, 2.4 s", () => {
  assert.deepEqual([1, 2, 3].map((n) => retryDelay(n)), [600, 1200, 2400]);
});

test("upload requests are validated before reaching the database", () => {
  const photo = {
    kind: "property_photo",
    entityId: "6f1c6c2e-8f5b-4c43-9a51-2f5d8a1b2c3d",
    mime: "image/webp",
    size: 300_000,
    name: "front.jpg",
    sha256: "a".repeat(64),
  };
  assert.ok(startUploadSchema.safeParse(photo).success);
  assert.ok(!startUploadSchema.safeParse({ ...photo, mime: "image/png" }).success, "photos are stored as WebP or JPEG");
  assert.ok(!startUploadSchema.safeParse({ ...photo, size: 6 * 1024 * 1024 }).success, "over 5 MB");
  assert.ok(!startUploadSchema.safeParse({ ...photo, sha256: "nope" }).success);
  assert.ok(!startUploadSchema.safeParse({ ...photo, entityId: "not-a-uuid" }).success);
  const doc = { kind: "verification_document", entityId: photo.entityId, documentKind: "cac_certificate", mime: "application/pdf", size: 9_000_000, name: "cac.pdf" };
  assert.ok(startUploadSchema.safeParse(doc).success);
  assert.ok(!startUploadSchema.safeParse({ ...doc, documentKind: "passport" }).success);
  assert.ok(!startUploadSchema.safeParse({ ...doc, size: 11 * 1024 * 1024 }).success);
});

test("the upload queue runs at most three at a time and keeps results in order", async () => {
  let running = 0;
  let peak = 0;
  const finished: number[] = [];
  const results = await runQueue(
    [50, 10, 30, 5, 20, 1, 15],
    async (ms, i) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, ms));
      running--;
      return i * 10;
    },
    (i) => finished.push(i)
  );
  assert.equal(peak, 3);
  assert.deepEqual(results, [0, 10, 20, 30, 40, 50, 60]);
  assert.equal(finished.length, 7);
});
