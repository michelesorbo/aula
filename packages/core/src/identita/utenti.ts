// Account: creazione, modifica, inviti, accesso con password.
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../../../db/src/client.ts";
import type { Regione } from "../regioni/tipi.ts";
import { accodaPosta, postaAttiva } from "../posta/coda.ts";
import { ErroreUtente } from "../errori.ts";
import { registraAudit } from "../registro.ts";
import { entroIlLimite, inFila } from "./limiti.ts";
import { cifraPassword, problemaPassword, verificaPassword } from "./password.ts";

export { ErroreUtente };
export type Ruolo = "allievo" | "docente" | "amministratore" | "ispettore";
export const RUOLI: readonly Ruolo[] = ["allievo", "docente", "amministratore", "ispettore"];

const PREFISSI: Record<Ruolo, string> = { allievo: "ALL", docente: "DOC", amministratore: "AMM", ispettore: "ISP" };

export type Utente = {
  id: string;
  ruolo: Ruolo;
  nome: string;
  email: string;
  stato: "attivo" | "sospeso";
  versione_sessione: number;
  ambito_regione: Regione | null;
  valido_fino: string | null;
};

export type DatiUtente = {
  nome: string;
  email: string;
  codiceFiscale?: string | null;
  dataNascita?: string | null;
  luogoNascita?: string | null;
  telefono?: string | null;
  ambitoRegione?: Regione | null;
  validoFino?: string | null;
};

const FORMATO_EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
const FORMATO_CF = /^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/;

/** Formato e carattere di controllo del codice fiscale. */
export function codiceFiscaleValido(valore: string): boolean {
  const cf = valore.toUpperCase();
  if (!FORMATO_CF.test(cf)) return false;
  const dispari = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
  let somma = 0;
  for (let i = 0; i < 15; i++) {
    const c = cf.charCodeAt(i);
    const n = c >= 65 ? c - 65 : c - 48;
    somma += i % 2 === 0 ? dispari[n]! : n;
  }
  return String.fromCharCode(65 + (somma % 26)) === cf[15];
}

function ripulisci(dati: DatiUtente): DatiUtente {
  const nome = dati.nome.replace(/\s+/g, " ").trim();
  const email = dati.email.trim().toLowerCase();
  const cf = dati.codiceFiscale?.replace(/\s/g, "").toUpperCase() || null;
  if (nome.length < 2 || nome.length > 120) throw new ErroreUtente("Scrivi nome e cognome.");
  // Il nome finisce in notifiche, email e attestati: non deve poter portare un link.
  if (/[<>@/\\]|\bwww\.|https?:/i.test(nome)) throw new ErroreUtente("Nel nome scrivi solo nome e cognome, senza indirizzi o simboli.");
  if (!FORMATO_EMAIL.test(email)) throw new ErroreUtente(`Indirizzo email non valido: ${email || "(vuoto)"}`);
  if (cf && !codiceFiscaleValido(cf)) throw new ErroreUtente(`Codice fiscale non valido: ${cf}`);
  return { ...dati, nome, email, codiceFiscale: cf };
}

async function nuovoCodice(ruolo: Ruolo, tx: Db): Promise<string> {
  // Un solo codice alla volta per ruolo, anche con più richieste insieme.
  await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`aula.codice.${ruolo}`]);
  const [{ n }] = (await tx.query<{ n: number }>(
    "SELECT coalesce(max(substring(id FROM 5)::int), 0)::int AS n FROM utenti WHERE id ~ $1",
    [`^${PREFISSI[ruolo]}-[0-9]{4,8}$`],
  )) as [{ n: number }];
  // Quattro cifre, di più quando servono: ALL-0001 … ALL-9999, ALL-10000.
  if (n >= 99_999_999) throw new ErroreUtente("Codici esauriti per questo ruolo.");
  return `${PREFISSI[ruolo]}-${String(n + 1).padStart(4, "0")}`;
}

async function scriviDati(tx: Db, id: string, ruolo: Ruolo, d: DatiUtente): Promise<void> {
  if (ruolo === "allievo") {
    // I trigger su allievi e docenti aggiornano `utenti`.
    await tx.query(
      `INSERT INTO allievi (id, nome, email, codice_fiscale, data_nascita, luogo_nascita, telefono)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET nome = $2, email = $3, codice_fiscale = $4, data_nascita = $5, luogo_nascita = $6, telefono = $7`,
      [id, d.nome, d.email, d.codiceFiscale ?? null, d.dataNascita || null, d.luogoNascita || null, d.telefono || null],
    );
  } else if (ruolo === "docente") {
    await tx.query(
      "INSERT INTO docenti (id, nome, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET nome = $2, email = $3",
      [id, d.nome, d.email],
    );
  } else {
    await tx.query(
      `INSERT INTO utenti (id, ruolo, nome, email, ambito_regione, valido_fino) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET nome = $3, email = $4, ambito_regione = $5, valido_fino = $6`,
      [id, ruolo, d.nome, d.email, ruolo === "ispettore" ? (d.ambitoRegione ?? null) : null, d.validoFino || null],
    );
  }
}

async function emailLibera(tx: Db, email: string, escluso: string | null): Promise<void> {
  const presenti = await tx.query("SELECT 1 FROM utenti WHERE lower(email) = $1 AND ($2::text IS NULL OR id <> $2)", [email, escluso]);
  if (presenti.length > 0) throw new ErroreUtente(`Esiste già un utente con l'email ${email}.`);
}

export async function creaUtente(ruolo: Ruolo, dati: DatiUtente, attore: string, db: Db): Promise<string> {
  const puliti = ripulisci(dati);
  return db.transazione(async (tx) => {
    const id = await nuovoCodice(ruolo, tx);
    await emailLibera(tx, puliti.email, null);
    await scriviDati(tx, id, ruolo, puliti);
    await registraAudit(tx, attore, "crea_utente", { utenteId: id, ruolo });
    return id;
  });
}

export async function aggiornaUtente(id: string, dati: DatiUtente, attore: string, db: Db): Promise<void> {
  const puliti = ripulisci(dati);
  await db.transazione(async (tx) => {
    const [utente] = await tx.query<{ ruolo: Ruolo; email: string }>("SELECT ruolo, email FROM utenti WHERE id = $1 FOR UPDATE", [id]);
    if (!utente) throw new ErroreUtente("Utente non trovato.");
    await emailLibera(tx, puliti.email, id);
    await scriviDati(tx, id, utente.ruolo, puliti);
    // Chi ha ricevuto un link al vecchio indirizzo non deve poterlo usare.
    if (utente.email.toLowerCase() !== puliti.email) await annullaInviti(tx, id);
    await registraAudit(tx, attore, "modifica_utente", { utenteId: id });
  });
}

/** Sospende o riattiva. La sospensione chiude subito le sessioni aperte. */
export async function cambiaStatoUtente(id: string, stato: "attivo" | "sospeso", attore: string, db: Db): Promise<void> {
  if (id === attore) throw new ErroreUtente("Non puoi sospendere il tuo stesso account.");
  await db.transazione(async (tx) => {
    const righe = await tx.query(
      "UPDATE utenti SET stato = $2, versione_sessione = versione_sessione + 1 WHERE id = $1 RETURNING id",
      [id, stato],
    );
    if (righe.length === 0) throw new ErroreUtente("Utente non trovato.");
    await registraAudit(tx, attore, stato === "sospeso" ? "sospendi_utente" : "riattiva_utente", { utenteId: id });
  });
}

// --- Inviti --------------------------------------------------------------------

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const ORE_INVITO = 72;
/** Chi chiede da sé una nuova password apre la posta subito: il link può durare poco. */
export const ORE_RECUPERO = 4;
export const oreInvito = (utenteId: string, richiestoDa: string, scopo: ScopoInvito): number => (scopo === "password" && utenteId === richiestoDa ? ORE_RECUPERO : ORE_INVITO);
/** Attesa tra due link mandati per email allo stesso utente. */
const MINUTI_TRA_LINK = 5;
/** Link al giorno che si possono far partire senza la segreteria. */
const LINK_AL_GIORNO = 5;
type ScopoInvito = "password" | "email";

/** Annulla i link non ancora usati, tutti o solo quelli con lo scopo indicato. */
async function annullaInviti(tx: Db, utenteId: string, scopo: ScopoInvito | null = null): Promise<void> {
  await tx.query("DELETE FROM inviti WHERE utente_id = $1 AND usato_il IS NULL AND ($2::text IS NULL OR scopo = $2)", [utenteId, scopo]);
}

/**
 * Crea un link monouso per scegliere la password o confermare l'indirizzo. Se lo
 * crea la segreteria, quelli precedenti con lo stesso scopo non valgono più. Se lo
 * chiede l'utente restano validi: "password dimenticata" la può premere chiunque
 * conosca l'email, e non deve poter annullare il link di un altro. `email` solo se
 * il link viene spedito lì: usarlo dimostra di ricevere quella posta.
 */
export async function creaInvito(
  utenteId: string,
  attore: string,
  db: Db,
  { scopo = "password", email = null }: { scopo?: ScopoInvito; email?: string | null } = {},
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.transazione(async (tx) => {
    const [utente] = await tx.query("SELECT 1 FROM utenti WHERE id = $1", [utenteId]);
    if (!utente) throw new ErroreUtente("Utente non trovato.");
    if (attore !== utenteId) {
      if (scopo === "password") await prendiInCarico(tx, utenteId, attore);
      await annullaInviti(tx, utenteId, scopo);
    }
    await tx.query(
      "INSERT INTO inviti (token_hash, utente_id, scade_il, creato_da, scopo, email) VALUES ($1, $2, now() + make_interval(hours => $3), $4, $5, $6)",
      [hashToken(token), utenteId, oreInvito(utenteId, attore, scopo), attore, scopo, email],
    );
    await registraAudit(tx, attore, "crea_invito", { utenteId, scopo, perEmail: email !== null });
  });
  return token;
}

/** Account creato da chi si è registrato da solo, che non ha mai dimostrato di ricevere quella posta. */
export const DA_CONFERMARE = "(origine = 'registrazione' AND email_verificata_il IS NULL)";

/**
 * La segreteria fa suo un account registrato da qualcuno con quell'email, mai
 * confermata: potrebbe non essere la persona vera. Password e sessioni non valgono
 * più, e si rientra con il link che manda la segreteria. Falso se non serviva.
 */
async function prendiInCarico(tx: Db, utenteId: string, attore: string): Promise<boolean> {
  const presi = await tx.query(
    `UPDATE utenti SET password_hash = NULL, versione_sessione = versione_sessione + 1, origine = 'segreteria' WHERE id = $1 AND ${DA_CONFERMARE} RETURNING id`,
    [utenteId],
  );
  if (presi.length === 0) return false;
  await annullaInviti(tx, utenteId);
  await registraAudit(tx, attore, "prende_in_carico_utente", { utenteId });
  return true;
}

const SQL_INVITO = `SELECT u.id, u.nome, u.ruolo FROM inviti i JOIN utenti u ON u.id = i.utente_id
  WHERE i.token_hash = $1 AND i.scopo = $2 AND i.usato_il IS NULL AND i.scade_il > now() AND u.stato = 'attivo'
    AND (i.email IS NULL OR lower(i.email) = lower(u.email))`;

export async function leggiInvito(token: string, db: Db, scopo: ScopoInvito = "password"): Promise<{ id: string; nome: string; ruolo: Ruolo } | null> {
  const [riga] = await db.query<{ id: string; nome: string; ruolo: Ruolo }>(SQL_INVITO, [hashToken(token), scopo]);
  return riga ?? null;
}

/** Consuma il link e annulla gli altri con lo stesso scopo. Se era arrivato per email, l'indirizzo risulta confermato. */
async function consumaInvito(token: string, scopo: ScopoInvito, tx: Db): Promise<string | null> {
  // Prima la riga dell'utente e poi il link, come fa la segreteria: al contrario i due si aspetterebbero a vicenda.
  await tx.query("SELECT 1 FROM utenti WHERE id = (SELECT utente_id FROM inviti WHERE token_hash = $1) FOR UPDATE", [hashToken(token)]);
  const [invito] = await tx.query<{ id: string }>(`${SQL_INVITO} FOR UPDATE OF i`, [hashToken(token), scopo]);
  if (!invito) return null;
  const [usato] = await tx.query<{ email: string | null }>("UPDATE inviti SET usato_il = now() WHERE token_hash = $1 RETURNING email", [hashToken(token)]);
  await annullaInviti(tx, invito.id, scopo);
  if (usato!.email) {
    await tx.query("UPDATE utenti SET email_verificata_il = now() WHERE id = $1 AND lower(email) = lower($2) AND email_verificata_il IS NULL", [invito.id, usato!.email]);
  }
  return invito.id;
}

async function limitaCambi(utenteId: string, db: Db): Promise<void> {
  if (!(await entroIlLimite("(cambio password)", utenteId, { massimo: 10, minuti: MINUTI_BLOCCO }, db))) {
    throw new ErroreUtente(`Troppi tentativi: riprova tra ${MINUTI_BLOCCO} minuti.`);
  }
}

export async function usaInvito(token: string, password: string, db: Db): Promise<string> {
  const problema = problemaPassword(password);
  if (problema) throw new ErroreUtente(problema);
  const nonValido = "Il link non è più valido: chiedine uno nuovo.";
  // Prima il link, poi il calcolo: con link inventati si potrebbe tenere occupato il server.
  const invito = await leggiInvito(token, db);
  if (!invito) throw new ErroreUtente(nonValido);
  await limitaCambi(invito.id, db);
  const cifrata = await cifraPassword(password);
  return db.transazione(async (tx) => {
    const id = await consumaInvito(token, "password", tx);
    if (!id) throw new ErroreUtente(nonValido);
    await tx.query("UPDATE utenti SET password_hash = $2, versione_sessione = versione_sessione + 1 WHERE id = $1", [id, cifrata]);
    await registraAudit(tx, id, "imposta_password", {});
    return id;
  });
}

/**
 * Conferma l'indirizzo con il link ricevuto per email. Un account creato da chi si è registrato
 * da solo lo conferma chi è entrato con quell'account (`collegato`): ricevere la posta non
 * basta, perché la password potrebbe averla scelta un altro con l'email di chi la riceve.
 */
export async function confermaEmail(token: string, collegato: string | null, db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    const invito = await leggiInvito(token, tx, "email");
    if (invito && invito.id !== collegato && (await tx.query(`SELECT 1 FROM utenti WHERE id = $1 AND ${DA_CONFERMARE}`, [invito.id])).length > 0) {
      throw new ErroreUtente("Prima entra in Aula con la password che hai scelto, poi riapri il link. Non ti sei registrato tu? Usa «password dimenticata»: scegli una password tua e quella di prima non vale più.");
    }
    const id = await consumaInvito(token, "email", tx);
    if (!id) throw new ErroreUtente("Il link non è più valido: chiedine uno nuovo dal tuo profilo.");
    await registraAudit(tx, id, "conferma_email", {});
  });
}

// --- Link per email --------------------------------------------------------------

/** Link già partiti: nessuno deve poter riempire di messaggi la casella di un altro. */
async function linkPartiti(utenteId: string, tipo: "invito" | "conferma_email", tx: Db): Promise<{ recente: boolean; troppi: boolean }> {
  await tx.query("SELECT 1 FROM utenti WHERE id = $1 FOR UPDATE", [utenteId]);
  const [conti] = await tx.query<{ recenti: number; oggi: number }>(
    `SELECT count(*) FILTER (WHERE creata_il > now() - make_interval(mins => $3))::int AS recenti, count(*)::int AS oggi
       FROM posta_in_uscita WHERE utente_id = $1 AND tipo = $2 AND creata_il > now() - interval '24 hours'`,
    [utenteId, tipo, MINUTI_TRA_LINK],
  );
  return { recente: conti!.recenti > 0, troppi: conti!.oggi >= LINK_AL_GIORNO };
}

/** Manda per email il link per scegliere la password (lo chiede la segreteria). */
export async function mandaInvito(utenteId: string, attore: string, db: Db): Promise<void> {
  if (!postaAttiva()) throw new ErroreUtente("L'invio di email non è attivo.");
  await db.transazione(async (tx) => {
    if ((await linkPartiti(utenteId, "invito", tx)).recente) throw new ErroreUtente(`Un link è già partito: aspetta ${MINUTI_TRA_LINK} minuti prima di rimandarlo.`);
    await prendiInCarico(tx, utenteId, attore);
    if ((await accodaPosta(tx, [utenteId], "invito", {}, attore)) === 0) throw new ErroreUtente("Utente non trovato o sospeso.");
    await registraAudit(tx, attore, "manda_invito", { utenteId });
  });
}

/** Rimanda all'utente il link per confermare il suo indirizzo. */
export async function mandaConfermaEmail(utenteId: string, db: Db): Promise<void> {
  if (!postaAttiva()) throw new ErroreUtente("L'invio di email non è attivo.");
  await db.transazione(async (tx) => {
    const { recente, troppi } = await linkPartiti(utenteId, "conferma_email", tx);
    if (troppi) throw new ErroreUtente("Ti abbiamo già scritto più volte oggi: guarda nella posta indesiderata o chiedi alla segreteria.");
    if (recente) throw new ErroreUtente(`Ti abbiamo appena scritto: guarda anche nella posta indesiderata, o riprova tra ${MINUTI_TRA_LINK} minuti.`);
    await accodaPosta(tx, [utenteId], "conferma_email", {}, utenteId);
  });
}

const RECUPERI_PER_INDIRIZZO = 30;

/**
 * Password dimenticata. Non rivela se l'email esiste: chi chiama mostra sempre lo
 * stesso messaggio. La password attuale resta valida finché il link non si usa.
 */
export async function chiediNuovaPassword(email: string, indirizzo: string, db: Db): Promise<void> {
  if (!postaAttiva()) throw new ErroreUtente("L'invio di email non è attivo: chiedi un link alla segreteria.");
  if (!(await entroIlLimite("(recupero password)", indirizzo, { massimo: RECUPERI_PER_INDIRIZZO, minuti: MINUTI_BLOCCO }, db))) {
    throw new ErroreUtente(`Troppe richieste: riprova tra ${MINUTI_BLOCCO} minuti.`);
  }
  await db.transazione(async (tx) => {
    const [utente] = await tx.query<{ id: string }>("SELECT id FROM utenti WHERE lower(email) = $1 AND stato = 'attivo'", [email.trim().toLowerCase().slice(0, 200)]);
    if (!utente) return;
    const { recente, troppi } = await linkPartiti(utente.id, "invito", tx);
    if (recente || troppi) return;
    await accodaPosta(tx, [utente.id], "invito", {}, utente.id);
    await registraAudit(tx, utente.id, "chiede_nuova_password", {});
  });
}

export async function cambiaPassword(utenteId: string, attuale: string, nuova: string, db: Db): Promise<void> {
  await limitaCambi(utenteId, db);
  const [utente] = await db.query<{ password_hash: string | null }>("SELECT password_hash FROM utenti WHERE id = $1", [utenteId]);
  if (!utente || !(await verificaPassword(attuale, utente.password_hash))) throw new ErroreUtente("La password attuale non è corretta.");
  const problema = problemaPassword(nuova);
  if (problema) throw new ErroreUtente(problema);
  const cifrata = await cifraPassword(nuova);
  await db.transazione(async (tx) => {
    await tx.query("UPDATE utenti SET password_hash = $2, versione_sessione = versione_sessione + 1 WHERE id = $1", [utenteId, cifrata]);
    await annullaInviti(tx, utenteId, "password");
    await registraAudit(tx, utenteId, "cambia_password", {});
  });
}

// --- Accesso -------------------------------------------------------------------

const MINUTI_BLOCCO = 15;
// Pochi errori per la stessa persona dallo stesso posto. Il limite sulla sola email è
// più alto: con uno basso chiunque potrebbe chiudere fuori un altro sbagliando apposta.
const ERRORI_PER_PERSONA = 5;
const ERRORI_PER_EMAIL = 50;
// Un'aula intera esce spesso con un solo indirizzo, e contano anche gli accessi in corso: il
// limite sta sopra la fila delle password, così una sede che entra tutta insieme non si blocca.
const ERRORI_PER_INDIRIZZO = 200;
const GIORNI_INDIRIZZO_NOTO = 30;

const CAMPI = "id, ruolo, nome, email, stato, versione_sessione, ambito_regione, valido_fino::text";
export const utenteAttivo = (u: Utente, oggi = new Date().toISOString().slice(0, 10)) =>
  u.stato === "attivo" && (u.valido_fino === null || u.valido_fino >= oggi);

export async function trovaUtente(id: string, db: Db): Promise<Utente | null> {
  const [utente] = await db.query<Utente>(`SELECT ${CAMPI} FROM utenti WHERE id = $1`, [id]);
  return utente ?? null;
}

/**
 * Controlla i limiti e segna subito il tentativo come fallito: diventa riuscito solo se
 * la password è giusta. Contare dopo lascerebbe passare molte richieste insieme.
 */
async function prenotaTentativo(email: string, indirizzo: string, db: Db): Promise<string> {
  const id = await db.transazione(async (tx) => {
    // Sempre in quest'ordine: due accessi insieme non si fermano a vicenda.
    await inFila(`email.${email}`, tx);
    await inFila(`indirizzo.${indirizzo}`, tx);
    const [errori] = await tx.query<{ persona: number; email: number; indirizzo: number }>(
      `SELECT count(*) FILTER (WHERE email = $1 AND indirizzo = $2)::int AS persona,
              count(*) FILTER (WHERE email = $1)::int AS email, count(*) FILTER (WHERE indirizzo = $2)::int AS indirizzo
         FROM tentativi_accesso
        WHERE NOT riuscito AND avvenuto_il > now() - make_interval(mins => $3) AND (email = $1 OR indirizzo = $2)`,
      [email, indirizzo, MINUTI_BLOCCO],
    );
    if (errori!.persona >= ERRORI_PER_PERSONA || errori!.indirizzo >= ERRORI_PER_INDIRIZZO) return null;
    if (errori!.email >= ERRORI_PER_EMAIL) {
      // Da dove la persona è già entrata di recente si passa comunque.
      const noto = await tx.query(
        `SELECT 1 FROM tentativi_accesso WHERE email = $1 AND indirizzo = $2 AND riuscito
            AND avvenuto_il > now() - make_interval(days => $3) LIMIT 1`,
        [email, indirizzo, GIORNI_INDIRIZZO_NOTO],
      );
      if (noto.length === 0) return null;
    }
    const [nuovo] = await tx.query<{ id: string }>(
      "INSERT INTO tentativi_accesso (email, indirizzo, riuscito) VALUES ($1, $2, false) RETURNING id::text",
      [email, indirizzo],
    );
    return nuovo!.id;
  });
  if (id === null) throw new ErroreUtente(`Troppi tentativi: riprova tra ${MINUTI_BLOCCO} minuti.`);
  return id;
}

/** Verifica email e password. Lo stesso messaggio per ogni errore: non si rivela quali email esistono. */
export async function autentica(email: string, password: string, indirizzo: string, db: Db): Promise<Utente> {
  const chiave = email.trim().toLowerCase().slice(0, 200);
  const tentativo = await prenotaTentativo(chiave, indirizzo, db);
  const [utente] = await db.query<Utente & { password_hash: string | null }>(
    `SELECT ${CAMPI}, password_hash FROM utenti WHERE lower(email) = $1`,
    [chiave],
  );
  let corretta: boolean;
  try {
    corretta = await verificaPassword(password, utente?.password_hash ?? null);
  } catch (errore) {
    // Password non controllata, per esempio perché la fila è piena: non è un errore di chi entra.
    await db.query("DELETE FROM tentativi_accesso WHERE id = $1::bigint", [tentativo]);
    throw errore;
  }
  if (!corretta || !utente || !utenteAttivo(utente)) throw new ErroreUtente("Email o password non corrette.");
  await db.query("UPDATE tentativi_accesso SET riuscito = true WHERE id = $1::bigint", [tentativo]);
  await db.query("UPDATE utenti SET ultimo_accesso = now() WHERE id = $1", [utente.id]);
  await registraAudit(db, utente.id, "accesso", { ruolo: utente.ruolo });
  const { password_hash: _password, ...pubblico } = utente;
  return pubblico;
}

// --- Registrazione autonoma ------------------------------------------------------

const REGISTRAZIONI_PER_INDIRIZZO = 30;

/**
 * Account da allievo creato da chi si iscrive da solo. Un'email già presente non
 * viene mai toccata: altrimenti chiunque potrebbe prendersi l'account di un altro.
 * Se la posta è attiva parte il messaggio per confermare l'indirizzo.
 */
export async function registraAllievo(dati: { nome: string; email: string; password: string }, indirizzo: string, db: Db): Promise<Utente> {
  const problema = problemaPassword(dati.password);
  if (problema) throw new ErroreUtente(problema);
  // Contano tutte, riuscite e no: si limita anche chi prova molte email per sapere quali esistono.
  if (!(await entroIlLimite("(registrazione)", indirizzo, { massimo: REGISTRAZIONI_PER_INDIRIZZO, minuti: MINUTI_BLOCCO }, db))) {
    throw new ErroreUtente(`Troppe registrazioni: riprova tra ${MINUTI_BLOCCO} minuti.`);
  }
  const cifrata = await cifraPassword(dati.password);
  return db.transazione(async (tx) => {
    const id = await creaUtente("allievo", { nome: dati.nome, email: dati.email }, "registrazione", tx);
    await tx.query("UPDATE utenti SET password_hash = $2, ultimo_accesso = now(), origine = 'registrazione' WHERE id = $1", [id, cifrata]);
    await accodaPosta(tx, [id], "conferma_email", {}, id);
    return (await trovaUtente(id, tx))!;
  });
}

// --- Importazione --------------------------------------------------------------

/** `ripresi`: account registrati con un'email mai confermata, passati alla segreteria. Come i `creati`, aspettano un link. */
export type EsitoImportazione = { creati: string[]; ripresi: string[]; iscritti: number; errori: Array<{ riga: number; messaggio: string }> };

/**
 * Un account registrato con quell'email e mai confermato passa alla segreteria, con il nome
 * scritto da lei; il resto della scheda non si perde. O tutto o niente: con un dato sbagliato
 * nell'elenco l'account resta com'era.
 */
async function riprendiDaElenco(id: string, dati: DatiUtente, attore: string, db: Db): Promise<boolean> {
  return db.transazione(async (tx) => {
    if (!(await prendiInCarico(tx, id, attore))) return false;
    const [scheda] = await tx.query<{ codiceFiscale: string | null; dataNascita: string | null; luogoNascita: string | null; telefono: string | null }>(
      `SELECT codice_fiscale AS "codiceFiscale", data_nascita::text AS "dataNascita", luogo_nascita AS "luogoNascita", telefono FROM allievi WHERE id = $1`,
      [id],
    );
    await aggiornaUtente(id, { ...scheda, ...dati, codiceFiscale: dati.codiceFiscale || scheda!.codiceFiscale }, attore, tx);
    return true;
  });
}

/**
 * Importa allievi da righe già lette dal CSV (nome, email, codice fiscale) e,
 * se indicata, li iscrive a un'edizione. Chi esiste già viene solo iscritto.
 */
export async function importaAllievi(
  righe: ReadonlyArray<Record<string, string>>,
  edizioneId: string | null,
  attore: string,
  db: Db,
): Promise<EsitoImportazione> {
  const esito: EsitoImportazione = { creati: [], ripresi: [], iscritti: 0, errori: [] };
  for (const [indice, riga] of righe.entries()) {
    try {
      const nome = riga["nome"] && riga["cognome"] ? `${riga["nome"]} ${riga["cognome"]}` : (riga["nome e cognome"] ?? riga["nome"] ?? "");
      const email = (riga["email"] ?? "").trim().toLowerCase();
      const [presente] = await db.query<{ id: string; ruolo: Ruolo }>("SELECT id, ruolo FROM utenti WHERE lower(email) = $1", [email]);
      if (presente && presente.ruolo !== "allievo") throw new ErroreUtente(`${email} appartiene a un utente con un altro ruolo.`);
      const dati = { nome, email, codiceFiscale: riga["codice fiscale"] ?? riga["codice_fiscale"] ?? null };
      const id = presente?.id ?? (await creaUtente("allievo", dati, attore, db));
      if (!presente) esito.creati.push(id);
      else if (await riprendiDaElenco(id, dati, attore, db)) esito.ripresi.push(id);
      if (edizioneId) {
        const nuove = await db.query(
          `INSERT INTO iscrizioni (edizione_id, allievo_id) VALUES ($1, $2)
           ON CONFLICT (edizione_id, allievo_id) DO UPDATE SET chiusa_il = NULL, origine = 'segreteria' WHERE iscrizioni.chiusa_il IS NOT NULL RETURNING allievo_id`,
          [edizioneId, id],
        );
        esito.iscritti += nuove.length;
      }
    } catch (errore) {
      if (!(errore instanceof ErroreUtente)) throw errore;
      esito.errori.push({ riga: indice + 2, messaggio: errore.message });
    }
  }
  await registraAudit(db, attore, "importa_allievi", { creati: esito.creati.length, ripresi: esito.ripresi.length, iscritti: esito.iscritti, errori: esito.errori.length, edizioneId });
  return esito;
}
