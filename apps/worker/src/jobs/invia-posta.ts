// Job: spedisce la posta in coda. Ogni messaggio si prende con un blocco sulla
// riga e si segna come inviato nella stessa transazione: due worker non lo
// spediscono due volte. Se il servizio non risponde si riprova più tardi; dopo
// 48 ore il messaggio si scarta, perché un avviso vecchio confonde.
import nodemailer from "nodemailer";
import { indirizzoDimostrativo, leggiConfigPosta, type ConfigPosta } from "../../../../packages/core/src/posta/coda.ts";
import { componiMessaggio, type Messaggio, type PostaDaInviare } from "../../../../packages/core/src/posta/messaggi.ts";
import type { Db } from "../../../../packages/db/src/client.ts";

const MASSIMO_PER_VOLTA = 200;
const ORE_VALIDITA = 48;
const GIORNI_STORICO = 90;
/** Attesa in minuti prima del tentativo successivo. */
const ATTESE = [1, 5, 15, 60, 180];

/** Il servizio non ha accettato il messaggio. `definitivo`: inutile riprovare. */
export class ErroreInvio extends Error {
  readonly definitivo: boolean;
  constructor(messaggio: string, definitivo: boolean) {
    super(messaggio);
    this.name = "ErroreInvio";
    this.definitivo = definitivo;
  }
}

type ErroreSmtp = { code?: string; command?: string; responseCode?: number; response?: string };

/**
 * True solo se il server dice che quel destinatario non esiste. Mittente non
 * autorizzato, accesso mancante o invio non permesso (codici 5.7.x) sono errori di
 * configurazione: il messaggio resta in coda, altrimenti si perderebbero tutti.
 */
export const destinatarioRifiutato = ({ command, responseCode, response }: ErroreSmtp): boolean =>
  command === "RCPT TO" && (responseCode ?? 0) >= 500 && !/\b5\.7\.\d+|relay|authenticat/i.test(response ?? "");

export type Trasporto = {
  invia: (messaggio: Messaggio, config: ConfigPosta) => Promise<void>;
  /** Servizio su questo computer: solo per le prove. */
  locale: boolean;
};

/** Servizio di posta indicato da AULA_SMTP_URL: smtps://utente:password@host:465 oppure smtp://utente:password@host:587. */
export function trasportoSmtp(indirizzo: string): Trasporto & { verifica: () => Promise<void> } {
  let url: URL;
  try {
    url = new URL(indirizzo);
  } catch {
    throw new Error("AULA_SMTP_URL non è un indirizzo valido"); // mai il valore: contiene la password
  }
  if (!["smtp:", "smtps:"].includes(url.protocol)) throw new Error("AULA_SMTP_URL deve iniziare con smtp:// o smtps://");
  const locale = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const posta = nodemailer.createTransport({
    url: indirizzo,
    // Fuori da questo computer mai in chiaro: i messaggi contengono link di accesso.
    requireTLS: !locale,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  // Solo i codici: il testo del server può ripetere indirizzi o credenziali.
  const traduci = (errore: unknown): ErroreInvio => {
    const { code, responseCode, command } = errore as ErroreSmtp;
    return new ErroreInvio([code, responseCode, command].filter(Boolean).join(" ") || "errore del servizio di posta", destinatarioRifiutato(errore as ErroreSmtp));
  };
  return {
    locale,
    /** Si collega e accede, senza spedire. */
    async verifica() {
      try {
        await posta.verify();
      } catch (errore) {
        throw traduci(errore);
      }
    },
    async invia({ a, ente, oggetto, testo }, { mittente }) {
      try {
        await posta.sendMail({ from: { name: ente, address: mittente }, to: { name: a.nome, address: a.email }, subject: oggetto, text: testo });
      } catch (errore) {
        throw traduci(errore);
      }
    },
  };
}

type Esito = "vuota" | "inviata" | "scartata" | "rimandata";

async function inviaProssimo(db: Db, config: ConfigPosta, trasporto: Trasporto): Promise<Esito> {
  let presa: PostaDaInviare | undefined;
  try {
    return await db.transazione(async (tx): Promise<Esito> => {
      [presa] = await tx.query<PostaDaInviare>(
        `SELECT p.id::text, p.utente_id, p.tipo, p.dati, p.richiesta_da FROM posta_in_uscita p
          WHERE p.stato = 'da_inviare' AND p.prossimo_tentativo <= now()
          ORDER BY p.prossimo_tentativo, p.id LIMIT 1 FOR UPDATE SKIP LOCKED`,
      );
      if (!presa) return "vuota";
      const { id, utente_id } = presa;
      const chiudi = async (stato: "inviata" | "scartata", motivo: string | null): Promise<Esito> => {
        await tx.query("UPDATE posta_in_uscita SET stato = $2, motivo = $3, conclusa_il = now(), tentativi = tentativi + 1 WHERE id = $1", [id, stato, motivo]);
        return stato;
      };
      const [destinatario] = await tx.query<{ email: string }>("SELECT email FROM utenti WHERE id = $1", [utente_id]);
      if (indirizzoDimostrativo(destinatario!.email) && !trasporto.locale) return chiudi("scartata", "indirizzo dimostrativo");
      const messaggio = await componiMessaggio(presa, config, tx);
      if (!messaggio) return chiudi("scartata", "non serve più");
      await trasporto.invia(messaggio, config);
      return chiudi("inviata", null);
    });
  } catch (errore) {
    if (!(errore instanceof ErroreInvio) || !presa) throw errore;
    // La transazione è annullata, compreso l'eventuale link appena creato.
    if (errore.definitivo) {
      await db.query(
        "UPDATE posta_in_uscita SET stato = 'scartata', motivo = $2, conclusa_il = now(), tentativi = tentativi + 1 WHERE id = $1 AND stato = 'da_inviare'",
        [presa.id, `indirizzo rifiutato (${errore.message})`],
      );
      return "scartata";
    }
    const [riga] = await db.query<{ tentativi: number }>("SELECT tentativi FROM posta_in_uscita WHERE id = $1", [presa.id]);
    await db.query(
      `UPDATE posta_in_uscita SET motivo = $2, tentativi = tentativi + 1, prossimo_tentativo = now() + make_interval(mins => $3)
        WHERE id = $1 AND stato = 'da_inviare'`,
      [presa.id, errore.message, ATTESE[Math.min(riga?.tentativi ?? 0, ATTESE.length - 1)]],
    );
    return "rimandata";
  }
}

export async function inviaPosta(_dati: Record<string, unknown>, db: Db, trasporto?: Trasporto) {
  const conta = { inviate: 0, scartate: 0, rimandate: 0 };
  const { config } = leggiConfigPosta();
  if (!config) return conta;
  if (!trasporto) {
    if (!process.env.AULA_SMTP_URL) throw new Error("La posta è attiva ma al worker manca AULA_SMTP_URL");
    trasporto = trasportoSmtp(process.env.AULA_SMTP_URL);
  }
  const scadute = await db.query(
    `UPDATE posta_in_uscita SET stato = 'scartata', conclusa_il = now(), motivo = 'non consegnata in tempo' || coalesce(' (' || motivo || ')', '')
      WHERE stato = 'da_inviare' AND creata_il < now() - make_interval(hours => $1) RETURNING id`,
    [ORE_VALIDITA],
  );
  conta.scartate += scadute.length;
  await db.query("DELETE FROM posta_in_uscita WHERE stato <> 'da_inviare' AND conclusa_il < now() - make_interval(days => $1)", [GIORNI_STORICO]);

  for (let i = 0; i < MASSIMO_PER_VOLTA; i++) {
    const esito = await inviaProssimo(db, config, trasporto);
    if (esito === "vuota") break;
    if (esito === "inviata") conta.inviate++;
    else if (esito === "scartata") conta.scartate++;
    else {
      // Il servizio non risponde o rifiuta l'accesso: inutile insistere con gli altri adesso.
      conta.rimandate++;
      break;
    }
  }
  return conta;
}
