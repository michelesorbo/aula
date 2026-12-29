// Account: creazione, modifica, inviti, accesso con password.
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../../../db/src/client.ts";
import type { Regione } from "../regioni/tipi.ts";
import { registraAudit } from "../registro.ts";
import { cifraPassword, problemaPassword, verificaPassword } from "./password.ts";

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

/** Errore da mostrare così com'è a chi usa la piattaforma. */
export class ErroreUtente extends Error {
  constructor(messaggio: string) {
    super(messaggio);
    this.name = "ErroreUtente";
  }
}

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
  if (!FORMATO_EMAIL.test(email)) throw new ErroreUtente(`Indirizzo email non valido: ${email || "(vuoto)"}`);
  if (cf && !codiceFiscaleValido(cf)) throw new ErroreUtente(`Codice fiscale non valido: ${cf}`);
  return { ...dati, nome, email, codiceFiscale: cf };
}

async function nuovoCodice(ruolo: Ruolo, tx: Db): Promise<string> {
  // Un solo codice alla volta per ruolo, anche con più richieste insieme.
  await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`aula.codice.${ruolo}`]);
  const [{ n }] = (await tx.query<{ n: number }>(
    "SELECT coalesce(max(substring(id FROM 5)::int), 0)::int AS n FROM utenti WHERE id ~ $1",
    [`^${PREFISSI[ruolo]}-[0-9]{4}$`],
  )) as [{ n: number }];
  if (n >= 9999) throw new ErroreUtente("Codici esauriti per questo ruolo.");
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
    const [utente] = await tx.query<{ ruolo: Ruolo }>("SELECT ruolo FROM utenti WHERE id = $1 FOR UPDATE", [id]);
    if (!utente) throw new ErroreUtente("Utente non trovato.");
    await emailLibera(tx, puliti.email, id);
    await scriviDati(tx, id, utente.ruolo, puliti);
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
const ORE_INVITO = 72;

/** Crea un link monouso per scegliere la password. I link precedenti non valgono più. */
export async function creaInvito(utenteId: string, attore: string, db: Db): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.transazione(async (tx) => {
    const [utente] = await tx.query("SELECT 1 FROM utenti WHERE id = $1", [utenteId]);
    if (!utente) throw new ErroreUtente("Utente non trovato.");
    await tx.query("DELETE FROM inviti WHERE utente_id = $1 AND usato_il IS NULL", [utenteId]);
    await tx.query(
      "INSERT INTO inviti (token_hash, utente_id, scade_il, creato_da) VALUES ($1, $2, now() + make_interval(hours => $3), $4)",
      [hashToken(token), utenteId, ORE_INVITO, attore],
    );
    await registraAudit(tx, attore, "crea_invito", { utenteId });
  });
  return token;
}

const SQL_INVITO = `SELECT u.id, u.nome, u.ruolo FROM inviti i JOIN utenti u ON u.id = i.utente_id
  WHERE i.token_hash = $1 AND i.usato_il IS NULL AND i.scade_il > now() AND u.stato = 'attivo'`;

export async function leggiInvito(token: string, db: Db): Promise<{ id: string; nome: string; ruolo: Ruolo } | null> {
  const [riga] = await db.query<{ id: string; nome: string; ruolo: Ruolo }>(SQL_INVITO, [hashToken(token)]);
  return riga ?? null;
}

export async function usaInvito(token: string, password: string, db: Db): Promise<string> {
  const problema = problemaPassword(password);
  if (problema) throw new ErroreUtente(problema);
  const cifrata = await cifraPassword(password);
  return db.transazione(async (tx) => {
    const [invito] = await tx.query<{ id: string }>(`${SQL_INVITO} FOR UPDATE OF i`, [hashToken(token)]);
    if (!invito) throw new ErroreUtente("Il link non è più valido: chiedine uno nuovo alla segreteria.");
    await tx.query("UPDATE inviti SET usato_il = now() WHERE token_hash = $1", [hashToken(token)]);
    await tx.query("UPDATE utenti SET password_hash = $2, versione_sessione = versione_sessione + 1 WHERE id = $1", [invito.id, cifrata]);
    await registraAudit(tx, invito.id, "imposta_password", {});
    return invito.id;
  });
}

export async function cambiaPassword(utenteId: string, attuale: string, nuova: string, db: Db): Promise<void> {
  const [utente] = await db.query<{ password_hash: string | null }>("SELECT password_hash FROM utenti WHERE id = $1", [utenteId]);
  if (!utente || !(await verificaPassword(attuale, utente.password_hash))) throw new ErroreUtente("La password attuale non è corretta.");
  const problema = problemaPassword(nuova);
  if (problema) throw new ErroreUtente(problema);
  await db.query("UPDATE utenti SET password_hash = $2, versione_sessione = versione_sessione + 1 WHERE id = $1", [
    utenteId,
    await cifraPassword(nuova),
  ]);
  await registraAudit(db, utenteId, "cambia_password", {});
}

// --- Accesso -------------------------------------------------------------------

const MINUTI_BLOCCO = 15;
const ERRORI_PER_EMAIL = 5;
const ERRORI_PER_INDIRIZZO = 30;

const CAMPI = "id, ruolo, nome, email, stato, versione_sessione, ambito_regione, valido_fino::text";
export const utenteAttivo = (u: Utente, oggi = new Date().toISOString().slice(0, 10)) =>
  u.stato === "attivo" && (u.valido_fino === null || u.valido_fino >= oggi);

export async function trovaUtente(id: string, db: Db): Promise<Utente | null> {
  const [utente] = await db.query<Utente>(`SELECT ${CAMPI} FROM utenti WHERE id = $1`, [id]);
  return utente ?? null;
}

/** Verifica email e password. Lo stesso messaggio per ogni errore: non si rivela quali email esistono. */
export async function autentica(email: string, password: string, indirizzo: string, db: Db): Promise<Utente> {
  const chiave = email.trim().toLowerCase().slice(0, 200);
  const [errori] = await db.query<{ email: number; indirizzo: number }>(
    `SELECT count(*) FILTER (WHERE email = $1)::int AS email, count(*) FILTER (WHERE indirizzo = $2)::int AS indirizzo
       FROM tentativi_accesso
      WHERE NOT riuscito AND avvenuto_il > now() - make_interval(mins => $3) AND (email = $1 OR indirizzo = $2)`,
    [chiave, indirizzo, MINUTI_BLOCCO],
  );
  if (errori!.email >= ERRORI_PER_EMAIL || errori!.indirizzo >= ERRORI_PER_INDIRIZZO) {
    throw new ErroreUtente(`Troppi tentativi: riprova tra ${MINUTI_BLOCCO} minuti.`);
  }
  const [utente] = await db.query<Utente & { password_hash: string | null }>(
    `SELECT ${CAMPI}, password_hash FROM utenti WHERE lower(email) = $1`,
    [chiave],
  );
  const corretta = await verificaPassword(password, utente?.password_hash ?? null);
  const riuscito = corretta && !!utente && utenteAttivo(utente);
  await db.query("INSERT INTO tentativi_accesso (email, indirizzo, riuscito) VALUES ($1, $2, $3)", [chiave, indirizzo, riuscito]);
  if (!riuscito) throw new ErroreUtente("Email o password non corrette.");
  await db.query("UPDATE utenti SET ultimo_accesso = now() WHERE id = $1", [utente.id]);
  await registraAudit(db, utente.id, "accesso", { ruolo: utente.ruolo });
  const { password_hash: _password, ...pubblico } = utente;
  return pubblico;
}

// --- Registrazione autonoma ------------------------------------------------------

const REGISTRAZIONI_PER_INDIRIZZO = 30;
const REGISTRAZIONE = "(registrazione)";

/**
 * Account da allievo creato da chi si iscrive da solo. Un'email già presente non
 * viene mai toccata: altrimenti chiunque potrebbe prendersi l'account di un altro.
 * L'email non è verificata: serve il servizio di posta (docs/PIANO-LMS.md, fase 7).
 */
export async function registraAllievo(dati: { nome: string; email: string; password: string }, indirizzo: string, db: Db): Promise<Utente> {
  const problema = problemaPassword(dati.password);
  if (problema) throw new ErroreUtente(problema);
  const [recenti] = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tentativi_accesso
      WHERE email = $1 AND indirizzo = $2 AND avvenuto_il > now() - make_interval(mins => $3)`,
    [REGISTRAZIONE, indirizzo, MINUTI_BLOCCO],
  );
  if (recenti!.n >= REGISTRAZIONI_PER_INDIRIZZO) throw new ErroreUtente(`Troppe registrazioni: riprova tra ${MINUTI_BLOCCO} minuti.`);
  // Contano tutte, riuscite e no: si limita anche chi prova molte email per sapere quali esistono.
  await db.query("INSERT INTO tentativi_accesso (email, indirizzo, riuscito) VALUES ($1, $2, true)", [REGISTRAZIONE, indirizzo]);
  const cifrata = await cifraPassword(dati.password);
  return db.transazione(async (tx) => {
    const id = await creaUtente("allievo", { nome: dati.nome, email: dati.email }, "registrazione", tx);
    await tx.query("UPDATE utenti SET password_hash = $2, ultimo_accesso = now() WHERE id = $1", [id, cifrata]);
    return (await trovaUtente(id, tx))!;
  });
}

// --- Importazione --------------------------------------------------------------

export type EsitoImportazione = { creati: string[]; iscritti: number; errori: Array<{ riga: number; messaggio: string }> };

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
  const esito: EsitoImportazione = { creati: [], iscritti: 0, errori: [] };
  for (const [indice, riga] of righe.entries()) {
    try {
      const nome = riga["nome"] && riga["cognome"] ? `${riga["nome"]} ${riga["cognome"]}` : (riga["nome e cognome"] ?? riga["nome"] ?? "");
      const email = (riga["email"] ?? "").trim().toLowerCase();
      const [presente] = await db.query<{ id: string; ruolo: Ruolo }>("SELECT id, ruolo FROM utenti WHERE lower(email) = $1", [email]);
      if (presente && presente.ruolo !== "allievo") throw new ErroreUtente(`${email} appartiene a un utente con un altro ruolo.`);
      const id = presente?.id ?? (await creaUtente("allievo", { nome, email, codiceFiscale: riga["codice fiscale"] ?? riga["codice_fiscale"] ?? null }, attore, db));
      if (!presente) esito.creati.push(id);
      if (edizioneId) {
        const nuove = await db.query(
          "INSERT INTO iscrizioni (edizione_id, allievo_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING allievo_id",
          [edizioneId, id],
        );
        esito.iscritti += nuove.length;
      }
    } catch (errore) {
      if (!(errore instanceof ErroreUtente)) throw errore;
      esito.errori.push({ riga: indice + 2, messaggio: errore.message });
    }
  }
  await registraAudit(db, attore, "importa_allievi", { creati: esito.creati.length, iscritti: esito.iscritti, errori: esito.errori.length, edizioneId });
  return esito;
}
