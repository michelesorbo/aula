import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { impostaCopertina, leggiCopertina, tipoImmagine } from "../src/didattica/copertine.ts";
import { aggiornaCorso, duplicaCorso, leggiCorso } from "../src/didattica/corsi.ts";
import { catalogo } from "../src/vendite/catalogo.ts";

const ADMIN = "AMM-DEMO";
const CORSO = "CRS-DEMO-001";
let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

async function carica(corsoId: string, uso = "copertina"): Promise<string> {
  const id = randomUUID();
  await db.query("INSERT INTO file_caricati (id, nome, tipo, dimensione, percorso, corso_id, caricato_da, uso) VALUES ($1, 'foto.jpg', 'image/jpeg', 10, $2, $3, $4, $5)", [
    id, `percorso-${id}`, corsoId, ADMIN, uso,
  ]);
  return id;
}
const esiste = async (id: string) => (await db.query("SELECT 1 FROM file_caricati WHERE id = $1", [id])).length === 1;

test("tipo dell'immagine: conta il contenuto", () => {
  const byte = (...b: number[]) => Uint8Array.from(b);
  assert.equal(tipoImmagine(byte(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0)), "image/png");
  assert.equal(tipoImmagine(byte(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg");
  assert.equal(tipoImmagine(new TextEncoder().encode("RIFF1234WEBP")), "image/webp");
  for (const altro of ["RIFF1234WAVE", "<svg xmlns=''>", "<html>", "GIF89a", ""]) assert.equal(tipoImmagine(new TextEncoder().encode(altro)), null, altro);
});

test("cambiare e togliere: il file vecchio si elimina, il catalogo mostra quello nuovo", async () => {
  const [a, b] = [await carica(CORSO), await carica(CORSO)];
  assert.equal(await impostaCopertina(CORSO, a, ADMIN, db), null);
  assert.equal((await catalogo(db, CORSO))[0]!.copertina_id, a);
  assert.equal(await impostaCopertina(CORSO, a, ADMIN, db), null, "ripetere non elimina l'immagine in uso");
  assert.equal(await impostaCopertina(CORSO, b, ADMIN, db), `percorso-${a}`);
  assert.deepEqual([await esiste(a), await esiste(b)], [false, true]);
  assert.equal(await impostaCopertina(CORSO, null, ADMIN, db), `percorso-${b}`);
  assert.deepEqual([(await leggiCorso(CORSO, db))!.copertina_id, await leggiCopertina(b, db)], [null, null]);
});

test("non si usa come copertina un materiale o l'immagine di un altro corso", async () => {
  await assert.rejects(impostaCopertina(CORSO, await carica(CORSO, "materiale"), ADMIN, db), /non trovata/);
  await assert.rejects(impostaCopertina(CORSO, await carica("CRS-DEMO-002"), ADMIN, db), /non trovata/);
  assert.equal((await leggiCorso(CORSO, db))!.copertina_id, null);
});

test("salvare il corso non tocca la copertina; la copia la condivide senza perderla", async () => {
  const a = await carica(CORSO);
  await impostaCopertina(CORSO, a, ADMIN, db);
  const { id: _id, copertina_id: _c, ...dati } = (await leggiCorso(CORSO, db))!;
  await aggiornaCorso(CORSO, { ...dati, titolo: "Titolo nuovo" }, ADMIN, db, { amministratore: true });
  assert.equal((await leggiCorso(CORSO, db))!.copertina_id, a);

  const copia = await duplicaCorso(CORSO, ADMIN, db);
  assert.equal((await leggiCorso(copia, db))!.copertina_id, a);
  assert.equal((await leggiCopertina(a, db))!.bozza, false, "basta un corso visibile");
  assert.equal(await impostaCopertina(CORSO, null, ADMIN, db), null, "la copia la usa ancora");
  assert.deepEqual([await esiste(a), (await leggiCopertina(a, db))!.bozza], [true, true]);
  assert.equal(await impostaCopertina(copia, null, ADMIN, db), `percorso-${a}`);
});
