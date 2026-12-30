// Registro delle operazioni, impostazioni dell'ente, notifiche e CSV.
import type { Db } from "../../db/src/client.ts";
import { accodaNotifiche } from "./posta/coda.ts";
import { CONDIZIONI_DI_ESEMPIO, INFORMAZIONI_RECESSO } from "./vendite/testi.ts";

export async function registraAudit(db: Db, attore: string, azione: string, dettagli: Record<string, unknown>): Promise<void> {
  await db.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ($1, $2, $3::jsonb)", [attore, azione, JSON.stringify(dettagli)]);
}

// --- Impostazioni --------------------------------------------------------------

export type Ente = {
  nome: string;
  sede: string;
  codiceFiscale: string;
  legaleRappresentante: string;
  email: string;
  telefono: string;
};
export type Documento = { versione: number; testo: string };
/** Catalogo e vendite: valgono solo per le edizioni con iscrizione autonoma. */
export type Vendite = {
  /** Chiunque può crearsi un account da allievo. */
  registrazioneAperta: boolean;
  intestatarioConto: string;
  /** Vuoto: il bonifico non viene proposto. */
  iban: string;
  /** Giorni per fare il bonifico: fino ad allora il posto resta riservato. */
  giorniPagamento: number;
  notaPrezzi: string;
};
export type Impostazioni = {
  ente: Ente; privacy: Documento; condizioni: Documento; vendite: Vendite; condizioniVendita: Documento;
  /** Informazioni sul recesso e modulo tipo: valgono per chi compra come persona. */
  recesso: Documento;
};

export const IMPOSTAZIONI_PREDEFINITE: Impostazioni = {
  ente: { nome: "Ente di formazione", sede: "", codiceFiscale: "", legaleRappresentante: "", email: "", telefono: "" },
  privacy: {
    versione: 1,
    testo:
      "TESTO DI ESEMPIO, da sostituire con l'informativa dell'ente.\n\nPer erogare il corso e documentarne la frequenza registriamo accessi, tempo di collegamento, lezioni seguite ed esiti delle verifiche. Non usiamo dati biometrici e non tracciamo tasti, clic o movimenti del mouse.",
  },
  condizioni: {
    versione: 1,
    testo:
      "TESTO DI ESEMPIO, da sostituire con le condizioni dell'ente.\n\nL'account è personale. I materiali didattici sono riservati agli iscritti: non possono essere copiati, registrati o diffusi ad altri.",
  },
  vendite: { registrazioneAperta: false, intestatarioConto: "", iban: "", giorniPagamento: 7, notaPrezzi: "" },
  condizioniVendita: { versione: 1, testo: CONDIZIONI_DI_ESEMPIO },
  recesso: { versione: 1, testo: INFORMAZIONI_RECESSO },
};

export async function leggiImpostazioni(db: Db): Promise<Impostazioni> {
  const righe = await db.query<{ chiave: string; valore: Record<string, unknown> }>("SELECT chiave, valore FROM impostazioni");
  const salvate = Object.fromEntries(righe.map((r) => [r.chiave, r.valore]));
  return {
    ente: { ...IMPOSTAZIONI_PREDEFINITE.ente, ...salvate["ente"] },
    privacy: { ...IMPOSTAZIONI_PREDEFINITE.privacy, ...salvate["privacy"] },
    condizioni: { ...IMPOSTAZIONI_PREDEFINITE.condizioni, ...salvate["condizioni"] },
    vendite: { ...IMPOSTAZIONI_PREDEFINITE.vendite, ...salvate["vendite"] },
    condizioniVendita: { ...IMPOSTAZIONI_PREDEFINITE.condizioniVendita, ...salvate["condizioniVendita"] },
    recesso: { ...IMPOSTAZIONI_PREDEFINITE.recesso, ...salvate["recesso"] },
  };
}

/** Un testo cambiato prende una nuova versione. */
const nuovaVersione = (vecchio: Documento, testo: string): Documento =>
  vecchio.testo === testo ? vecchio : { versione: vecchio.versione + 1, testo };

async function scriviImpostazioni(tx: Db, valori: Partial<Impostazioni>): Promise<void> {
  for (const [chiave, valore] of Object.entries(valori)) {
    await tx.query(
      `INSERT INTO impostazioni (chiave, valore) VALUES ($1, $2::jsonb)
       ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore, aggiornata_il = now()`,
      [chiave, JSON.stringify(valore)],
    );
  }
}

/** Salva le impostazioni. Un testo cambiato prende una nuova versione: gli allievi lo riaccettano. */
export async function salvaImpostazioni(nuove: { ente: Ente; privacy: string; condizioni: string }, attore: string, db: Db): Promise<void> {
  const attuali = await leggiImpostazioni(db);
  await db.transazione(async (tx) => {
    await scriviImpostazioni(tx, {
      ente: nuove.ente,
      privacy: nuovaVersione(attuali.privacy, nuove.privacy),
      condizioni: nuovaVersione(attuali.condizioni, nuove.condizioni),
    });
    await registraAudit(tx, attore, "modifica_impostazioni", {});
  });
}

/** Salva catalogo e vendite. Il cambio di IBAN resta nel registro: è il dato che fa gola a chi truffa. */
export async function salvaVendite(nuove: Vendite & { condizioniVendita: string; recesso: string }, attore: string, db: Db): Promise<void> {
  const attuali = await leggiImpostazioni(db);
  const { condizioniVendita, recesso, ...vendite } = nuove;
  await db.transazione(async (tx) => {
    await scriviImpostazioni(tx, {
      vendite, condizioniVendita: nuovaVersione(attuali.condizioniVendita, condizioniVendita), recesso: nuovaVersione(attuali.recesso, recesso),
    });
    await registraAudit(tx, attore, "modifica_vendite", {
      registrazioneAperta: vendite.registrazioneAperta, ibanCambiato: vendite.iban !== attuali.vendite.iban,
    });
  });
}

// --- Notifiche -----------------------------------------------------------------

/** Notifica in Aula e, a chi le ha attive, per email. `soloInAula`: senza la copia per email. */
export async function notifica(
  db: Db,
  utenti: readonly string[],
  dati: { titolo: string; testo?: string; link?: string },
  { soloInAula = false }: { soloInAula?: boolean } = {},
): Promise<void> {
  if (utenti.length === 0) return;
  await db.query(
    "INSERT INTO notifiche (utente_id, titolo, testo, link) SELECT unnest($1::text[]), $2, $3, $4",
    [[...new Set(utenti)], dati.titolo, dati.testo ?? "", dati.link ?? null],
  );
  if (!soloInAula) await accodaNotifiche(db, utenti, { titolo: dati.titolo, testo: dati.testo ?? "", link: dati.link ?? null });
}

export async function iscrittiEdizione(db: Db, edizioneId: string): Promise<string[]> {
  const righe = await db.query<{ allievo_id: string }>("SELECT allievo_id FROM iscrizioni WHERE edizione_id = $1 AND chiusa_il IS NULL", [edizioneId]);
  return righe.map((r) => r.allievo_id);
}

// --- CSV -----------------------------------------------------------------------

/**
 * CSV con punto e virgola e BOM, come lo apre Excel in italiano. Le celle che
 * iniziano con = + - @ prendono un apostrofo: un nome non deve diventare una formula.
 * Tra virgolette anche quelle con una virgola, che altri programmi usano per dividere.
 */
export function creaCsv(intestazioni: readonly string[], righe: ReadonlyArray<readonly unknown[]>): string {
  const cella = (valore: unknown) => {
    let testo = valore === null || valore === undefined ? "" : valore instanceof Date ? valore.toISOString() : String(valore);
    if (typeof valore !== "number" && /^\s*[=+\-@＝＋－＠\t\r]/.test(testo)) testo = `'${testo}`;
    return /[",;\t\r\n]/.test(testo) ? `"${testo.replaceAll('"', '""')}"` : testo;
  };
  return `\uFEFF${[intestazioni, ...righe].map((riga) => riga.map(cella).join(";")).join("\r\n")}\r\n`;
}

/** Legge un CSV con intestazione; separatore `;`, `,` o tabulazione. Le chiavi sono in minuscolo. */
export function leggiCsv(testo: string, massimoRighe = 2000): Array<Record<string, string>> {
  const pulito = testo.replace(/^\uFEFF/, "");
  const prima = pulito.slice(0, pulito.search(/\r?\n|$/));
  const separatore = [";", "\t", ","].find((s) => prima.includes(s)) ?? ";";
  const righe: string[][] = [[]];
  let cella = "";
  let traVirgolette = false;
  const chiudiCella = () => {
    righe.at(-1)!.push(cella);
    cella = "";
  };
  for (let i = 0; i < pulito.length; i++) {
    const c = pulito[i]!;
    if (traVirgolette) {
      if (c !== '"') cella += c;
      else if (pulito[i + 1] === '"') {
        cella += '"';
        i++;
      } else traVirgolette = false;
    } else if (c === '"' && cella === "") traVirgolette = true;
    else if (c === separatore) chiudiCella();
    else if (c === "\n") {
      chiudiCella();
      righe.push([]);
    } else if (c !== "\r") cella += c;
  }
  chiudiCella();
  const [intestazioni = [], ...dati] = righe.filter((r) => r.some((v) => v.trim() !== ""));
  if (dati.length > massimoRighe) throw new Error(`Troppe righe: massimo ${massimoRighe}`);
  const chiavi = intestazioni.map((v) => v.trim().toLowerCase());
  return dati.map((riga) => Object.fromEntries(chiavi.map((chiave, i) => [chiave, (riga[i] ?? "").trim()])));
}

// --- Consensi -------------------------------------------------------------------

/** Documenti che l'utente non ha ancora accettato nella versione corrente. */
export async function consensiMancanti(utenteId: string, db: Db): Promise<Array<"privacy" | "condizioni">> {
  const impostazioni = await leggiImpostazioni(db);
  const righe = await db.query<{ documento: string; versione: number }>("SELECT documento, versione FROM consensi WHERE utente_id = $1", [utenteId]);
  return (["privacy", "condizioni"] as const).filter(
    (d) => !righe.some((r) => r.documento === d && r.versione === impostazioni[d].versione),
  );
}

export async function registraConsensi(utenteId: string, db: Db): Promise<void> {
  const impostazioni = await leggiImpostazioni(db);
  for (const documento of ["privacy", "condizioni"] as const) {
    await db.query("INSERT INTO consensi (utente_id, documento, versione) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
      utenteId, documento, impostazioni[documento].versione,
    ]);
  }
}

// --- Backup --------------------------------------------------------------------

export type StatoBackup = {
  ultimo: { quando: Date; esito: string; file: string | null; mancanti: number; errore: string | null } | null;
  /** Ultimo backup completo. */
  riuscitoIl: Date | null;
  /** Nessun backup completo da più di 36 ore: se il worker è acceso ne fa uno ogni notte. */
  inRitardo: boolean;
  /** Ultima copia fuori sede. */
  copia: { quando: Date; esito: string; errore: string | null; inRitardo: boolean } | null;
  /** Ultima prova di ripristino. */
  prova: { quando: Date; esito: string; origine: string | null; problemi: string[] } | null;
};

/** Esito degli ultimi backup, copie fuori sede e prove di ripristino, scritto dal worker in `audit_log`. */
export async function statoBackup(db: Db, adesso = new Date()): Promise<StatoBackup> {
  type Copie = { mancanti?: string[] };
  const righe = await db.query<{ creato_il: Date; dettagli: { esito?: string; file?: string; errore?: string; copie?: { file?: Copie; scorm?: Copie } } }>(
    `(SELECT creato_il, dettagli, id FROM audit_log WHERE azione = 'backup_notturno' ORDER BY id DESC LIMIT 1)
     UNION
     (SELECT creato_il, dettagli, id FROM audit_log WHERE azione = 'backup_notturno' AND dettagli->>'esito' = 'riuscito' ORDER BY id DESC LIMIT 1)
     ORDER BY id DESC`,
  );
  const altre = await db.query<{ azione: string; creato_il: Date; dettagli: { esito?: string; errore?: string; origine?: string; problemi?: string[] } }>(
    `SELECT DISTINCT ON (azione) azione, creato_il, dettagli FROM audit_log
      WHERE azione IN ('copia_fuori_sede', 'prova_ripristino') ORDER BY azione, id DESC`,
  );
  const copiaFuori = altre.find((r) => r.azione === "copia_fuori_sede");
  const prova = altre.find((r) => r.azione === "prova_ripristino");
  const vecchio = (quando: Date) => adesso.getTime() - quando.getTime() > 36 * 3600_000;
  const [ultimo] = righe;
  const riuscitoIl = righe.find((r) => r.dettagli.esito === "riuscito")?.creato_il ?? null;
  const copie = ultimo?.dettagli.copie;
  return {
    ultimo: ultimo
      ? {
          quando: ultimo.creato_il,
          esito: ultimo.dettagli.esito ?? "",
          file: ultimo.dettagli.file ?? null,
          mancanti: (copie?.file?.mancanti?.length ?? 0) + (copie?.scorm?.mancanti?.length ?? 0),
          errore: ultimo.dettagli.errore ?? null,
        }
      : null,
    riuscitoIl,
    inRitardo: riuscitoIl === null || vecchio(riuscitoIl),
    copia: copiaFuori
      ? { quando: copiaFuori.creato_il, esito: copiaFuori.dettagli.esito ?? "", errore: copiaFuori.dettagli.errore ?? null, inRitardo: copiaFuori.dettagli.esito !== "riuscita" || vecchio(copiaFuori.creato_il) }
      : null,
    prova: prova
      ? { quando: prova.creato_il, esito: prova.dettagli.esito ?? "", origine: prova.dettagli.origine ?? null, problemi: prova.dettagli.problemi ?? [] }
      : null,
  };
}
