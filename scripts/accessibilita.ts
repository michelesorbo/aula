// Controllo automatico dell'accessibilità: apre in Chrome le pagine che ogni ruolo
// raggiunge dai link, le esamina con axe-core (WCAG 2.2 A e AA) a schermo largo e a
// 320 pixel, e cerca ciò che esce dai bordi. Non invia moduli.
//
//   npm run dev                       in un terminale, con i dati demo
//   npm run accessibilita             in un altro
//   npm run accessibilita -- http://localhost:3111
//
// Trova circa un terzo dei problemi possibili: il resto è in docs/ACCESSIBILITA.md.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";
import { setTimeout as attendi } from "node:timers/promises";
import axe, { type AxeResults } from "axe-core";

const base = new URL(process.argv[2] ?? "http://localhost:3000");
// Solo dati demo: mai la piattaforma vera.
if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) throw new Error("Il controllo gira solo su una copia locale di Aula con i dati demo.");

const LARGHEZZE = [1280, 320];
const RUOLI: Array<[string, string | null, string[]]> = [
  ["senza accesso", null, ["/", "/accesso", "/catalogo"]],
  ["allievo", "ALL-0001", ["/pannello", "/profilo"]],
  ["docente", "DOC-0001", ["/pannello", "/profilo"]],
  ["amministratore", "AMM-DEMO", ["/pannello", "/profilo"]],
  ["ispettore", "ISP-DEMO", ["/pannello", "/profilo"]],
];
/** Non sono pagine di Aula: file, PDF, contenuti dei pacchetti. */
const SALTA = /^\/(api|file|copertina|scorm-esterno|contenuti-scorm|anteprima-scorm|_next|icone)\b|\/(pdf|verbale|csv)\b/;
/** Al massimo due pagine per tipo: due edizioni hanno la stessa struttura, ma non sempre gli stessi dati. */
const PER_TIPO = 2;
const forma = (p: string) => p.split("?")[0]!.replace(/\/(?=[^/]*\d)[^/]+/g, "/:id");

const CHROME = [
  process.env["CHROME"],
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && existsSync(p));
if (!CHROME) throw new Error("Chrome non trovato: indica il programma con la variabile CHROME.");

const profilo = await mkdtemp(path.join(tmpdir(), "aula-accessibilita-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check", "--disable-extensions", `--user-data-dir=${profilo}`, "about:blank"], {
  stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
});
const chiusura = new Promise<void>((fatto) => chrome.once("exit", () => fatto()));

// --- Comandi a Chrome (Chrome DevTools Protocol, un messaggio JSON per volta separato da \0) ---
type Messaggio = { id?: number; sessionId?: string; method?: string; result?: Record<string, unknown>; error?: { message: string } };
const inAttesa = new Map<number, { si: (r: Record<string, unknown>) => void; no: (e: Error) => void }>();
const caricamenti = new Map<string, () => void>();
let ultimo = 0;
let resto = "";
(chrome.stdio[4] as Readable).setEncoding("utf8").on("data", (pezzo: string) => {
  const parti = (resto + pezzo).split("\0");
  resto = parti.pop()!;
  for (const parte of parti) {
    const m = JSON.parse(parte) as Messaggio;
    if (m.method === "Page.loadEventFired") caricamenti.get(m.sessionId!)?.();
    const chi = m.id === undefined ? undefined : inAttesa.get(m.id);
    if (!chi) continue;
    inAttesa.delete(m.id!);
    if (m.error) chi.no(new Error(m.error.message));
    else chi.si(m.result ?? {});
  }
});
void chiusura.then(() => inAttesa.forEach(({ no }) => no(new Error("Chrome si è chiuso."))));
function comando(method: string, params: object = {}, sessionId?: string): Promise<Record<string, unknown>> {
  const id = ++ultimo;
  (chrome.stdio[3] as Writable).write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  return new Promise((si, no) => inAttesa.set(id, { si, no }));
}

/** Una scheda con cookie propri: così i ruoli si controllano insieme. */
async function apriScheda() {
  const { browserContextId } = await comando("Target.createBrowserContext");
  const { targetId } = await comando("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = (await comando("Target.attachToTarget", { targetId, flatten: true })) as { sessionId: string };
  await comando("Page.enable", {}, sessionId);
  async function esegui<T>(expression: string): Promise<T> {
    const r = (await comando("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId)) as { result: { value: T }; exceptionDetails?: { exception?: { description?: string } } };
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "Errore nella pagina");
    return r.result.value;
  }
  return {
    esegui,
    larghezza: (width: number) => comando("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId),
    async vai(indirizzo: string) {
      const caricata = new Promise<void>((fatto) => caricamenti.set(sessionId, fatto));
      const { errorText } = await comando("Page.navigate", { url: new URL(indirizzo, base).href }, sessionId);
      if (errorText) throw new Error(`${indirizzo}: ${String(errorText)}. Aula è avviata su ${base.origin}?`);
      await Promise.race([caricata, attendi(60_000, undefined, { ref: false })]);
      await attendi(400);
    },
  };
}

// --- Esame di una pagina ---
type Esito = { percorso: string; collegamenti: string[]; sporge: string[]; violazioni: AxeResults["violations"] };
const ESAME = `(async () => {
  const r = await axe.run({ exclude: [["nextjs-portal"]] }, { resultTypes: ["violations"], runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } });
  // Sul foglio dell'attestato gli elementi sono piccoli come nella stampa: gli stessi comandi sono, più grandi, nell'elenco a lato.
  const ammesso = (v, n) => v.id === "target-size" && document.querySelector(n.target[0])?.closest("[data-editor]");
  const violazioni = r.violations.map((v) => ({ ...v, nodes: v.nodes.filter((n) => !ammesso(v, n)) })).filter((v) => v.nodes.length > 0);
  const scorre = (e) => { for (let x = e.parentElement; x; x = x.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX)) return true; return false; };
  const sporge = [...document.querySelectorAll("body *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.right > innerWidth + 1 && !scorre(e) && !e.closest("nextjs-portal"); });
  return {
    percorso: location.pathname,
    collegamenti: [...document.querySelectorAll("a[href]:not([download])")].map((a) => new URL(a.href)).filter((u) => u.origin === location.origin).map((u) => u.pathname + u.search),
    sporge: sporge.slice(0, 3).map((e) => e.outerHTML.slice(0, 120)),
    violazioni: violazioni.map((v) => ({ id: v.id, impact: v.impact, help: v.help, tags: v.tags, nodes: v.nodes.map((n) => ({ html: n.html.slice(0, 160) })) })),
  };
})()`;

type Problema = { titolo: string; dove: Set<string>; esempio: string };
const problemi = new Map<string, Problema>();
function segna(chiave: string, titolo: string, dove: string, esempio: string) {
  const p = problemi.get(chiave) ?? { titolo, dove: new Set<string>(), esempio };
  p.dove.add(dove);
  problemi.set(chiave, p);
}

async function controlla([ruolo, utente, partenza]: (typeof RUOLI)[number]): Promise<number> {
  const scheda = await apriScheda();
  if (utente) {
    await scheda.vai("/accesso");
    const trovato = await scheda.esegui<boolean>(`(() => { const b = document.querySelector('.utenti button[value="${utente}"]'); b?.click(); return !!b; })()`);
    if (!trovato) throw new Error("Mancano gli utenti di prova: avvia Aula con i dati demo.");
    for (let i = 0; (await scheda.esegui<string>("location.pathname")) === "/accesso"; i++) {
      if (i > 60) throw new Error(`Accesso non riuscito: ${ruolo}`);
      await attendi(500);
    }
  }
  const coda = [...partenza];
  const viste = new Set<string>();
  const perTipo = new Map<string, number>();
  for (const pagina of coda) {
    const tipo = forma(pagina);
    const quante = perTipo.get(tipo) ?? 0;
    if (SALTA.test(pagina) || viste.has(pagina) || quante >= PER_TIPO) continue;
    viste.add(pagina);
    perTipo.set(tipo, quante + 1);
    for (const larghezza of LARGHEZZE) {
      await scheda.larghezza(larghezza);
      await scheda.vai(pagina);
      await scheda.esegui(`${axe.source};1`);
      const esito = await scheda.esegui<Esito>(ESAME);
      const dove = `${ruolo}: ${esito.percorso} (${larghezza} px)`;
      if (larghezza === LARGHEZZE[0]) coda.push(...esito.collegamenti);
      for (const v of esito.violazioni) {
        const criteri = v.tags.filter((t) => /^wcag\d{3,}$/.test(t)).map((t) => t.slice(4).split("").join("."));
        segna(v.id, `${v.help} [${v.id}, ${criteri.length > 0 ? `WCAG ${criteri.join(", ")}` : "buona pratica"}, ${v.impact}]`, dove, v.nodes[0]!.html);
      }
      if (esito.sporge.length > 0) segna("sporge", "Il contenuto esce dai bordi e obbliga a scorrere di lato [WCAG 1.4.10]", dove, esito.sporge.at(-1)!);
    }
  }
  return viste.size;
}

try {
  const pagine = await Promise.all(RUOLI.map(controlla));
  RUOLI.forEach(([ruolo], i) => console.log(`${ruolo}: ${pagine[i]} pagine`));
  console.log(`in tutto ${pagine.reduce((a, b) => a + b, 0)} pagine, ognuna a ${LARGHEZZE.join(" e ")} pixel`);
  for (const p of problemi.values()) {
    const dove = [...p.dove];
    console.log(`\n✖ ${p.titolo}\n  ${dove.slice(0, 6).join("\n  ")}${dove.length > 6 ? `\n  e altre ${dove.length - 6}` : ""}\n  ad esempio: ${p.esempio}`);
  }
  console.log(problemi.size === 0 ? "\nNessun problema automatico trovato." : `\nProblemi trovati: ${problemi.size}`);
  process.exitCode = problemi.size === 0 ? 0 : 1;
} finally {
  chrome.kill();
  await chiusura;
  await rm(profilo, { recursive: true, force: true, maxRetries: 5 });
}
