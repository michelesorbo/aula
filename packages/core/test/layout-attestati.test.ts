import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { emettiAttestato, leggiAttestato, revocaAttestato } from "../src/attestati/attestati.ts";
import {
  creaLayout, dichiaraLayout, eliminaLayout, layoutDelCorso, layoutPerCorso, leggiLayout, salvaLayout, scegliLayoutCorso,
} from "../src/attestati/gestione-layout.ts";
import { chiaveCampo, componiTesto, contenutiMancanti, MODELLI_LAYOUT, validaDisegno, valoriEsempio, type Disegno, type Elemento } from "../src/attestati/layout.ts";
import { duplicaCorso } from "../src/didattica/corsi.ts";

const ADMIN = "AMM-DEMO";
const CORSO = "CRS-DEMO-001";
const [ED, CARLA] = ["EDZ-DEMO-001-0", "ALL-0003"];
const CLASSICO = MODELLI_LAYOUT[0]!.disegno;
let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

const immagine = (fileId: string): Elemento => ({ id: "img", tipo: "immagine", x: 1, y: 1, larghezza: 10, altezza: 10, fileId, descrizione: "Logo" });
const conImmagine = (fileId: string, base: Disegno = CLASSICO): Disegno => ({ ...base, elementi: [...base.elementi, immagine(fileId)] });
const nuovo = (corsoId: string | null, nome: string, disegno: unknown = CLASSICO) => creaLayout({ corsoId, nome, disegno }, ADMIN, db);
async function carica(corsoId: string | null, uso = "logo"): Promise<string> {
  const id = randomUUID();
  await db.query("INSERT INTO file_caricati (id, nome, tipo, dimensione, percorso, corso_id, caricato_da, uso) VALUES ($1, 'logo.png', 'image/png', 10, $2, $3, $4, $5)", [
    id, `percorso-${id}`, corsoId, ADMIN, uso,
  ]);
  return id;
}
const esiste = async (id: string) => (await db.query("SELECT 1 FROM file_caricati WHERE id = $1", [id])).length === 1;

// --- Disegno ---

test("modelli: validi, completi e dentro il foglio", () => {
  for (const { nome, disegno } of MODELLI_LAYOUT) {
    assert.deepEqual(validaDisegno(disegno), disegno, nome);
    assert.deepEqual(contenutiMancanti(disegno), [], nome);
    for (const e of disegno.elementi) assert.ok(e.x + e.larghezza <= 100, `${nome}: ${e.id}`);
  }
});

test("validazione: tiene solo quello che è previsto", () => {
  const pulito = validaDisegno({
    orientamento: "diagonale", sfondo: "red;}", bordo: "doppio", coloreBordo: "#ABCDEF", campi: [], altro: 1,
    elementi: [
      { id: "a", tipo: "testo", testo: "Ciao\r\nmondo", x: 95, y: -4, larghezza: 80, dimensione: 5000, colore: "url(x)", carattere: "Comic Sans" },
      { id: "a", tipo: "immagine", fileId: "../../etc/passwd", x: 0, y: 90, larghezza: 10, altezza: 50 },
      { id: "b", tipo: "script", testo: "x" },
      null,
    ],
  });
  assert.deepEqual([pulito.orientamento, pulito.sfondo, pulito.coloreBordo, "altro" in pulito], ["orizzontale", "#ffffff", "#abcdef", false]);
  assert.equal(pulito.elementi.length, 2);
  const [testo, foto] = pulito.elementi as [Extract<Elemento, { tipo: "testo" }>, Extract<Elemento, { tipo: "immagine" }>];
  assert.deepEqual([testo.testo, testo.x, testo.y, testo.larghezza, testo.dimensione, testo.colore, testo.carattere], ["Ciao\nmondo", 95, 0, 5, 96, "#12302c", "testo"]);
  assert.deepEqual([foto.fileId, foto.altezza], [null, 10]);
  assert.notEqual(foto.id, testo.id);
  for (const no of [null, [], "x", { elementi: [] }]) assert.throws(() => validaDisegno(no), /non valido/);
  assert.throws(() => validaDisegno({ campi: [], elementi: Array(61).fill({ tipo: "linea" }) }), /Al massimo 60/);
});

test("campi: solo quelli esistenti; le righe di soli campi vuoti spariscono", () => {
  const con = (testo: string, campi: unknown[] = []) => validaDisegno({ campi, elementi: [{ tipo: "testo", testo }] });
  assert.throws(() => con("Voto {{voto}}"), /\{\{voto\}\} non esiste/);
  assert.throws(() => con("{{constructor}}"), /non esiste/);
  const voto = { chiave: "voto", etichetta: "Voto", valore: "", compilazione: "emissione", obbligatorio: true };
  assert.equal(con("Voto {{voto}}", [voto]).campi.length, 1);
  assert.throws(() => con("", [voto, voto]), /non valido/);
  assert.throws(() => con("", [{ ...voto, chiave: "nome_allievo" }]), /non valido/, "non si sostituisce un campo di Aula");
  assert.throws(() => con("", [{ ...voto, etichetta: " " }]), /Dai un nome/);

  assert.deepEqual(componiTesto("Corso {{ a }}\nRif. {{b}}\nTesto fisso\n{{a}} e {{b}}", { a: "X", b: "" }), ["Corso X", "Testo fisso", "X e "]);
  assert.deepEqual(componiTesto("{{a}}", { a: "{{b}} <b>$&</b>", b: "no" }), ["{{b}} <b>$&</b>"], "un valore non viene interpretato");
  assert.equal(chiaveCampo("Settore ATECO (n°)", []), "settore_ateco_n");
  assert.equal(chiaveCampo("Città", ["citta"]), "citta_2");
  assert.equal(chiaveCampo("Ore", []), "ore_2");
  assert.equal(chiaveCampo("123", []), "campo");
  assert.equal(valoriEsempio(con("{{voto}}", [voto]))["voto"], "[Voto]");
});

// --- Layout di default e scelta del corso ---

test("più layout di default, uno principale; il corso sceglie", async () => {
  assert.equal(await layoutDelCorso(CORSO, db), null, "senza layout resta l'aspetto classico");
  const [a, b, bozza] = [await nuovo(null, "A"), await nuovo(null, "B"), await nuovo(null, "Bozza")];
  assert.deepEqual(await layoutPerCorso(CORSO, db), [], "un layout non dichiarato di default non si può scegliere");
  await assert.rejects(scegliLayoutCorso(CORSO, bozza, ADMIN, db), /non è disponibile/);

  await dichiaraLayout(a, "principale", ADMIN, db);
  await dichiaraLayout(b, "predefinito", ADMIN, db);
  assert.deepEqual((await layoutPerCorso(CORSO, db)).map((l) => l.nome), ["A", "B"]);
  assert.deepEqual([(await layoutDelCorso(CORSO, db))!.id, (await layoutDelCorso(CORSO, db))!.scelto], [a, false]);
  await scegliLayoutCorso(CORSO, b, ADMIN, db);
  assert.deepEqual([(await layoutDelCorso(CORSO, db))!.id, (await layoutDelCorso(CORSO, db))!.scelto], [b, true]);

  await dichiaraLayout(b, "principale", ADMIN, db);
  assert.deepEqual([(await leggiLayout(a, db))!.principale, (await leggiLayout(a, db))!.predefinito], [false, true], "il principale è uno solo");
  await dichiaraLayout(b, "bozza", ADMIN, db);
  assert.equal((await layoutDelCorso(CORSO, db))!.id, b, "chi lo aveva scelto lo tiene");
  assert.equal(await layoutDelCorso("CRS-DEMO-002", db), null);
  await assert.rejects(eliminaLayout(a, ADMIN, db), /di default/);
  await assert.rejects(eliminaLayout(b, ADMIN, db), /Lo usano ancora/);
  await scegliLayoutCorso(CORSO, null, ADMIN, db);
  await eliminaLayout(b, ADMIN, db);
  assert.equal(await leggiLayout(b, db), null);
});

test("un layout in uso o di default non può perdere i contenuti obbligatori", async () => {
  const senzaCodice = { ...CLASSICO, elementi: CLASSICO.elementi.filter((e) => e.id !== "verifica") };
  const id = await nuovo(CORSO, "Del corso", senzaCodice);
  await assert.rejects(scegliLayoutCorso(CORSO, id, ADMIN, db), /numero dell'attestato, codice di verifica/);
  await salvaLayout(id, { nome: "Del corso", disegno: CLASSICO }, ADMIN, db);
  await scegliLayoutCorso(CORSO, id, ADMIN, db);
  await assert.rejects(salvaLayout(id, { nome: "Del corso", disegno: senzaCodice }, ADMIN, db), /in uso/);
  await assert.rejects(dichiaraLayout(id, "predefinito", ADMIN, db), /non trovato/, "quello di un corso non diventa di default");
  await assert.rejects(scegliLayoutCorso("CRS-DEMO-002", id, ADMIN, db), /non è disponibile/, "vale solo per il suo corso");

  const copia = await duplicaCorso(CORSO, ADMIN, db);
  const usato = (await layoutDelCorso(copia, db))!;
  assert.notEqual(usato.id, id, "il corso duplicato ha la sua copia");
  assert.deepEqual([usato.nome, (await leggiLayout(usato.id, db))!.corso_id], ["Del corso", copia]);
  await scegliLayoutCorso(CORSO, null, ADMIN, db);
});

// --- Loghi ed emissione ---

test("immagini: solo quelle della piattaforma o del corso", async () => {
  const altrui = await carica("CRS-DEMO-002");
  await assert.rejects(nuovo(CORSO, "X", conImmagine(altrui)), /non è disponibile/);
  await assert.rejects(nuovo(null, "X", conImmagine(altrui)), /non è disponibile/);
  await assert.rejects(nuovo(CORSO, "X", conImmagine(await carica(CORSO, "materiale"))), /non è disponibile/);
  const piattaforma = await carica(null);
  await nuovo(CORSO, "Con logo dell'ente", conImmagine(piattaforma));
  // Partire dal layout di un altro corso permette di riusarne le immagini.
  const origine = await leggiLayout(await nuovo("CRS-DEMO-002", "Origine", conImmagine(altrui)), db);
  await creaLayout({ corsoId: CORSO, nome: "Copia", disegno: origine!.disegno, origine }, ADMIN, db);
});

test("attestato emesso: conserva layout, valori e immagini", async () => {
  const [logo, inutile] = [await carica(CORSO), await carica(CORSO)];
  const campi = [
    { chiave: "settore", etichetta: "Settore", valore: "Servizi", compilazione: "fisso", obbligatorio: false },
    { chiave: "voto", etichetta: "Voto finale", valore: "", compilazione: "emissione", obbligatorio: true },
    { chiave: "note", etichetta: "Note", valore: "Nessuna", compilazione: "emissione", obbligatorio: false },
  ];
  const disegno = conImmagine(logo, conImmagine(inutile, validaDisegno({ ...CLASSICO, campi })));
  const id = await nuovo(CORSO, "Con campi", disegno);
  assert.deepEqual(await salvaLayout(id, { nome: "Con campi", disegno: { ...disegno, elementi: disegno.elementi.filter((e) => e.tipo !== "immagine" || e.fileId !== inutile) } }, ADMIN, db), [`percorso-${inutile}`]);
  assert.equal(await esiste(inutile), false);

  await scegliLayoutCorso(CORSO, id, ADMIN, db);
  await assert.rejects(emettiAttestato(ED, CARLA, ADMIN, db), /Compila il campo "Voto finale"/);
  const attestato = await emettiAttestato(ED, CARLA, ADMIN, db, { voto: " 28/30 ", settore: "Manomesso", ignoto: "x" });
  const emesso = (await leggiAttestato(attestato, db))!.layout!;
  assert.deepEqual(emesso.disegno.campi.map((c) => [c.chiave, c.valore]), [["settore", "Servizi"], ["voto", "28/30"], ["note", "Nessuna"]]);

  assert.deepEqual(await salvaLayout(id, { nome: "Rifatto", disegno: MODELLI_LAYOUT[2]!.disegno }, ADMIN, db), [], "il logo serve ancora all'attestato");
  assert.equal(await esiste(logo), true);
  assert.deepEqual((await leggiAttestato(attestato, db))!.layout, emesso, "l'attestato emesso non cambia");

  await revocaAttestato(attestato, "Prova conclusa", ADMIN, db);
  await scegliLayoutCorso(CORSO, null, ADMIN, db);
  const classico = await emettiAttestato(ED, CARLA, ADMIN, db);
  assert.equal((await leggiAttestato(classico, db))!.layout, null);
});
