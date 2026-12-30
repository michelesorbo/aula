import "./finti/registra.ts";
import { test } from "node:test";
import assert from "node:assert/strict";

const { indirizzoDa } = await import("../lib/richiesta.ts");

test("indirizzo di chi chiama: conta il proxy fidato, non ciò che scrive il client", () => {
  assert.equal(indirizzoDa("203.0.113.9", undefined), "203.0.113.9");
  assert.equal(indirizzoDa("1.1.1.1, 203.0.113.9", undefined), "203.0.113.9");
  assert.equal(indirizzoDa("1.1.1.1, 203.0.113.9, 10.0.0.1", "2"), "203.0.113.9");
  for (const errato of ["", "0", "-3", "molti"]) assert.equal(indirizzoDa("1.1.1.1, 203.0.113.9", errato), "203.0.113.9", errato);
  assert.equal(indirizzoDa(null, undefined), "locale");
});
