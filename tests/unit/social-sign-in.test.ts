import assert from "node:assert/strict";
import { test } from "node:test";
import { enabledProviders } from "@/shared/auth/providers";

test("only sign-in services that are switched on get a button", () => {
  assert.deepEqual(enabledProviders({ external: { google: true, apple: false, email: true } }), ["google"]);
  // Apple was removed: it gets no button even if it is on in Supabase.
  assert.deepEqual(enabledProviders({ external: { apple: true, google: true } }), ["google"]);
  assert.deepEqual(enabledProviders({ external: { google: "true" } }), []);
  assert.deepEqual(enabledProviders({}), []);
  assert.deepEqual(enabledProviders(null), []);
});
