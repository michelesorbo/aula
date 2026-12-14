import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verificaChecksumWebhook } from "../src/bbb/checksum.ts";
import { normalizzaEventoBbb } from "../src/bbb/eventi.ts";
import { percorsoSicuro } from "../src/scorm/manifest.ts";

const url = "https://aula.example.test/api/bbb/webhook";
const corpo = '[{"tipo":"user-joined"}]';
const segreto = "segreto-di-prova";

test("checksum valido accettato, alterato rifiutato", () => {
  const buono = createHash("sha256").update(url + corpo + segreto).digest("hex");
  assert.equal(verificaChecksumWebhook(url, corpo, buono, segreto), true);
  assert.equal(verificaChecksumWebhook(url, corpo + " ", buono, segreto), false);
  assert.equal(verificaChecksumWebhook(url, corpo, "non-esadecimale", segreto), false);
});

test("evento BBB: solo ingressi e uscite ben formati", () => {
  assert.equal(normalizzaEventoBbb({ tipo: "chat", meetingId: "m", utenteId: "u", timestamp: 1 }), null);
  const presenza = normalizzaEventoBbb({ tipo: "user-joined", meetingId: "m1", utenteId: "ALL-0001", timestamp: 1765100000000 });
  assert.equal(presenza?.tipo, "ingresso");
});

test("percorsoSicuro blocca l'uscita dalla cartella", () => {
  assert.throws(() => percorsoSicuro("/tmp/pacchetto", "../../etc/passwd"));
  assert.equal(percorsoSicuro("/tmp/pacchetto", "sco/index.html"), "/tmp/pacchetto/sco/index.html");
});
