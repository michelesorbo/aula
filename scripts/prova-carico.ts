// Prova di carico di Aula, in container provvisori e con dati inventati: tre anni di
// corsi nel database, tanti allievi insieme, e alla fine il controllo che non si sia
// perso nulla. Serve Docker acceso.
//
//   npm run prova-carico                                   (200 allievi, 2 processori, 4 GB)
//   npm run prova-carico -- --allievi=400 --processori=4 --memoria=8
//   npm run prova-carico -- --processori=0                 (tutto il computer: per provarla sul server vero)
//   npm run prova-carico -- --senza-massimo                (non cerca quanti allievi regge al massimo)
//   npm run prova-carico -- --tieni                        (lascia i container accesi)
//
// Usa un progetto Docker con un nome casuale, password generate al momento e le porte
// 8481 e 8444: non tocca altri container né un'installazione vera. Si collega solo
// all'Aula che ha appena avviato. I risultati si leggono con docs/CARICO-E-SICUREZZA.md.
import { execFile, spawnSync } from "node:child_process";
import { createHmac, randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";

const RADICE = path.resolve(import.meta.dirname, "..");
const DOMINIO = "aula.localhost";
const [HTTP, HTTPS] = [8481, 8444];

const opzione = (nome: string, predefinito: number) => {
  const testo = process.argv.find((a) => a.startsWith(`--${nome}=`))?.split("=")[1];
  const valore = testo === undefined ? predefinito : Number(testo);
  if (!Number.isInteger(valore) || valore < 0) throw new Error(`--${nome} vuole un numero intero`);
  return valore;
};
const ALLIEVI = opzione("allievi", 200);
const PROCESSORI = opzione("processori", 2);
const MEMORIA_GB = opzione("memoria", 4);
const MINUTI = opzione("minuti", 3);
const SENZA_MASSIMO = process.argv.includes("--senza-massimo");
if (ALLIEVI < 10 || ALLIEVI > 1000) throw new Error("--allievi va da 10 a 1000");

/** Tempi accettabili, in millisecondi: 95 richieste su 100 devono stare sotto. */
const SOGLIE = { pagina: 1000, segnale: 500, consegna: 2000, accesso: 3000, "lavoro pesante": 10_000 } as const;
type Tipo = keyof typeof SOGLIE;

// --- Container -------------------------------------------------------------------

const progetto = `aula-carico-${randomBytes(3).toString("hex")}`;
const immagine = `${progetto}:prova`;
const segreti = { postgres: randomBytes(32).toString("hex"), sessione: randomBytes(32).toString("hex"), allievi: randomBytes(12).toString("hex") };
const cartella = await mkdtemp(path.join(tmpdir(), `${progetto}-`));
const variabili = path.join(cartella, "variabili");
const aggiunte = path.join(cartella, "carico.yml");
const COMPOSE = ["compose", "-p", progetto, "--env-file", variabili, "-f", path.join(RADICE, "docker-compose.produzione.yml"), "-f", aggiunte];
const SERVIZI = ["web", "postgres", "caddy", "worker"] as const;

// Le variabili della shell vincono sul file: a Docker arrivano solo le sue.
const ambiente = Object.fromEntries(Object.entries(process.env).filter(([nome]) => /^(PATH|HOME|TMPDIR|DOCKER_.*)$/.test(nome))) as NodeJS.ProcessEnv;
function docker(argomenti: string[], opzioni: { mostra?: boolean; tollera?: boolean; ingresso?: string } = {}): string {
  const uscita = opzioni.mostra ? "inherit" : "pipe";
  const esito = spawnSync("docker", argomenti, { cwd: RADICE, env: ambiente, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, input: opzioni.ingresso ?? "", stdio: ["pipe", uscita, uscita] });
  if (esito.error) throw esito.error;
  if (esito.status !== 0 && !opzioni.tollera) throw new Error(`docker ${argomenti[0]}: ${esito.stdout ?? ""}${esito.stderr ?? ""}`);
  return (esito.stdout ?? "").trim();
}
const compose = (...argomenti: string[]) => docker([...COMPOSE, ...argomenti]);
const PSQL = [...COMPOSE, "exec", "-T", "postgres", "psql", "-U", "aula", "-d", "aula", "-v", "ON_ERROR_STOP=1", "-qAt"];
const sql = (testo: string) => docker(PSQL, { ingresso: testo });

const passo = (titolo: string) => console.log(`\n== ${titolo}`);
const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const caso = (da: number, a: number) => da + Math.random() * (a - da);
const uno = <T>(voci: readonly T[]): T => voci[Math.floor(Math.random() * voci.length)]!;
async function attendi<T>(cosa: string, prova: () => T | Promise<T>, secondi = 120): Promise<NonNullable<T>> {
  const fine = Date.now() + secondi * 1000;
  while (Date.now() < fine) {
    try {
      const esito = await prova();
      if (esito) return esito;
    } catch {
      // non ancora pronto
    }
    await pausa(1000);
  }
  throw new Error(`Tempo scaduto: ${cosa}`);
}

// --- Misure ------------------------------------------------------------------------

type Misura = { tipo: Tipo; tempi: number[]; errori: Map<string, number> };
let misure = new Map<string, Misura>();
const problemi: string[] = [];

function annota(nome: string, tipo: Tipo, ms: number, errore: string | null) {
  const m = misure.get(nome) ?? { tipo, tempi: [], errori: new Map<string, number>() };
  misure.set(nome, m);
  m.tempi.push(ms);
  if (errore) m.errori.set(errore, (m.errori.get(errore) ?? 0) + 1);
}
const percentile = (ordinati: number[], p: number) => ordinati[Math.min(ordinati.length - 1, Math.floor(ordinati.length * p))] ?? 0;
const quantiErrori = (m: Misura) => [...m.errori.values()].reduce((s, n) => s + n, 0);
const secondi = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

/** Stampa la tabella di una fase. Ritorna false se qualcosa supera le soglie. */
function riepilogo(durataMs: number, { decide = true } = {}): boolean {
  let bene = true;
  const righe = [...misure].sort((a, b) => a[1].tipo.localeCompare(b[1].tipo) || a[0].localeCompare(b[0]));
  const totale = righe.reduce((s, [, m]) => s + m.tempi.length, 0);
  console.log(`  ${"".padEnd(34)}${"richieste".padStart(10)}${"metà".padStart(9)}${"95%".padStart(9)}${"massimo".padStart(9)}${"errori".padStart(8)}`);
  for (const [nome, m] of righe) {
    const t = [...m.tempi].sort((a, b) => a - b);
    const [p95, errori] = [percentile(t, 0.95), quantiErrori(m)];
    const lento = p95 > SOGLIE[m.tipo];
    console.log(`  ${nome.padEnd(34)}${String(t.length).padStart(10)}${secondi(percentile(t, 0.5)).padStart(9)}${secondi(p95).padStart(9)}${secondi(t.at(-1)!).padStart(9)}${String(errori).padStart(8)}${lento ? `   lento: oltre ${secondi(SOGLIE[m.tipo])}` : ""}`);
    for (const [errore, n] of m.errori) console.log(`      ${n} × ${errore}`);
    if (lento || errori > 0) {
      bene = false;
      if (decide) problemi.push(`${nome}: ${errori > 0 ? `${errori} errori` : `95% entro ${secondi(p95)}`}`);
    }
  }
  console.log(`  ${totale} richieste, ${Math.round(totale / (durataMs / 1000))} al secondo`);
  return bene;
}

/** Processore e memoria dei container, letti ogni pochi secondi mentre gira una fase. */
function osserva() {
  const massimi = new Map<string, { cpu: number; memoria: number; somma: number; volte: number }>();
  let attivo = true;
  const giro = async () => {
    while (attivo) {
      const testo = await new Promise<string>((r) =>
        execFile("docker", ["stats", "--no-stream", "--format", "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}", ...SERVIZI.map((s) => `${progetto}-${s}-1`)], { env: ambiente }, (_e, fuori) => r(fuori)),
      );
      for (const riga of testo.split("\n").filter(Boolean)) {
        const [nome, cpu, memoria] = riga.split("\t") as [string, string, string];
        const servizio = nome.slice(progetto.length + 1, -2);
        const [, numero, unita] = /^([\d.]+)(\w+)/.exec(memoria) ?? [];
        const mb = Number(numero) * ({ GiB: 1024, MiB: 1, KiB: 1 / 1024 }[unita!] ?? 0);
        const m = massimi.get(servizio) ?? { cpu: 0, memoria: 0, somma: 0, volte: 0 };
        massimi.set(servizio, { cpu: Math.max(m.cpu, parseFloat(cpu)), memoria: Math.max(m.memoria, mb), somma: m.somma + parseFloat(cpu), volte: m.volte + 1 });
      }
      await pausa(2000);
    }
  };
  const lavoro = giro();
  return async () => {
    attivo = false;
    await lavoro;
    const voci = SERVIZI.map((s) => [s, massimi.get(s)] as const).filter(([, m]) => m);
    console.log(`  processore (100% = uno intero) e memoria: ${voci.map(([s, m]) => `${s} ${Math.round(m!.somma / m!.volte)}% (max ${Math.round(m!.cpu)}%), ${Math.round(m!.memoria)} MB`).join(" · ")}`);
  };
}

// --- Browser simulato ----------------------------------------------------------------

type Risposta = { stato: number; intestazioni: http.IncomingHttpHeaders; corpo: string };
let autorita: string | undefined;
/** Identificativi delle Server Action, che cambiano a ogni compilazione. */
let azioni: Record<"accedi" | "inizia" | "consegnaEsercizio", string>;

class Persona {
  readonly id: string;
  #cookie = "";
  #agente = new https.Agent({ keepAlive: true, maxSockets: 6, ca: autorita });
  #precaricati = new Set<string>();

  constructor(id: string, conSessione = true) {
    this.id = id;
    if (!conSessione) return;
    const ruolo = { ALL: "allievo", DOC: "docente", AMM: "amministratore", ISP: "ispettore" }[id.slice(0, 3)]!;
    const valore = Buffer.from(JSON.stringify({ ruolo, id, versione: 1, scade: Date.now() + 6 * 3_600_000 })).toString("base64url");
    this.#cookie = `__Host-aula_sessione=${valore}.${createHmac("sha256", segreti.sessione).update(valore).digest("base64url")}`;
  }

  chiudi() {
    this.#agente.destroy();
  }

  /** Una richiesta misurata. `attesi`: gli stati che vanno bene. */
  async chiedi(nome: string, tipo: Tipo, percorso: string, opzioni: { metodo?: string; corpo?: string | Buffer; intestazioni?: Record<string, string>; attesi?: number[] } = {}): Promise<Risposta | null> {
    const inizio = performance.now();
    const attesi = opzioni.attesi ?? [200];
    const manda = (ripetibile: boolean): Promise<Risposta> =>
      new Promise<Risposta>((risolvi, rifiuta) => {
        const richiesta = https.request(
          {
            host: "127.0.0.1", port: HTTPS, servername: DOMINIO, path: percorso, method: opzioni.metodo ?? "GET", agent: this.#agente,
            headers: {
              host: DOMINIO, "accept-encoding": "identity", "sec-fetch-site": "same-origin", ...(this.#cookie && { cookie: this.#cookie }),
              ...(opzioni.corpo !== undefined && { "content-length": String(Buffer.byteLength(opzioni.corpo)), origin: `https://${DOMINIO}` }),
              ...opzioni.intestazioni,
            },
          },
          (risposta) => {
            const pezzi: Buffer[] = [];
            risposta.on("data", (p: Buffer) => pezzi.push(p));
            risposta.on("error", rifiuta);
            risposta.on("end", () => risolvi({ stato: risposta.statusCode!, intestazioni: risposta.headers, corpo: Buffer.concat(pezzi).toString("utf8") }));
          },
        );
        // Il server può chiudere una connessione ferma proprio mentre la si riusa: il browser riprova da solo.
        richiesta.on("error", (e: NodeJS.ErrnoException) => (ripetibile && richiesta.reusedSocket && e.code === "ECONNRESET" ? manda(false).then(risolvi, rifiuta) : rifiuta(e)));
        richiesta.setTimeout(60_000, () => richiesta.destroy(new Error("nessuna risposta in 60 secondi")));
        richiesta.end(opzioni.corpo);
      });
    try {
      const r = await manda(true);
      const nuovo = r.intestazioni["set-cookie"]?.find((c) => c.startsWith("__Host-aula_sessione="));
      if (nuovo) this.#cookie = nuovo.split(";")[0]!;
      annota(nome, tipo, performance.now() - inizio, attesi.includes(r.stato) ? null : `risposta ${r.stato}`);
      return attesi.includes(r.stato) ? r : null;
    } catch (errore) {
      annota(nome, tipo, performance.now() - inizio, errore instanceof Error ? errore.message : String(errore));
      return null;
    }
  }

  /** Apre una pagina come farebbe il browser: la prima volta anche file statici e link precaricati. */
  async pagina(nome: string, percorso: string, tipo: Tipo = "pagina"): Promise<string | null> {
    const r = await this.chiedi(nome, tipo, percorso);
    if (!r) return null;
    const nuovi = (indirizzi: Iterable<string>) => [...new Set(indirizzi)].filter((u) => !this.#precaricati.has(u) && this.#precaricati.add(u));
    const statici = nuovi([...r.corpo.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]!));
    await Promise.all(statici.map((u) => this.chiedi("file statici", "segnale", u)));
    const link = nuovi([...r.corpo.matchAll(/<a [^>]*?href="(\/[^"#]*)"/g)].map((m) => m[1]!)).filter((u) => !/^\/(live|api|file)\//.test(u));
    // Next, per ogni link che si vede, chiede prima lo schema della pagina.
    await Promise.all(
      link.slice(0, 20).map((u) => this.chiedi("link precaricati", "segnale", u, { intestazioni: { rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree" }, attesi: [200, 204, 307, 404] })),
    );
    return r.corpo;
  }

  /** Server Action con gli argomenti in JSON. */
  azione(nome: string, tipo: Tipo, percorso: string, id: string, argomenti: unknown[]) {
    return this.chiedi(nome, tipo, percorso, { metodo: "POST", corpo: JSON.stringify(argomenti), intestazioni: { "next-action": id, "content-type": "text/plain;charset=UTF-8", accept: "text/x-component" }, attesi: [200, 303] });
  }

  /** Server Action di un modulo (`useActionState`): stato precedente nullo e campi. */
  modulo(nome: string, tipo: Tipo, percorso: string, id: string, campi: Record<string, string>) {
    const confine = `----aula${randomBytes(8).toString("hex")}`;
    const parti = [...Object.entries(campi).map(([k, v]) => [`_1_${k}`, v]), ["0", '[null,"$K1"]']];
    const corpo = `${parti.map(([k, v]) => `--${confine}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join("")}--${confine}--\r\n`;
    return this.chiedi(nome, tipo, percorso, { metodo: "POST", corpo, intestazioni: { "next-action": id, "content-type": `multipart/form-data; boundary=${confine}`, accept: "text/x-component" }, attesi: [200, 303] });
  }
}

// --- Dati inventati ----------------------------------------------------------------------

const CORSO = "CRS-DEMO-001";
const L = { testo: "30000000-0000-4000-8000-000000000001", scorm: "30000000-0000-4000-8000-000000000003", verifica: "30000000-0000-4000-8000-000000000005" };
const PER_CLASSE = 25;
const PRIMO = 1000;
const FATTORI = SENZA_MASSIMO ? [1] : [1, 2, 3, 4, 6, 8];
// Anche quando si cerca il massimo, ogni allievo simulato è una persona diversa.
const IN_CORSO = Math.min(6000, Math.ceil((ALLIEVI * Math.max(...FATTORI)) / PER_CLASSE) * PER_CLASSE);
const CLASSI = IN_CORSO / PER_CLASSE;
const CLASSI_CONCLUSE = 160;
const allievo = (n: number) => `ALL-${PRIMO + n}`;
const DOCENTI = 20;

function datiInventati(): string {
  // Una sola password cifrata per tutti, con gli stessi parametri di Aula: costa come quella vera.
  const sale = randomBytes(16);
  const N = 2 ** 17;
  const chiave = scryptSync(segreti.allievi, sale, 32, { N, r: 8, p: 1, maxmem: 256 * N * 8 });
  const password = `scrypt$17$8$1$${sale.toString("base64url")}$${chiave.toString("base64url")}`;
  return `
BEGIN;
INSERT INTO allievi (id, nome, email) SELECT 'ALL-' || n, 'Allievo Inventato ' || n, 'allievo' || n || '@carico.test' FROM generate_series(${PRIMO}, ${PRIMO + IN_CORSO - 1}) n;
INSERT INTO docenti (id, nome, email) SELECT 'DOC-' || (1000 + n), 'Docente Inventato ' || n, 'docente' || n || '@carico.test' FROM generate_series(1, ${DOCENTI}) n;
UPDATE utenti SET password_hash = '${password}' WHERE email LIKE '%@carico.test';
INSERT INTO consensi (utente_id, documento, versione) SELECT id, d, 1 FROM utenti CROSS JOIN (VALUES ('privacy'), ('condizioni')) x (d) WHERE email LIKE 'allievo%@carico.test';

-- Edizioni in corso: tutte del corso dimostrativo, che ha ogni tipo di lezione.
INSERT INTO edizioni (id, corso_id, docente_id, data_inizio, data_fine, stato)
  SELECT 'EDZ-CARICO-A' || n, '${CORSO}', 'DOC-' || (1001 + n % ${DOCENTI}), current_date - 30, current_date + 60, 'attiva' FROM generate_series(1, ${CLASSI}) n;
INSERT INTO iscrizioni (edizione_id, allievo_id) SELECT 'EDZ-CARICO-A' || (n / ${PER_CLASSE} + 1), 'ALL-' || (${PRIMO} + n) FROM generate_series(0, ${IN_CORSO - 1}) n;

-- Tre anni di edizioni concluse, su venti corsi da otto lezioni.
INSERT INTO corsi (id, titolo, regione, tipo, ore_totali) SELECT 'CRS-CARICO-' || n, 'Corso inventato ' || n, (ARRAY['Piemonte', 'Campania', 'Calabria'])[n % 3 + 1], 'finanziato', 40 FROM generate_series(1, 20) n;
INSERT INTO moduli (corso_id, titolo, posizione) SELECT id, 'Modulo', 1 FROM corsi WHERE id LIKE 'CRS-CARICO-%';
INSERT INTO lezioni (modulo_id, titolo, tipo, posizione, pubblicata, blocchi)
  SELECT m.id, 'Lezione ' || n, 'contenuto', n, true, '[{"id": "b1", "tipo": "testo", "testo": "Testo inventato."}]' FROM moduli m CROSS JOIN generate_series(1, 8) n WHERE m.corso_id LIKE 'CRS-CARICO-%';
INSERT INTO edizioni (id, corso_id, docente_id, data_inizio, data_fine, stato)
  SELECT 'EDZ-CARICO-S' || n, 'CRS-CARICO-' || (n % 20 + 1), 'DOC-' || (1001 + n % ${DOCENTI}), current_date - 60 - n * 6, current_date - 30 - n * 6, 'conclusa' FROM generate_series(1, ${CLASSI_CONCLUSE}) n;
INSERT INTO iscrizioni (edizione_id, allievo_id)
  SELECT 'EDZ-CARICO-S' || (n / ${PER_CLASSE} + 1), 'ALL-' || (${PRIMO} + n % ${IN_CORSO}) FROM generate_series(0, ${CLASSI_CONCLUSE * PER_CLASSE - 1}) n;

INSERT INTO sessioni_live (id, edizione_id, titolo, inizio_previsto, fine_prevista, chiusa_il)
  SELECT 'SES-' || substring(e.id FROM 5) || '-' || n, e.id, 'Diretta ' || n, t, t + interval '3 hours', t + interval '3 hours'
    FROM edizioni e CROSS JOIN generate_series(1, 6) n CROSS JOIN LATERAL (SELECT e.data_inizio + n * interval '4 days' + interval '9 hours' AS t) x WHERE e.id LIKE 'EDZ-CARICO-%';
INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il)
  SELECT s.id, i.allievo_id, t.tipo, CASE t.tipo WHEN 'ingresso' THEN s.inizio_previsto ELSE s.fine_prevista END
    FROM sessioni_live s JOIN iscrizioni i ON i.edizione_id = s.edizione_id CROSS JOIN (VALUES ('ingresso'), ('uscita')) t (tipo) WHERE s.id LIKE 'SES-CARICO-%';

-- Ogni lezione seguita lascia un segnale al minuto.
INSERT INTO progressi_lezioni (lezione_id, allievo_id, edizione_id, iniziata_il, completata_il)
  SELECT l.id, i.allievo_id, e.id, e.data_inizio, e.data_inizio + interval '1 day'
    FROM edizioni e JOIN iscrizioni i ON i.edizione_id = e.id JOIN moduli m ON m.corso_id = e.corso_id JOIN lezioni l ON l.modulo_id = m.id WHERE e.id LIKE 'EDZ-CARICO-S%';
INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo, avvenuto_il)
  SELECT i.allievo_id, e.id, l.id, CASE g WHEN 0 THEN 'avvio_lezione' ELSE 'attivita_lezione' END, e.data_inizio + l.posizione * interval '1 day' + interval '18 hours' + g * interval '1 minute'
    FROM edizioni e JOIN iscrizioni i ON i.edizione_id = e.id JOIN moduli m ON m.corso_id = e.corso_id JOIN lezioni l ON l.modulo_id = m.id CROSS JOIN generate_series(0, 39) g WHERE e.id LIKE 'EDZ-CARICO-S%';
INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo, avvenuto_il)
  SELECT i.allievo_id, i.edizione_id, '${L.testo}', CASE g WHEN 0 THEN 'avvio_lezione' ELSE 'attivita_lezione' END, now() - interval '2 days' + g * interval '1 minute'
    FROM iscrizioni i CROSS JOIN generate_series(0, 39) g WHERE i.edizione_id LIKE 'EDZ-CARICO-A%';

INSERT INTO notifiche (utente_id, titolo, testo, creata_il, letta_il) SELECT id, 'Notifica inventata', 'Testo', now() - n * interval '3 days', CASE WHEN n > 2 THEN now() END FROM utenti CROSS JOIN generate_series(1, 20) n WHERE email LIKE '%@carico.test';
INSERT INTO audit_log (creato_il, attore, azione, dettagli) SELECT now() - n * interval '5 minutes', 'ALL-' || (${PRIMO} + n % ${IN_CORSO}), 'accesso', '{"ruolo": "allievo"}' FROM generate_series(1, 300000) n;
INSERT INTO tentativi_accesso (email, indirizzo, riuscito, avvenuto_il) SELECT 'allievo' || (${PRIMO} + n % ${IN_CORSO}) || '@carico.test', '192.0.2.' || (n % 250), true, now() - n * interval '5 minutes' FROM generate_series(1, 200000) n;
COMMIT;
VACUUM ANALYZE;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;`;
}

// --- Chi usa Aula ----------------------------------------------------------------------------

/** Quante cose risultano scritte secondo chi le ha mandate: alla fine si confrontano col database. */
const scritte = { avvii: 0 };

async function apriLezione(p: Persona) {
  await p.pagina("lezione", `/lezioni/${L.testo}`);
  if (await p.chiedi("segnale di studio", "segnale", `/api/lezioni/${L.testo}/segnale`, { metodo: "POST", corpo: '{"tipo":"avvio"}', intestazioni: { "content-type": "application/json" }, attesi: [204] })) scritte.avvii++;
}
async function seguiScorm(p: Persona) {
  const corpo = await p.pagina("lezione SCORM", `/lezioni/${L.scorm}`);
  const [, tentativo] = /tentativoId\\?":\\?"([0-9a-f-]{36})/.exec(corpo ?? "") ?? [];
  if (!tentativo) return;
  await p.chiedi("salvataggio SCORM", "segnale", `/api/scorm/${tentativo}/avvio`, { metodo: "POST", corpo: "", attesi: [204] });
  await pausa(caso(1000, 3000));
  const cmi = { cmi: { core: { lesson_status: "incomplete", lesson_location: "pagina-2", score: { raw: "", min: "0", max: "100" } }, suspend_data: "x".repeat(2000) } };
  await p.chiedi("salvataggio SCORM", "segnale", `/api/scorm/${tentativo}/commit`, { metodo: "POST", corpo: JSON.stringify(cmi), intestazioni: { "content-type": "application/json" } });
}

/** Studia: una pagina ogni 10-30 secondi, e un segnale al minuto finché la lezione è aperta. */
async function studia(p: Persona, fine: number) {
  await pausa(caso(0, 15_000));
  const segnale = setInterval(
    () => void p.chiedi("segnale di studio", "segnale", `/api/lezioni/${L.testo}/segnale`, { metodo: "POST", corpo: '{"tipo":"attivita"}', intestazioni: { "content-type": "application/json" }, attesi: [204] }),
    60_000,
  );
  const gesti = [
    () => p.pagina("pagina Oggi", "/pannello"), () => p.pagina("i miei corsi", "/corsi"), () => p.pagina("un corso", `/corsi/${CORSO}`), () => p.pagina("un corso", `/corsi/${CORSO}`),
    () => apriLezione(p), () => apriLezione(p), () => apriLezione(p), () => seguiScorm(p), () => p.pagina("agenda", "/agenda"), () => p.pagina("notifiche", "/notifiche"),
  ];
  try {
    while (Date.now() < fine) {
      await uno(gesti)();
      await pausa(caso(10_000, 30_000));
    }
  } finally {
    clearInterval(segnale);
    p.chiudi();
  }
}

/** Il personale lavora nelle stesse ore, sulle pagine più pesanti. */
async function lavora(p: Persona, pagine: Array<[string, string, Tipo?]>, fine: number) {
  await pausa(caso(0, 5000));
  while (Date.now() < fine) {
    for (const [nome, percorso, tipo] of pagine) {
      if (Date.now() >= fine) break;
      if (percorso.startsWith("/api/") || percorso.endsWith("/pdf")) await p.chiedi(nome, tipo ?? "pagina", percorso);
      else await p.pagina(nome, percorso, tipo);
      await pausa(caso(3000, 8000));
    }
  }
  p.chiudi();
}
function personale(fine: number): Array<Promise<void>> {
  const docente = (n: number) => {
    const edizione = `/edizioni/EDZ-CARICO-A${n}`;
    return lavora(new Persona(`DOC-${1001 + (n % DOCENTI)}`), [["elenco edizioni", "/edizioni"], ["classe (docente)", edizione], ["registro (docente)", `${edizione}/registro`], ["registro in PDF", `${edizione}/registro/pdf`, "lavoro pesante"], ["valutazioni", "/valutazioni"]], fine);
  };
  const segreteria = () =>
    lavora(new Persona("AMM-DEMO"), [["pagina Oggi (segreteria)", "/pannello"], ["utenti", "/amministrazione/utenti"], ["report", "/report"], ["registro attività", "/attivita"], ["impostazioni", "/amministrazione/impostazioni"], ["frequenze di una classe in CSV", "/api/esporta/frequenza?edizione=EDZ-CARICO-S1", "lavoro pesante"]], fine);
  const ispettore = lavora(new Persona("ISP-DEMO"), [["elenco edizioni (ispettore)", "/edizioni"], ["classe (ispettore)", "/edizioni/EDZ-CARICO-S2"], ["registro attività", "/attivita"]], fine);
  return [docente(1), docente(2), docente(3), docente(4), segreteria(), segreteria(), ispettore];
}

async function fase(titolo: string, lavoro: (fine: number) => Promise<unknown>, durataMs = 0, opzioni: { decide?: boolean } = {}): Promise<boolean> {
  passo(titolo);
  misure = new Map();
  const smetti = osserva();
  const inizio = Date.now();
  await lavoro(inizio + durataMs);
  const durata = Date.now() - inizio;
  const bene = riepilogo(durata, opzioni);
  await smetti();
  return bene;
}
function verifica(vera: boolean, cosa: string, dettagli = "") {
  console.log(`  ${vera ? "ok " : "NO "} ${cosa}${vera || !dettagli ? "" : ` (${dettagli})`}`);
  if (!vera) problemi.push(cosa);
}

/** Verifica finale con tutti gli allievi insieme, come in una sessione d'esame. */
async function verificaFinale() {
  type Domanda = { id: string; tipo: string; dati: { corrette?: string[]; corretta?: boolean; accettate?: string[]; coppie?: Array<{ id: string; idDestra: string }>; elementi?: Array<{ id: string }>; valore?: number } };
  const domande = JSON.parse(sql(`SELECT json_agg(json_build_object('id', d.id, 'tipo', d.tipo, 'dati', d.dati)) FROM domande d JOIN lezioni l ON l.quiz_id = d.quiz_id WHERE l.id = '${L.verifica}'`)) as Domanda[];
  const giusta = ({ tipo, dati: d }: Domanda, n: number): unknown =>
    tipo === "scelta_multipla" ? d.corrette : tipo === "scelta_singola" ? d.corrette![0] : tipo === "vero_falso" ? d.corretta : tipo === "completamento" ? d.accettate![0]
      : tipo === "abbinamento" ? Object.fromEntries(d.coppie!.map((c) => [c.id, c.idDestra])) : tipo === "ordinamento" ? d.elementi!.map((e) => e.id) : tipo === "numerica" ? String(d.valore) : `Risposta di ${allievo(n)}`;

  await fase(`Verifica finale: ${ALLIEVI} allievi la iniziano nello stesso mezzo minuto`, () =>
    Promise.all(
      Array.from({ length: ALLIEVI }, async (_, n) => {
        const p = new Persona(allievo(n));
        await pausa(caso(0, 30_000));
        await p.pagina("pagina della verifica", `/lezioni/${L.verifica}`);
        const avvio = await p.modulo("inizio della verifica", "consegna", `/lezioni/${L.verifica}`, azioni.inizia, { lezioneId: L.verifica });
        const [, tentativo] = /\/tentativi\/([0-9a-f-]{36})/.exec(String(avvio?.intestazioni["x-action-redirect"] ?? "")) ?? [];
        if (!tentativo) return annota("inizio della verifica", "consegna", 0, "nessun tentativo aperto");
        const risposte: Record<string, unknown> = {};
        for (const d of domande) {
          await pausa(caso(2000, 8000));
          risposte[d.id] = giusta(d, n);
          await p.chiedi("salvataggio delle risposte", "segnale", `/api/tentativi/${tentativo}`, { metodo: "POST", corpo: JSON.stringify(risposte), intestazioni: { "content-type": "application/json" }, attesi: [204] });
        }
        await p.azione("consegna della verifica", "consegna", `/tentativi/${tentativo}`, azioni.consegnaEsercizio, [tentativo, risposte]);
        p.chiudi();
      }),
    ),
  );
  const [totale, giuste, proprie, notifiche] = sql(`
    SELECT count(*) || ' ' || count(*) FILTER (WHERE (SELECT count(*) FROM jsonb_each(t.correzioni) c WHERE (c.value->>'quota')::numeric = 1) = ${domande.length - 1} AND t.stato = 'da_correggere')
           || ' ' || count(*) FILTER (WHERE t.risposte::text LIKE '%Risposta di ' || t.allievo_id || '"%') || ' ' || (SELECT count(*) FROM notifiche WHERE titolo = 'Un esercizio da correggere')
      FROM tentativi_quiz t JOIN lezioni l ON l.quiz_id = t.quiz_id WHERE l.id = '${L.verifica}' AND t.edizione_id LIKE 'EDZ-CARICO-A%'`).split(" ").map(Number);
  verifica(totale === ALLIEVI, "una prova per allievo, nessuna persa e nessuna doppia", `${totale} su ${ALLIEVI}`);
  verifica(giuste === ALLIEVI && proprie === ALLIEVI, "ognuna con le risposte del suo allievo, corrette bene", `${giuste} corrette, ${proprie} proprie`);
  verifica(notifiche === ALLIEVI, "ogni consegna ha avvisato il docente", String(notifiche));
}

// --- Prova -------------------------------------------------------------------------------------

try {
  await writeFile(
    variabili,
    [`AULA_DOMINIO=${DOMINIO}`, `AULA_IMMAGINE=${immagine}`, `AULA_PORTA_HTTP=${HTTP}`, `AULA_PORTA_HTTPS=${HTTPS}`, `POSTGRES_PASSWORD=${segreti.postgres}`, `AULA_SESSIONE_SEGRETO=${segreti.sessione}`, ""].join("\n"),
    { mode: 0o600 },
  );
  // Tutti i servizi sugli stessi processori: insieme non superano il server che si vuole provare.
  const quota = { web: 0.5, postgres: 0.25, worker: 0.17, caddy: 0.08 };
  await writeFile(
    aggiunte,
    JSON.stringify({
      services: Object.fromEntries(
        SERVIZI.map((s) => [
          s,
          {
            ...(PROCESSORI > 0 && { cpuset: Array.from({ length: PROCESSORI }, (_, i) => i).join(","), mem_limit: `${Math.round(MEMORIA_GB * 1024 * quota[s])}m` }),
            ...(s === "postgres" && { command: ["postgres", "-c", "shared_preload_libraries=pg_stat_statements"] }),
          },
        ]),
      ),
    }),
  );

  passo(`Costruzione e avvio (${progetto}): la prima volta servono alcuni minuti`);
  docker([...COMPOSE, "build", "web"], { mostra: true });
  docker([...COMPOSE, "up", "-d", "--no-build"], { mostra: true });
  autorita = await attendi("certificato", () => compose("exec", "-T", "caddy", "cat", "/data/caddy/pki/authorities/local/root.crt"));
  await attendi("pagina di accesso", async () => (await new Persona("nessuno", false).chiedi("prova", "pagina", "/accesso"))?.stato === 200);
  const elenco = JSON.parse(compose("exec", "-T", "web", "cat", "/aula/apps/web/.next/server/server-reference-manifest.json")) as { node: Record<string, { exportedName?: string }> };
  const trovaAzione = (nome: string) => Object.entries(elenco.node).find(([, a]) => a.exportedName === nome)?.[0] ?? "";
  azioni = { accedi: trovaAzione("accedi"), inizia: trovaAzione("inizia"), consegnaEsercizio: trovaAzione("consegnaEsercizio") };
  if (Object.values(azioni).some((a) => !a)) throw new Error("Server Action non trovate nella compilazione: controllare i nomi in scripts/prova-carico.ts");

  passo(`Dati inventati: ${IN_CORSO} allievi, ${CLASSI} edizioni in corso e ${CLASSI_CONCLUSE} concluse`);
  compose("run", "--rm", "-T", "prepara", "node", "packages/db/src/prepara.ts");
  sql(datiInventati());
  console.log(`  ${sql("SELECT (SELECT count(*) FROM eventi_fruizione) || ' segnali di studio, ' || (SELECT count(*) FROM presenze_live) || ' presenze, ' || (SELECT count(*) FROM audit_log) || ' righe di registro attività, database di ' || pg_size_pretty(pg_database_size('aula'))")}`);
  console.log(PROCESSORI > 0 ? `  server simulato: ${PROCESSORI} processori, ${MEMORIA_GB} GB` : "  nessun limite: usa tutto il computer");

  await fase(`Inizio delle lezioni: ${ALLIEVI} allievi entrano con la password in un minuto`, () =>
    Promise.all(
      Array.from({ length: ALLIEVI }, async (_, n) => {
        const p = new Persona(allievo(n), false);
        await pausa(caso(0, 60_000));
        await p.pagina("pagina di accesso", "/accesso");
        const r = await p.modulo("accesso con password", "accesso", "/accesso", azioni.accedi, { email: `allievo${PRIMO + n}@carico.test`, password: segreti.allievi });
        if (r && !r.intestazioni["x-action-redirect"]) annota("accesso con password", "accesso", 0, "accesso rifiutato");
        await p.pagina("pagina Oggi", "/pannello");
        p.chiudi();
      }),
    ),
  );
  sql("SELECT pg_stat_statements_reset()");

  await fase(`Studio: ${ALLIEVI} allievi collegati per ${MINUTI} minuti, con docenti, segreteria e ispettore al lavoro`, (fine) => Promise.all([...Array.from({ length: ALLIEVI }, (_, n) => studia(new Persona(allievo(n)), fine)), ...personale(fine)]), MINUTI * 60_000);
  const avvii = Number(sql(`SELECT count(*) FROM eventi_fruizione WHERE tipo = 'avvio_lezione' AND edizione_id LIKE 'EDZ-CARICO-A%' AND avvenuto_il > now() - interval '1 day'`));
  verifica(avvii === scritte.avvii, "tutti i segnali di studio sono nel database", `${avvii} su ${scritte.avvii}`);
  console.log("  Query che hanno occupato di più il database:");
  for (const riga of sql("SELECT round(total_exec_time)::text || ' ms in tutto, ' || round(mean_exec_time::numeric, 1) || ' in media, ' || calls || ' volte: ' || left(regexp_replace(query, '\\s+', ' ', 'g'), 150) FROM pg_stat_statements WHERE query NOT ILIKE '%pg_stat%' ORDER BY total_exec_time DESC LIMIT 8").split("\n")) console.log(`      ${riga}`);

  await verificaFinale();

  await fase("Lavori lunghi, uno alla volta", async () => {
    const segreteria = new Persona("AMM-DEMO");
    await segreteria.chiedi("report di tutte le edizioni in CSV", "lavoro pesante", "/api/esporta/edizioni");
    await segreteria.chiedi("frequenze di tutti in CSV", "lavoro pesante", "/api/esporta/frequenza");
    segreteria.chiudi();
    for (const job of ["genera-report-frequenza", "backup-notturno"]) {
      const inizio = performance.now();
      const esito = docker([...COMPOSE, "exec", "-T", "worker", "node", "apps/worker/src/accoda.ts", "--subito", job], { tollera: true });
      console.log(`  ${job}: ${secondi(performance.now() - inizio)}${esito ? "" : " (non riuscito)"}`);
      if (!esito) problemi.push(`${job} non riuscito`);
    }
  }, 0, { decide: false });

  if (!SENZA_MASSIMO) {
    let regge = 0;
    for (const fattore of FATTORI) {
      const quanti = Math.min(ALLIEVI * fattore, IN_CORSO);
      const bene = await fase(`Quanti ne regge: ${quanti} allievi collegati per un minuto e mezzo`, (fine) => Promise.all([...Array.from({ length: quanti }, (_, n) => studia(new Persona(allievo(n)), fine)), ...personale(fine)]), 90_000, { decide: false });
      if (!bene) break;
      regge = quanti;
    }
    console.log(`\n${regge ? `Regge ${regge} allievi collegati insieme${regge === IN_CORSO ? " o più" : ""}.` : "Non regge nemmeno il primo gradino."}`);
  }

  const righe = docker([...COMPOSE, "logs", "--no-color", "web"], { tollera: true }).split("\n").filter((r) => /error|⨯|deadlock|timeout/i.test(r));
  verifica(righe.length === 0, "nessun errore scritto dall'app", righe.slice(0, 5).join(" | "));
  if (problemi.length > 0) {
    console.log(`\nDa guardare:\n${problemi.map((p) => `  - ${p}`).join("\n")}\n\nPROVA NON SUPERATA`);
    process.exitCode = 1;
  } else console.log("\nPROVA SUPERATA");
} catch (errore) {
  console.error(`\n${errore instanceof Error ? errore.message : String(errore)}`);
  console.error(docker([...COMPOSE, "logs", "--no-color", "--tail", "30"], { tollera: true }));
  console.error("\nPROVA INTERROTTA");
  process.exitCode = 1;
} finally {
  if (process.argv.includes("--tieni")) {
    console.log(`\nContainer accesi. Per eliminarli: docker compose -p ${progetto} down -v; docker image rm ${immagine}; rm -r ${cartella}`);
  } else {
    docker([...COMPOSE, "down", "-v", "--remove-orphans"], { tollera: true });
    docker(["image", "rm", immagine], { tollera: true });
    await rm(cartella, { recursive: true, force: true });
    console.log(`Eliminati container, volumi e immagine di ${progetto}.`);
  }
}
