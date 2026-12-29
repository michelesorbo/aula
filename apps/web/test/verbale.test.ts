import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { verbaleVerifica } from "../../../packages/core/src/didattica/verifica-finale.ts";
import { creaDbDemo, type Db } from "../../../packages/db/src/client.ts";
import { creaPdfVerbale, nomeFileVerbale } from "../lib/pdf-verbale.ts";
import { testoPdf } from "./testo-pdf.ts";

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("verbale della verifica finale in PDF: prova, iscritti, esiti e spazi per le firme", async () => {
  const verbale = await verbaleVerifica("EDZ-DEMO-001-A", db);
  assert.ok(verbale);
  const testo = testoPdf(await creaPdfVerbale(verbale, new Date("2026-12-18T16:00:00Z")));
  for (const atteso of ["Verbale della verifica finale", "Sicurezza informatica di base", "Ente di formazione Esempio", "Ada Finta", "Bruno Prova", "FNTDAA00A00Z000X", "Non svolta", "si supera con 70 su 100", "Firma del docente", "pagina 1 di 1"]) {
    assert.ok(testo.includes(atteso), `nel PDF manca "${atteso}"\n${testo}`);
  }
  assert.equal(nomeFileVerbale(verbale), "verbale-verifica-finale-EDZ-DEMO-001-A.pdf");
});
