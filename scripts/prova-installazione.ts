// Prova completa dell'installazione su questo computer, con Docker e i dati demo:
// HTTPS, PostgreSQL, worker, pacchetti SCORM sul secondo dominio, email, backup, copia
// fuori sede, perdita del server e ripristino. Le email arrivano a un server di prova
// (Mailpit), che non le inoltra.
//
//   node scripts/prova-installazione.ts                 (alla fine elimina tutto)
//   node scripts/prova-installazione.ts --solo=scorm    (una parte sola: scorm, email o backup)
//   node scripts/prova-installazione.ts --tieni         (lascia i container accesi)
//
// Usa un progetto Docker con un nome casuale, password generate al momento e le
// porte 8480 e 8443: non tocca altri container, né un'installazione vera.
import { spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";

const RADICE = path.resolve(import.meta.dirname, "..");
const DOMINIO = "aula.localhost";
const DOMINIO_SCORM = "contenuti.localhost";
const [HTTP, HTTPS] = [8480, 8443];
const PARTI = ["scorm", "email", "backup"] as const;
const solo = process.argv.find((a) => a.startsWith("--solo="))?.slice("--solo=".length);
if (solo !== undefined && !PARTI.some((p) => p === solo)) throw new Error(`--solo accetta: ${PARTI.join(", ")}`);
const progetto = `aula-prova-${randomBytes(3).toString("hex")}`;
const immagine = `${progetto}:prova`;
const segreti = { postgres: randomBytes(32).toString("hex"), sessione: randomBytes(32).toString("hex"), copia: randomBytes(32).toString("hex"), posta: `${randomBytes(16).toString("hex")}/@%` };
const MITTENTE = "aula@aula-prova.internal"; // .internal è riservato alle reti private: nel DNS pubblico non esiste
const CASELLA = "allieva@aula-prova.internal";
const smtp = (password: string) => `smtp://aula:${encodeURIComponent(password)}@posta:1025`;
const cartella = await mkdtemp(path.join(tmpdir(), `${progetto}-`));
const variabili = path.join(cartella, "variabili");
const aggiunte = path.join(cartella, "prova.yml");
const COMPOSE = ["compose", "-p", progetto, "--env-file", variabili, "-f", path.join(RADICE, "docker-compose.produzione.yml"), "-f", aggiunte];

// Le variabili della shell vincono sul file: a Docker arrivano solo le sue.
const ambiente = Object.fromEntries(Object.entries(process.env).filter(([nome]) => /^(PATH|HOME|TMPDIR|DOCKER_.*)$/.test(nome))) as NodeJS.ProcessEnv;

function docker(argomenti: string[], opzioni: { mostra?: boolean; tollera?: boolean } = {}): string {
  const esito = spawnSync("docker", argomenti, { cwd: RADICE, env: ambiente, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", opzioni.mostra ? "inherit" : "pipe", opzioni.mostra ? "inherit" : "pipe"] });
  if (esito.error) throw esito.error;
  if (esito.status !== 0 && !opzioni.tollera) throw new Error(`docker ${argomenti.slice(0, 1).concat(argomenti.slice(COMPOSE.length)).join(" ")}\n${esito.stdout ?? ""}${esito.stderr ?? ""}`);
  return (esito.stdout ?? "").trim();
}
const compose = (...argomenti: string[]) => docker([...COMPOSE, ...argomenti]);
const nelWorker = (...comando: string[]) => compose("exec", "-T", "worker", ...comando);
const sql = (testo: string) => compose("exec", "-T", "postgres", "psql", "-U", "aula", "-d", "aula", "-Atc", testo);

function verifica(vera: boolean, cosa: string, dettagli = "") {
  if (!vera) throw new Error(`NON RIUSCITO: ${cosa}${dettagli ? ` (${dettagli})` : ""}`);
  console.log(`  ok  ${cosa}`);
}
const passo = (titolo: string) => console.log(`\n== ${titolo}`);

type Risposta = { stato: number; intestazioni: http.IncomingHttpHeaders; corpo: Buffer };
let autorita: string | undefined;
function chiedi(percorso: string, opzioni: { metodo?: string; intestazioni?: Record<string, string>; corpo?: Buffer; sicuro?: boolean; dominio?: string } = {}): Promise<Risposta> {
  const { sicuro = true, dominio = DOMINIO } = opzioni;
  const comuni = { host: "127.0.0.1", path: percorso, method: opzioni.metodo ?? "GET", headers: { host: dominio, ...opzioni.intestazioni } };
  return new Promise((risolvi, rifiuta) => {
    const raccogli = (r: http.IncomingMessage) => {
      const pezzi: Buffer[] = [];
      r.on("data", (p: Buffer) => pezzi.push(p));
      r.on("end", () => risolvi({ stato: r.statusCode!, intestazioni: r.headers, corpo: Buffer.concat(pezzi) }));
    };
    const richiesta = sicuro
      ? https.request({ ...comuni, port: HTTPS, servername: dominio, ca: autorita }, raccogli) // il certificato si controlla davvero
      : http.request({ ...comuni, port: HTTP }, raccogli);
    richiesta.on("error", rifiuta);
    richiesta.setTimeout(60_000, () => richiesta.destroy(new Error("tempo scaduto")));
    richiesta.end(opzioni.corpo);
  });
}
async function attendi<T>(cosa: string, prova: () => T | Promise<T>, secondi = 90): Promise<NonNullable<T>> {
  const fine = Date.now() + secondi * 1000;
  let ultimo: unknown;
  while (Date.now() < fine) {
    try {
      const esito = await prova();
      if (esito) return esito;
    } catch (errore) {
      ultimo = errore;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Tempo scaduto: ${cosa}${ultimo instanceof Error ? `. ${ultimo.message}` : ""}`);
}
/** Mette il job nella coda vera e aspetta che il worker ne scriva l'esito. */
async function eseguiJob(job: string, azione: string): Promise<Record<string, unknown>> {
  const prima = Number(sql("SELECT coalesce(max(id), 0) FROM audit_log"));
  nelWorker("node", "apps/worker/src/accoda.ts", job);
  return JSON.parse(await attendi(`esito di ${job}`, () => sql(`SELECT dettagli FROM audit_log WHERE azione = '${azione}' AND id > ${prima} ORDER BY id LIMIT 1`))) as Record<string, unknown>;
}
const cookie = (ruolo = "amministratore", id = "AMM-DEMO") => {
  const versione = Number(sql(`SELECT versione_sessione FROM utenti WHERE id = '${id}'`));
  const valore = Buffer.from(JSON.stringify({ ruolo, id, versione, scade: Date.now() + 600_000 })).toString("base64url");
  return `__Host-aula_sessione=${valore}.${createHmac("sha256", segreti.sessione).update(valore).digest("base64url")}`;
};
const impronta = (dati: Buffer) => createHash("sha256").update(dati).digest("hex");

async function provaScorm() {
  passo("Pacchetti SCORM sul secondo dominio");
  const fuori = (percorso: string, corpo?: string) =>
    chiedi(percorso, { dominio: DOMINIO_SCORM, ...(corpo === undefined ? {} : { metodo: "POST", corpo: Buffer.from(corpo), intestazioni: { "content-length": String(Buffer.byteLength(corpo)), "sec-fetch-site": "same-origin" } }) });
  const allievo = { cookie: cookie("allievo", "ALL-0002") };

  // Certificato valido anche per il secondo nome, che però non è un secondo ingresso ad Aula.
  for (const pagina of ["/", "/accesso", "/pannello"]) {
    const r = await fuori(pagina);
    verifica(r.stato === 404 && !r.intestazioni["set-cookie"], `${DOMINIO_SCORM}${pagina} non si apre`, String(r.stato));
  }
  // I caricamenti non passano da proxy.ts: si rifiutano anche con una sessione valida.
  const caricamento = await chiedi("/api/file?corso=CRS-DEMO-001", {
    metodo: "POST", corpo: Buffer.from("prova"), dominio: DOMINIO_SCORM,
    intestazioni: { cookie: cookie(), "content-length": "5", "x-nome-file": "prova.txt", "sec-fetch-site": "same-origin" },
  });
  verifica(caricamento.stato >= 400 && caricamento.corpo.includes("non ammessa"), "e non accetta file", `${caricamento.stato} ${caricamento.corpo.toString("utf8").slice(0, 200)}`);
  const semplice = await chiedi("/", { sicuro: false, dominio: DOMINIO_SCORM });
  verifica(semplice.stato === 308 && semplice.intestazioni.location === `https://${DOMINIO_SCORM}/`, "anche lì http:// porta a https://", String(semplice.intestazioni.location));

  const lezione = await chiedi("/lezioni/30000000-0000-4000-8000-000000000003", { intestazioni: allievo });
  const [indirizzo] = new RegExp(`https://${DOMINIO_SCORM}/scorm-esterno/[\\w.~-]+/lettore`).exec(lezione.corpo.toString("utf8")) ?? [];
  verifica(!!indirizzo, "la lezione carica il contenuto dal secondo dominio", String(lezione.stato));
  const { pathname } = new URL(indirizzo!);
  const base = pathname.replace(/\/lettore$/, "");
  verifica((await chiedi(pathname, { intestazioni: allievo })).stato === 404 && (await chiedi("/contenuti-scorm/PKG-DEMO-001/index.html", { intestazioni: allievo })).stato === 404, `${DOMINIO} non serve più contenuti SCORM`);

  // Come farebbe il browser, senza cookie: pagina, libreria, contenuto, avvio, progressi.
  const pagina = await fuori(pathname);
  verifica(pagina.stato === 200 && String(pagina.intestazioni["content-security-policy"]).endsWith(`frame-ancestors https://${DOMINIO}`), "il lettore si apre solo dentro Aula", String(pagina.intestazioni["content-security-policy"]));
  const { avvio } = JSON.parse(/id="dati">(.*?)<\/script>/s.exec(pagina.corpo.toString("utf8"))![1]!) as { avvio: string };
  const contenuto = await fuori(`${base}/file/${avvio}`);
  verifica((await fuori(`${base}/libreria`)).stato === 200 && contenuto.stato === 200 && contenuto.corpo.includes("Password e autenticazione"), "libreria e contenuto si caricano");
  verifica((await fuori(`${base}/avvio`, "")).stato === 204, "l'avvio si registra");
  const commit = await fuori(`${base}/commit`, JSON.stringify({ cmi: { core: { lesson_status: "passed", score: { raw: "100", min: "0", max: "100" } } } }));
  const salvato = sql("SELECT stato || ' ' || punteggio FROM tentativi_scorm WHERE allievo_id = 'ALL-0002' AND pacchetto_id = 'PKG-DEMO-001'");
  verifica(commit.stato === 200 && /^superato 100/.test(salvato), "i progressi arrivano nel database", `${commit.corpo.toString("utf8")} ${salvato}`);
  verifica((await fuori(`${base.slice(0, -2)}xx/lettore`)).stato === 404, "con un permesso falso non si apre nulla");

  const impostazioni = await chiedi("/amministrazione/impostazioni", { intestazioni: { cookie: cookie() } });
  verifica(impostazioni.corpo.includes(`su un indirizzo separato, https://${DOMINIO_SCORM}`), "Impostazioni conferma l'indirizzo separato");
  const senza = compose("exec", "-T", "-e", "AULA_SCORM_DOMINIO=", "caddy", "caddy", "adapt", "--config", "/etc/caddy/Caddyfile");
  verifica(senza.includes(DOMINIO) && !senza.includes(DOMINIO_SCORM), "senza secondo dominio la configurazione resta valida");
}

type Ricevuta = { ID: string; Subject: string; From: { Address: string; Name: string }; To: Array<{ Address: string }> };
/** Legge le caselle del server di posta di prova. */
const casella = (percorso: string, server = "posta"): unknown =>
  JSON.parse(nelWorker("node", "-e", `fetch("http://${server}:8025/api/v1/${percorso}").then((r) => r.text()).then(console.log)`));
const ricevute = (server?: string) => (casella("messages", server) as { messages: Ricevuta[] }).messages;

async function provaEmail() {
  passo("Email");
  const provaPosta = (indirizzo: string | null) =>
    docker([...COMPOSE, "exec", "-T", ...(indirizzo ? ["-e", `AULA_SMTP_URL=${indirizzo}`] : []), "worker", "node", "apps/worker/src/prova-posta.ts", CASELLA], { tollera: true });

  // In coda due inviti: uno a una casella che esiste, uno a un indirizzo dimostrativo.
  nelWorker("node", "packages/core/src/identita/crea-amministratore.ts", "Allieva Prova", CASELLA);
  nelWorker(
    "node", "--input-type=module", "-e",
    `import { getDb } from "/aula/packages/db/src/client.ts";
     import { mandaInvito } from "/aula/packages/core/src/identita/utenti.ts";
     const db = await getDb();
     for (const { id } of await db.query("SELECT id FROM utenti WHERE email IN ('${CASELLA}', 'prova@example.test')")) await mandaInvito(id, "AMM-DEMO", db);
     await db.chiudi();`,
  );

  const spedita = provaPosta(null);
  verifica(/^ok +Server/m.test(spedita) && /^ok +Messaggio/m.test(spedita), "collegamento cifrato, accesso e messaggio di prova", spedita);
  verifica(/^problema +SPF/m.test(spedita), "un dominio senza SPF viene segnalato", spedita);
  const vero = nelWorker("node", "--input-type=module", "-e", `import { verificaMittente } from "/aula/apps/worker/src/verifica-mittente.ts"; console.log(JSON.stringify(await verificaMittente("prova@gmail.com", [])))`);
  verifica((JSON.parse(vero) as Array<{ cosa: string; stato: string }>).filter((v) => v.cosa !== "DKIM").every((v) => v.stato === "ok"), "SPF e DMARC di un dominio vero (gmail.com) si leggono dal DNS", vero);
  const respinta = provaPosta(smtp("sbagliata"));
  verifica(/^problema +Server.*accesso rifiutato/m.test(respinta) && !respinta.includes("sbagliata"), "una password errata si riconosce e non viene stampata", respinta);
  const inChiaro = provaPosta("smtp://aula:prova@posta-in-chiaro:1025");
  verifica(/^problema +Server.*cifrato/m.test(inChiaro) && !inChiaro.includes("Messaggio"), "senza cifratura non spedisce", inChiaro);

  // Nessun comando: la coda la svuota il worker, che passa ogni minuto.
  const invito = await attendi("invito nella casella", () => ricevute().find((m) => m.Subject === "Il tuo accesso ad Aula"), 150);
  verifica(invito.From.Address === MITTENTE && invito.To[0]!.Address === CASELLA, `il worker spedisce la coda da solo, a nome di "${invito.From.Name}"`);
  const { Text: testo } = casella(`message/${invito.ID}`) as { Text: string };
  const [link] = new RegExp(`https://${DOMINIO}/invito/\\S+`).exec(testo) ?? [];
  verifica(!!link && (await chiedi(new URL(link).pathname)).corpo.includes("password"), "il link ricevuto per email si apre");
  const motivo = await attendi("scarto dell'indirizzo dimostrativo", () => sql("SELECT motivo FROM posta_in_uscita WHERE stato = 'scartata'"));
  verifica(motivo === "indirizzo dimostrativo", "agli indirizzi dimostrativi non spedisce", motivo);
  verifica(ricevute().length === 2 && ricevute("posta-in-chiaro").length === 0, "nessun messaggio di troppo");
}

try {
  const copie = path.join(cartella, "copie");
  await mkdir(copie);
  await chmod(copie, 0o777); // nel container scrive un altro utente; la cartella sopra è riservata
  await writeFile(
    variabili,
    [
      `AULA_DOMINIO=${DOMINIO}`, `AULA_SCORM_DOMINIO=${DOMINIO_SCORM}`, `AULA_IMMAGINE=${immagine}`, `AULA_PORTA_HTTP=${HTTP}`, `AULA_PORTA_HTTPS=${HTTPS}`,
      `POSTGRES_PASSWORD=${segreti.postgres}`, `AULA_SESSIONE_SEGRETO=${segreti.sessione}`,
      "RESTIC_REPOSITORY=/copie/archivio", `RESTIC_PASSWORD=${segreti.copia}`,
      `AULA_POSTA_MITTENTE=${MITTENTE}`, `AULA_SMTP_URL=${smtp(segreti.posta)}`, "",
    ].join("\n"),
    { mode: 0o600 },
  );
  // L'archivio "fuori sede" è una cartella di questo computer: sopravvive alla perdita dei volumi.
  const certificati = path.join(cartella, "certificati");
  await mkdir(certificati);
  await writeFile(
    aggiunte,
    JSON.stringify({
      services: {
        worker: { volumes: [`${copie}:/copie`, `${certificati}:/certificati:ro`], environment: { NODE_EXTRA_CA_CERTS: "/certificati/posta.crt" } },
        // Con "sans:" Mailpit genera da sé un certificato per quel nome.
        posta: {
          image: "axllent/mailpit:latest",
          environment: { MP_SMTP_AUTH: `aula:${segreti.posta}`, MP_SMTP_TLS_CERT: "sans:posta", MP_SMTP_TLS_KEY: "sans:posta", MP_SMTP_REQUIRE_STARTTLS: "true" },
        },
        "posta-in-chiaro": { image: "axllent/mailpit:latest", environment: { MP_SMTP_AUTH_ACCEPT_ANY: "true", MP_SMTP_AUTH_ALLOW_INSECURE: "true" } },
      },
    }),
  );

  passo(`Costruzione e avvio (${progetto}): la prima volta servono alcuni minuti`);
  docker([...COMPOSE, "build", "web"], { mostra: true });
  // Il worker si fida del server di posta solo se ne conosce il certificato: va letto prima di avviarlo.
  docker([...COMPOSE, "up", "-d", "posta"], { mostra: true });
  await writeFile(path.join(certificati, "posta.crt"), await attendi("certificato del server di posta", () => compose("exec", "-T", "posta", "sh", "-c", "cat /tmp/.mailpit-*-public.pem")));
  docker([...COMPOSE, "up", "-d", "--no-build"], { mostra: true });

  passo("HTTPS");
  autorita = await attendi("certificato", () => compose("exec", "-T", "caddy", "cat", "/data/caddy/pki/authorities/local/root.crt"));
  const accesso = await attendi("pagina di accesso", async () => {
    const r = await chiedi("/accesso");
    return r.stato === 200 ? r : null;
  });
  verifica(accesso.corpo.includes("Accedi"), "la pagina di accesso risponde, con un certificato valido");
  verifica(!accesso.corpo.includes("Prova con un utente demo"), "gli utenti dimostrativi non compaiono");
  verifica(/max-age=\d+/.test(accesso.intestazioni["strict-transport-security"] ?? ""), "il browser userà sempre HTTPS");
  const semplice = await chiedi("/accesso", { sicuro: false });
  verifica(semplice.stato === 308 && (semplice.intestazioni.location ?? "").startsWith("https://"), "http:// porta a https://");
  verifica(docker(["port", `${progetto}-postgres-1`], { tollera: true }) === "", "il database non è raggiungibile da fuori");

  passo("Dati demo e caricamento di un file da 12 MB");
  compose("run", "--rm", "-T", "prepara", "node", "packages/db/src/prepara.ts");
  const file = randomBytes(12 * 1024 * 1024);
  const caricato = await chiedi("/api/file?corso=CRS-DEMO-001", {
    metodo: "POST", corpo: file,
    intestazioni: { cookie: cookie(), "content-length": String(file.length), "x-nome-file": "dispensa.pdf", "sec-fetch-site": "same-origin" },
  });
  verifica(caricato.stato === 200, "il file si carica", `${caricato.stato} ${caricato.corpo.toString("utf8").slice(0, 200)}`);
  const { url: indirizzoFile } = JSON.parse(caricato.corpo.toString("utf8")) as { url: string };
  const riletto = await chiedi(indirizzoFile, { intestazioni: { cookie: cookie() } });
  verifica(impronta(riletto.corpo) === impronta(file), "si rilegge identico", `${riletto.stato}, ${riletto.corpo.length} byte`);

  const amministratore = nelWorker("node", "packages/core/src/identita/crea-amministratore.ts", "Nome Prova", "prova@example.test");
  const [invito] = new RegExp(`https://${DOMINIO}/invito/\\S+`).exec(amministratore) ?? [];
  verifica(!!invito && (await chiedi(new URL(invito).pathname)).corpo.includes("password"), "il link del primo amministratore si apre");

  const prove = { scorm: provaScorm, email: provaEmail, backup: provaBackup };
  for (const parte of PARTI) if (solo === undefined || solo === parte) await prove[parte]();
  console.log(solo === undefined ? "\nPROVA RIUSCITA" : `\nPROVA RIUSCITA (solo ${solo})`);

  async function provaBackup() {
    passo("Backup, copia fuori sede e prova di ripristino");
    const backup = await eseguiJob("backup-notturno", "backup_notturno");
    verifica(backup.esito === "riuscito", "backup dal worker", JSON.stringify(backup));
    const senzaArchivio = await eseguiJob("copia-fuori-sede", "copia_fuori_sede");
    verifica(senzaArchivio.esito === "fallita" && /restic init/.test(String(senzaArchivio.errore)), "senza archivio la copia dice cosa fare", JSON.stringify(senzaArchivio));
    nelWorker("restic", "init");
    const copia = await eseguiJob("copia-fuori-sede", "copia_fuori_sede");
    verifica(copia.esito === "riuscita", "copia fuori sede", JSON.stringify(copia));
    for (const origine of [[], ["--fuori-sede"]]) {
      const prova = JSON.parse(nelWorker("node", "apps/worker/src/prova-ripristino.ts", ...origine)) as { esito: string; righe: number; tabelle: number; origine: string; problemi: string[] };
      verifica(prova.esito === "riuscita", `prova di ripristino da ${prova.origine}: ${prova.righe} righe in ${prova.tabelle} tabelle`, prova.problemi.join("; "));
  }
  verifica(sql("SELECT count(*) FROM pg_database WHERE datname LIKE 'aula_prova_%'") === "0", "i database provvisori sono stati eliminati");
  const pagina = await chiedi("/amministrazione/impostazioni", { intestazioni: { cookie: cookie() } });
  verifica(pagina.stato === 200 && pagina.corpo.includes("Ultima copia fuori sede"), "gli esiti si leggono in Impostazioni", String(pagina.stato));

  passo("Perdita del server: si eliminano database e file, resta solo la copia fuori sede");
  // audit_log è escluso: dopo il backup ci si è scritto ancora.
  const TABELLE = ["utenti", "allievi", "iscrizioni", "presenze_live", "eventi_fruizione", "tentativi_scorm", "attestati", "file_caricati"];
  const fotografia = () => TABELLE.map((t) => `${t} ${sql(`SELECT count(*) || ' ' || coalesce(md5(string_agg(r, '|' ORDER BY r)), '') FROM (SELECT t::text AS r FROM ${t} t) x`)}`).join("\n");
  const prima = fotografia();
  compose("down");
  docker(["volume", "rm", `${progetto}_postgres-dati`, `${progetto}_aula-dati`, `${progetto}_aula-backup`]);

  // Gli stessi comandi di docs/INSTALLAZIONE.md, "Ripristinare Aula su un server nuovo".
  compose("run", "--rm", "-T", "worker", "restic", "restore", "latest", "--host", "aula", "--tag", "aula", "--target", "/backup");
  compose("run", "--rm", "-T", "worker", "node", "apps/worker/src/ripristina.ts", "/backup");
  compose("run", "--rm", "-T", "worker", "cp", "-R", "/backup/file", "/backup/scorm", "/dati/");
  docker([...COMPOSE, "up", "-d", "--no-build"], { mostra: true });
  await attendi("Aula di nuovo accesa", async () => (await chiedi("/accesso")).stato === 200);
  verifica(fotografia() === prima, `stessi dati in ${TABELLE.length} tabelle`);
  const dopo = await chiedi(indirizzoFile, { intestazioni: { cookie: cookie() } });
  verifica(impronta(dopo.corpo) === impronta(file), "il file caricato è identico", `${dopo.stato}, ${dopo.corpo.length} byte`);
  verifica((await eseguiJob("backup-notturno", "backup_notturno")).esito === "riuscito", "il backup successivo è completo");
  }
} catch (errore) {
  console.error(`\n${errore instanceof Error ? errore.message : String(errore)}`);
  console.error("\n--- ultime righe dei servizi");
  console.error(docker([...COMPOSE, "logs", "--no-color", "--tail", "40"], { tollera: true }));
  console.error("\nPROVA NON RIUSCITA");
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
