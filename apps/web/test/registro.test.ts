import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { registroEdizione } from "../../../packages/core/src/didattica/registro-edizione.ts";
import { creaDbDemo, type Db } from "../../../packages/db/src/client.ts";
import { creaPdfRegistro, nomeFilePdf } from "../lib/pdf-registro.ts";
import { testoPdf } from "./testo-pdf.ts";

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("registro per allievo: una sola scheda, null se l'allievo non è iscritto o l'edizione non esiste", async () => {
  const registro = await registroEdizione("EDZ-DEMO-001-A", db, { allievoId: "ALL-0001" });
  assert.deepEqual(registro?.schede.map((s) => s.allievo.id), ["ALL-0001"]);
  assert.equal(registro?.schede[0]?.totali.totale, 244); // come il report archiviato dal worker
  assert.ok(registro?.schede[0]?.contenutiScorm.some((c) => c.titolo === "Password e autenticazione" && c.stato === "superato" && Number(c.punteggio) === 90));
  assert.equal(await registroEdizione("EDZ-DEMO-001-A", db, { allievoId: "ALL-0003" }), null);
  assert.equal(await registroEdizione("EDZ-NON-ESISTE", db), null);
});

test("registro: gli avvisi comprendono le attività online non seguite entro il settimo giorno (CAM-06)", async () => {
  const precedente = process.env.AULA_DATA_RIFERIMENTO;
  process.env.AULA_DATA_RIFERIMENTO = "2026-12-20";
  try {
    const registro = await registroEdizione("EDZ-DEMO-002-A", db);
    assert.ok(registro?.schede.some((s) => s.avvisi.some((a) => a.requisito === "CAM-06")));
  } finally {
    if (precedente === undefined) delete process.env.AULA_DATA_RIFERIMENTO;
    else process.env.AULA_DATA_RIFERIMENTO = precedente;
  }
});

test("PDF di fine corso dell'edizione: programma, calendario, tutti gli iscritti, avvisi e numeri di pagina", async () => {
  const registro = await registroEdizione("EDZ-DEMO-002-A", db);
  assert.ok(registro);
  const pdf = await creaPdfRegistro(registro, { generatoIl: new Date("2026-12-09T10:00:00Z") });
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.match(pdf.subarray(-8).toString("latin1"), /%%EOF\s*$/);

  const testo = testoPdf(pdf);
  for (const atteso of [
    "Report di fine corso",
    "Tecniche di vendita",
    "23 nov 2026 – 29 gen 2027",
    "Programma",
    "Calendario",
    "Bruno Prova",
    "Carla Esempio",
    "ingresso con 35 minuti di ritardo",
    "Modalità",
    "Generato il 9 dic 2026, 11:00.",
    "pagina 3 di 3",
  ]) {
    assert.ok(testo.includes(atteso), `nel PDF manca "${atteso}"\n${testo}`);
  }
});

test("PDF per allievo: contiene solo quell'allievo", async () => {
  const registro = await registroEdizione("EDZ-DEMO-001-A", db, { allievoId: "ALL-0001" });
  assert.ok(registro);
  const testo = testoPdf(await creaPdfRegistro(registro, { generatoIl: new Date(), allievoId: "ALL-0001" }));
  assert.ok(testo.includes("Ada Finta"));
  assert.ok(testo.includes("Password e autenticazione (Superato, 90"));
  assert.ok(!testo.includes("Bruno Prova"));
  assert.ok(!testo.includes("Programma"));
  assert.ok(testo.includes("EDZ-DEMO-001-A · ALL-0001 · pagina 1 di 1"));
  assert.equal(nomeFilePdf(registro, "ALL-0001"), "report-fine-corso-EDZ-DEMO-001-A-ALL-0001.pdf");
});
