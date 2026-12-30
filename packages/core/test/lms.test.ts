import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { emettiAttestato, inviaGradimento, requisitiAttestato, revocaAttestato, risultatiGradimento, verificaAttestato } from "../src/attestati/attestati.ts";
import { bloccoInHtml, fileUsati, haAlternativa, sottotitoliInVtt, testoInHtml, validaBlocchi, videoIncorporabile } from "../src/didattica/blocchi.ts";
import { creaCorso, creaLezione, duplicaCorso, eliminaLezione, leggiCorso, leggiQuiz, salvaLezione, salvaQuiz, sposta, strutturaCorso } from "../src/didattica/corsi.ts";
import { avvisiVerificaFinale, correggi, domandaPubblica, domandeDaTesto, ESEMPIO_TESTO_DOMANDE, type Domanda } from "../src/didattica/domande.ts";
import { avviaLezione, completaLezione, consegnaCompito, percorsoAllievo, secondiStudio, segnalaAttivita, valutaConsegna } from "../src/didattica/progressi.ts";
import { avviaTentativo, correggiTentativo, inviaTentativo, leggiTentativo, salvaRisposte } from "../src/didattica/quiz.ts";
import { generaReportFrequenza } from "../src/frequenza/report.ts";
import { autentica, cambiaStatoUtente, codiceFiscaleValido, creaInvito, creaUtente, importaAllievi, trovaUtente, usaInvito } from "../src/identita/utenti.ts";
import { creaCsv, leggiCsv } from "../src/registro.ts";
import { estraiZip } from "../src/scorm/archivio.ts";
import { generaPacchettoScorm } from "../src/scorm/genera.ts";
import { leggiManifest } from "../src/scorm/manifest.ts";

const ED = "EDZ-DEMO-001-A";
const ADA = "ALL-0001";
const BRUNO = "ALL-0002";
const L = (n: number) => `30000000-0000-4000-8000-00000000000${n}`;
const Q_ESERCIZIO = "20000000-0000-4000-8000-000000000001";
const Q_FINALE = "20000000-0000-4000-8000-000000000002";

let db: Db;
let cartella: string;
before(async () => {
  db = await creaDbDemo();
  cartella = await mkdtemp(path.join(tmpdir(), "aula-lms-"));
});
after(async () => {
  await db.chiudi();
  await rm(cartella, { recursive: true, force: true });
});

// --- Identità ---

test("utenti: i trigger creano un account per ogni allievo e docente", async () => {
  const righe = await db.query<{ ruolo: string; n: number }>("SELECT ruolo, count(*)::int AS n FROM utenti GROUP BY ruolo ORDER BY ruolo");
  assert.deepEqual(righe, [
    { ruolo: "allievo", n: 4 }, { ruolo: "amministratore", n: 1 }, { ruolo: "docente", n: 2 }, { ruolo: "ispettore", n: 1 },
  ]);
});

test("invito monouso, accesso con password, sospensione", async () => {
  const id = await creaUtente("allievo", { nome: "Nina  Nuova", email: " Nina.Nuova@Example.test " }, "AMM-DEMO", db);
  assert.equal(id, "ALL-0005");
  const vecchio = await creaInvito(id, "AMM-DEMO", db);
  const token = await creaInvito(id, "AMM-DEMO", db);
  const password = "una frase di prova lunga";
  await assert.rejects(usaInvito(vecchio, password, db), /non è più valido/);
  await assert.rejects(usaInvito(token, "corta", db), /almeno 12/);
  await usaInvito(token, password, db);
  await assert.rejects(usaInvito(token, password, db), /non è più valido/);

  assert.equal((await autentica("NINA.nuova@example.test", password, "10.0.0.1", db)).id, id);
  await assert.rejects(autentica("nina.nuova@example.test", "sbagliata-sbagliata", "10.0.0.1", db), /non corrette/);
  await assert.rejects(autentica("inesistente@example.test", password, "10.0.0.1", db), /non corrette/);

  const prima = await trovaUtente(id, db);
  await cambiaStatoUtente(id, "sospeso", "AMM-DEMO", db);
  assert.equal((await trovaUtente(id, db))!.versione_sessione, prima!.versione_sessione + 1);
  await assert.rejects(autentica("nina.nuova@example.test", password, "10.0.0.1", db), /non corrette/);
  await assert.rejects(cambiaStatoUtente("AMM-DEMO", "sospeso", "AMM-DEMO", db), /tuo stesso account/);
});

test("accesso: blocco dopo cinque errori dallo stesso indirizzo, non per chi è altrove", async () => {
  for (let i = 0; i < 5; i++) await assert.rejects(autentica("segreteria@example.test", "x", "10.0.0.2", db), /non corrette/);
  await assert.rejects(autentica("segreteria@example.test", "x", "10.0.0.2", db), /Troppi tentativi/);
  // Sbagliare apposta non chiude fuori la persona vera.
  await assert.rejects(autentica("segreteria@example.test", "x", "10.0.0.3", db), /non corrette/);
});

test("accesso: molte password insieme non superano il limite, e quella giusta non passa dopo", async () => {
  const id = await creaUtente("allievo", { nome: "Raffica Prova", email: "raffica@example.test" }, "AMM-DEMO", db);
  const password = "una frase lunga di prova";
  await usaInvito(await creaInvito(id, "AMM-DEMO", db), password, db);
  const prove = Array.from({ length: 12 }, (_, n) => autentica("raffica@example.test", n === 11 ? password : `sbagliata-${n}`, "10.9.0.1", db).then(() => "entra", (e: Error) => e.message));
  const esiti = await Promise.all(prove);
  assert.equal(esiti.filter((e) => /non corrette/.test(e)).length, 5);
  assert.equal(esiti.filter((e) => /Troppi tentativi/.test(e)).length, 7);
  assert.equal((await autentica("raffica@example.test", password, "10.9.0.2", db)).id, id, "da un altro posto si entra");
});

test("link per la password: uno inventato si rifiuta senza calcolare nulla", async () => {
  const inizio = performance.now();
  await Promise.all(Array.from({ length: 200 }, (_, n) => assert.rejects(usaInvito(`inventato-${n}`, "una frase lunga di prova", db), /non è più valido/)));
  // Duecento calcoli della password durerebbero decine di secondi.
  assert.ok(performance.now() - inizio < 5000);
});

test("codice fiscale: carattere di controllo", () => {
  assert.equal(codiceFiscaleValido("RSSMRA85T10A562S"), true); // esempio pubblico dell'Agenzia delle Entrate
  assert.equal(codiceFiscaleValido("RSSMRA85T10A562X"), false);
  assert.equal(codiceFiscaleValido("CORTO"), false);
});

test("CSV: importazione con errori per riga, esportazione senza formule", async () => {
  const righe = leggiCsv('Nome;Cognome;Email\r\nPia;"Pro;va";pia@example.test\r\nUgo;Rotto;non-email\r\nAda;Finta;ada.finta@example.test\r\n');
  assert.equal(righe[0]!["cognome"], "Pro;va");
  const esito = await importaAllievi(righe, "EDZ-DEMO-002-A", "AMM-DEMO", db);
  assert.equal(esito.creati.length, 1);
  assert.equal(esito.iscritti, 2);
  assert.deepEqual(esito.errori.map((e) => e.riga), [3]);
  assert.match(creaCsv(["a"], [["=1+1"], ['x"y'], [-5]]), /\r\n'=1\+1\r\n"x""y"\r\n-5\r\n/);
});

// --- Contenuti ---

test("testo delle lezioni: formattazione minima, HTML neutralizzato", () => {
  assert.equal(testoInHtml("**a** *b*\n- uno\n- due"), "<p><strong>a</strong> <em>b</em></p><ul><li>uno</li><li>due</li></ul>");
  assert.equal(testoInHtml('<img src=x onerror="alert(1)">'), "<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>");
  assert.doesNotMatch(testoInHtml("[x](javascript:alert(1))"), /<a /);
  assert.match(testoInHtml('[x](https://a.test/"onclick=1)'), /href="https:\/\/a\.test\/&quot;onclick=1"/);
  assert.equal(videoIncorporabile("https://www.youtube.com/watch?v=abcdefghijk"), "https://www.youtube-nocookie.com/embed/abcdefghijk");
  assert.equal(videoIncorporabile("https://evil.test/youtube.com/watch?v=abcdefghijk"), null);
});

test("blocchi: campi sconosciuti e indirizzi non ammessi scartati", () => {
  const [immagine, resto] = validaBlocchi([{ tipo: "immagine", url: "javascript:alert(1)", descrizione: "x", extra: 1 }, { tipo: "script" }]);
  assert.equal(resto, undefined);
  assert.deepEqual({ ...immagine, id: "" }, { id: "", tipo: "immagine", url: "", descrizione: "x", didascalia: "" });
  assert.equal(bloccoInHtml(immagine!), "");
});

test("video e audio: sottotitoli e trascrizione per chi non sente", () => {
  const [film, testi] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
  const [video, audio, esterno, vecchio] = validaBlocchi([
    { tipo: "video", url: `/file/${film}`, titolo: 'Il "corso"', sottotitoli: `/file/${testi}`, trascrizione: "Ciao <b>" },
    { tipo: "audio", url: `/file/${film}`, titolo: "" },
    { tipo: "video", url: "https://youtu.be/abcdefghijk", sottotitoli: "https://altrove.test/x.vtt" },
    { tipo: "video", url: `/file/${film}` },
  ]);
  const html = bloccoInHtml(video!);
  assert.match(html, /<video controls preload="metadata" aria-label="Il &quot;corso&quot;" src="\/file\/1{8}/);
  assert.match(html, /<track kind="captions" srclang="it" label="Italiano" src="\/file\/2{8}[^"]*" default><\/video>/);
  assert.match(html, /<summary>Trascrizione<\/summary><p>Ciao &lt;b&gt;<\/p>/);
  assert.match(bloccoInHtml(audio!), /<audio controls preload="metadata" aria-label="Audio"/);
  assert.deepEqual(fileUsati([video!, audio!]), [film, testi]);
  assert.equal(esterno!.tipo === "video" && esterno!.sottotitoli, "", "i sottotitoli sono solo file caricati");
  assert.deepEqual([video!, audio!, esterno!, vecchio!].map(haAlternativa), [true, false, true, false]);
  // Una lezione salvata prima che i sottotitoli esistessero si mostra come sempre.
  assert.doesNotMatch(bloccoInHtml({ id: "a", tipo: "video", url: `/file/${film}`, titolo: "" }), /track|details/);
});

test("sottotitoli: da .srt a .vtt", () => {
  assert.equal(sottotitoliInVtt("\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nCiao, a tutti\r\n"), "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nCiao, a tutti\n");
  assert.equal(sottotitoliInVtt("WEBVTT\n\n00:01.000 --> 00:02.000\nCiao"), "WEBVTT\n\n00:01.000 --> 00:02.000\nCiao\n");
  assert.throws(() => sottotitoliInVtt("un testo qualsiasi"), /Non sembra un file di sottotitoli/);
});

// --- Domande ---

const domanda = (d: Partial<Domanda>) => ({ id: "d", testo: "t", spiegazione: "", punti: 1, ...d }) as Domanda;

test("correzione dei tipi di domanda", () => {
  const multipla = domanda({ tipo: "scelta_multipla", dati: { opzioni: [{ id: "a", testo: "" }, { id: "b", testo: "" }, { id: "c", testo: "" }], corrette: ["a", "b"] } });
  assert.equal(correggi(multipla, ["a", "b"]), 1);
  assert.equal(correggi(multipla, ["a"]), 0.5);
  assert.equal(correggi(multipla, ["a", "b", "c"]), 0.5);
  assert.equal(correggi(multipla, ["a", "a", "a"]), 0.5);
  const completamento = domanda({ tipo: "completamento", dati: { accettate: ["L’unità"] } });
  assert.equal(correggi(completamento, "  l'UNITÀ "), 1);
  const numerica = domanda({ tipo: "numerica", dati: { valore: 3.5, tolleranza: 0.1 } });
  assert.deepEqual([correggi(numerica, "3,6"), correggi(numerica, "3.7"), correggi(numerica, "")], [1, 0, 0]);
  const aperta = domanda({ tipo: "aperta", dati: { traccia: "segreta" } });
  assert.deepEqual([correggi(aperta, "testo"), correggi(aperta, " ")], [null, 0]);
});

test("domanda pubblica: nessuna soluzione arriva al browser", async () => {
  for (const quizId of [Q_ESERCIZIO, Q_FINALE]) {
    for (const d of (await leggiQuiz(quizId, db))!.domande) {
      const testo = JSON.stringify(domandaPubblica(d));
      assert.doesNotMatch(testo, /corrett|accettate|tolleranza|traccia|valore|idDestra|spiegazione/);
    }
  }
});

test("domande incollate da testo", () => {
  const { domande, errori } = domandeDaTesto(`${ESEMPIO_TESTO_DOMANDE}\n\nQuanto fa 2+2?\n= 4\n\nRacconta.\n\nSenza corretta\n- a\n- b`);
  assert.deepEqual(domande.map((d) => d.tipo), ["scelta_singola", "scelta_multipla", "vero_falso", "completamento", "numerica", "aperta"]);
  assert.deepEqual(errori, ["Domanda 7: indica la risposta corretta."]);
  assert.equal(avvisiVerificaFinale({ soglia: 60, domande_estratte: null }, domande).length, 2);
});

// --- Percorso e quiz ---

test("quiz: avvio, ripresa, invio, completamento", async () => {
  const id = await avviaTentativo(Q_ESERCIZIO, ADA, ED, db);
  assert.equal(await avviaTentativo(Q_ESERCIZIO, ADA, ED, db), id);
  const t = (await leggiTentativo(id, db))!;
  const risposte = { [t.domande[0]!.id]: "k3f9", [t.domande[1]!.id]: false, [t.domande[2]!.id]: { s1x: "t9q", s2x: "b4m", s3x: "t9q" } };
  assert.equal(await salvaRisposte(id, BRUNO, risposte, db), false);
  assert.equal(await inviaTentativo(id, ADA, risposte, db), "superato");
  assert.equal((await leggiTentativo(id, db))!.punteggio, 83.3);
  // Un secondo invio non cambia nulla.
  assert.equal(await inviaTentativo(id, ADA, {}, db), "superato");
  const percorso = await percorsoAllievo("CRS-DEMO-001", ED, ADA, db);
  assert.deepEqual(percorso.moduli.flatMap((m) => m.lezioni.map((l) => l.stato)), ["completata", "completata", "completata", "in_valutazione", "da_iniziare"]);
  assert.equal(percorso.percentuale, 75);
});

test("verifica finale: risposta aperta corretta dal docente, tempo scaduto, tentativi", async () => {
  const id = await avviaTentativo(Q_FINALE, ADA, ED, db);
  const t = (await leggiTentativo(id, db))!;
  const per = (tipo: string) => t.domande.find((d) => d.tipo === tipo)!.id;
  const risposte = {
    [per("scelta_multipla")]: ["u5r", "c2k", "e1y"], [per("completamento")]: "Fattore", [per("ordinamento")]: ["w7a", "d3v", "m6b"],
    [per("numerica")]: "12", [per("aperta")]: "Una finta email del corriere con link strano e urgenza.",
  };
  await salvaRisposte(id, ADA, risposte, db);
  // Oltre il tempo valgono le risposte già salvate, non quelle nuove.
  const tardi = new Date(t.scade_il!.getTime() + 120_000);
  assert.equal(await inviaTentativo(id, ADA, {}, db, tardi), "da_correggere");
  await assert.rejects(avviaTentativo(Q_FINALE, ADA, ED, db), /sta ancora correggendo/);
  await assert.rejects(correggiTentativo(id, {}, "DOC-0001", db), /tutte le risposte aperte/);
  const esito = await correggiTentativo(id, { [per("aperta")]: { percentuale: 50, commento: "Bene" } }, "DOC-0001", db);
  assert.equal(esito.stato, "superato");
  assert.equal((await leggiTentativo(id, db))!.punteggio, 87.5);
  await assert.rejects(avviaTentativo(Q_FINALE, ADA, ED, db), /già superato/);

  for (let i = 0; i < 3; i++) await inviaTentativo(await avviaTentativo(Q_FINALE, BRUNO, ED, db), BRUNO, {}, db);
  await assert.rejects(avviaTentativo(Q_FINALE, BRUNO, ED, db), /tutti i tentativi/);
  const [{ n }] = (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM eventi_fruizione WHERE tipo = 'test_svolto' AND allievo_id = $1 AND lezione_id = $2", [BRUNO, L(5)])) as [{ n: number }];
  assert.equal(n, 1);
});

test("tempo di studio: solo segnali ravvicinati, e finisce nel report", async () => {
  const k = { lezioneId: L(1), allievoId: BRUNO, edizioneId: ED };
  assert.equal(await segnalaAttivita(k, "attivita_lezione", db), false); // lezione non avviata
  await avviaLezione(k, db);
  assert.equal(await segnalaAttivita(k, "attivita_lezione", db), true);
  assert.equal(await segnalaAttivita(k, "attivita_lezione", db), false); // troppo vicino
  // Cinque segnali al minuto, poi un buco di 20 minuti: il buco non conta.
  await db.query(
    `INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo, avvenuto_il)
     SELECT $1, $2, $3, 'attivita_lezione', timestamptz '2026-12-08 10:00+01' + make_interval(mins => m) FROM unnest(ARRAY[0, 1, 2, 3, 4, 24, 25]) AS m`,
    [BRUNO, ED, L(1)],
  );
  assert.equal(await secondiStudio(k, db), 5 * 60);
  const righe = (await generaReportFrequenza(ED, BRUNO, db)).filter((r) => r.attivita === "Che cos'è il phishing");
  assert.deepEqual(righe.map((r) => `${r.fasciaOraria} ${r.durataMinuti} ${r.modalita}`), ["10:00-10:04 4 asincrona", "10:24-10:25 1 asincrona"]);
  await completaLezione(k, db);
});

test("tempo minimo: la lezione non si completa prima", async () => {
  const [l] = await db.query<{ id: string }>("SELECT id FROM lezioni WHERE titolo = 'Dare e avere'");
  const k = { lezioneId: l!.id, allievoId: "ALL-0004", edizioneId: "EDZ-DEMO-003-A" };
  await avviaLezione(k, db);
  await assert.rejects(completaLezione(k, db), /ancora circa 5 minuti/);
});

test("compito: da rifare, nuova consegna, approvato", async () => {
  const k = { lezioneId: L(4), allievoId: ADA, edizioneId: ED };
  await assert.rejects(consegnaCompito(k, { testo: "ancora", fileId: null }, db), /già consegnato/);
  const ultima = async () => (await db.query<{ id: string }>("SELECT id FROM consegne WHERE allievo_id = $1 ORDER BY inviata_il DESC LIMIT 1", [ADA]))[0]!.id;
  await valutaConsegna(await ultima(), { esito: "da_rifare", voto: null, commento: "Manca il terzo account" }, "DOC-0001", db);
  await consegnaCompito(k, { testo: "Ecco il terzo", fileId: null }, db);
  await valutaConsegna(await ultima(), { esito: "approvata", voto: 80, commento: "" }, "DOC-0001", db);
  const lezione = (await percorsoAllievo("CRS-DEMO-001", ED, ADA, db)).moduli[1]!.lezioni.find((x) => x.id === L(4))!;
  assert.deepEqual([lezione.stato, lezione.voto], ["completata", 80]);
});

// --- Progettazione ---

test("progettazione: corso, lezioni, riordino, duplicazione, eliminazione protetta", async () => {
  const modello = (await leggiCorso("CRS-DEMO-002", db))!;
  const corsoId = await creaCorso({ ...modello, titolo: "Corso di prova", stato: "bozza" }, "DOC-0002", db);
  const modulo = (await strutturaCorso(corsoId, db))[0]!;
  const uno = await creaLezione({ moduloId: modulo.id, corsoId, tipo: "contenuto", titolo: "Uno" }, db);
  const due = await creaLezione({ moduloId: modulo.id, corsoId, tipo: "quiz", titolo: "Due" }, db);
  await salvaLezione(uno, { titolo: "Uno", pubblicata: true, obbligatoria: true, durata_minuti: 9999, minuti_minimi: 0, blocchi: [{ tipo: "testo", testo: "ciao" }] }, db);
  await sposta("lezioni", due, "su", db);
  assert.deepEqual((await strutturaCorso(corsoId, db))[0]!.lezioni.map((l) => [l.titolo, l.durata_minuti]), [["Due", 10], ["Uno", 600]]);

  const quizId = (await strutturaCorso(corsoId, db))[0]!.lezioni[0]!.quiz_id!;
  const impostazioni = (await leggiQuiz(quizId, db))!;
  await assert.rejects(salvaQuiz(quizId, impostazioni, [{ tipo: "scelta_singola", testo: "?", dati: { opzioni: [] } }], db), /Domanda 1: servono almeno due/);
  await salvaQuiz(quizId, impostazioni, domandeDaTesto(ESEMPIO_TESTO_DOMANDE).domande, db);

  const copia = await duplicaCorso(corsoId, "DOC-0002", db);
  const struttura = await strutturaCorso(copia, db);
  assert.deepEqual(struttura[0]!.lezioni.map((l) => l.titolo), ["Due", "Uno"]);
  assert.equal((await leggiQuiz(struttura[0]!.lezioni[0]!.quiz_id!, db))!.domande.length, 4);
  assert.equal((await leggiCorso(copia, db))!.stato, "bozza");

  await eliminaLezione(due, db);
  assert.equal(await leggiQuiz(quizId, db), null);
  await assert.rejects(eliminaLezione(L(1), db), /prova di fruizione/);
});

// --- SCORM ---

for (const versione of ["1.2", "2004"] as const) {
  test(`generatore SCORM ${versione}: il pacchetto si rilegge con gli stessi controlli dei pacchetti esterni`, async () => {
    const immagine = "50000000-0000-4000-8000-000000000001";
    const { zip, domandeEscluse } = await generaPacchettoScorm({
      identificativo: "PKG-PROVA", titolo: 'Titolo con <tag> & "virgolette"', versione, soglia: 70,
      pagine: [
        { tipo: "contenuto", titolo: "Pagina", blocchi: validaBlocchi([{ tipo: "immagine", url: `/file/${immagine}`, descrizione: "alt" }]) },
        { tipo: "quiz", titolo: "Quiz", istruzioni: "", domande: (await leggiQuiz(Q_FINALE, db))!.domande },
      ],
      file: [{ id: immagine, nome: "Foto.PNG", contenuto: Buffer.from("finta") }, { id: "altro", nome: "x.png", contenuto: Buffer.from("non usato") }],
    });
    assert.equal(domandeEscluse, 1);
    const percorso = path.join(cartella, `${versione}.zip`);
    await writeFile(percorso, zip);
    const manifest = await leggiManifest(percorso);
    assert.equal(manifest.versione, versione);
    assert.equal(manifest.titolo, 'Titolo con <tag> & "virgolette"');
    assert.deepEqual(manifest.sco.map((s) => s.href), ["index.html"]);
    const destinazione = path.join(cartella, versione);
    const file = await estraiZip(percorso, destinazione);
    assert.deepEqual(file.sort(), ["aula.css", "aula.js", "contenuto.js", "imsmanifest.xml", "index.html", `media/${immagine}.png`]);
    const contenuto = await readFile(path.join(destinazione, "contenuto.js"), "utf8");
    assert.match(contenuto, new RegExp(`src=\\\\"media/${immagine}\\.png`));
  });
}

// --- Attestati e gradimento ---

test("attestato: solo con i requisiti, verificabile, revocabile", async () => {
  const mancanti = (await requisitiAttestato(ED, BRUNO, db)).filter((r) => !r.soddisfatto).map((r) => r.nome);
  assert.ok(mancanti.includes("Frequenza") && mancanti.includes("Verifica finale"));
  await assert.rejects(emettiAttestato(ED, BRUNO, "AMM-DEMO", db), /Requisiti mancanti/);

  const id = await emettiAttestato("EDZ-DEMO-001-0", "ALL-0003", "AMM-DEMO", db);
  assert.equal(id, `ATT-${new Date().getFullYear()}-000001`);
  await assert.rejects(emettiAttestato("EDZ-DEMO-001-0", "ALL-0003", "AMM-DEMO", db), /già emesso/);
  const [{ codice_verifica }] = (await db.query<{ codice_verifica: string }>("SELECT codice_verifica FROM attestati")) as [{ codice_verifica: string }];
  const trovato = (await verificaAttestato(` ${codice_verifica.toLowerCase()} `, db))!;
  assert.equal(trovato.dati.allievo.codiceFiscale, "SMPCRL00A00Z000X");
  assert.equal(trovato.dati.corso.ore, 24);
  assert.equal(await verificaAttestato("AAAA-AAAA-AAAA", db), null);
  await revocaAttestato(id, "Errore nei dati", "AMM-DEMO", db);
  assert.ok((await verificaAttestato(codice_verifica, db))!.revocato_il);
});

test("gradimento: anonimo, una volta sola, visibile da tre risposte", async () => {
  const voti = { chiarezza: 5, contenuti: 4, materiali: 4, organizzazione: 5, piattaforma: 5, assistenza: 4, utilita: 5, aspettative: 4 };
  await assert.rejects(inviaGradimento(ED, ADA, { ...voti, utilita: 9 }, "", db), /tutte le domande/);
  await inviaGradimento(ED, ADA, voti, "Bello", db);
  await assert.rejects(inviaGradimento(ED, ADA, voti, "", db), /già compilato/);
  assert.deepEqual(await risultatiGradimento(ED, db), { risposte: 1, medie: null, commenti: [] });
  const colonne = await db.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_name = 'risposte_gradimento'");
  assert.equal(colonne.some((c) => /allievo|utente/.test(c.column_name)), false);
});
