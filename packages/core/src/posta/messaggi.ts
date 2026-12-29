// Testi delle email. Solo testo semplice: si legge ovunque e non può contenere
// codice. I link monouso si creano qui, un attimo prima della spedizione.
import type { Db } from "../../../db/src/client.ts";
import { creaInvito, ORE_INVITO } from "../identita/utenti.ts";
import { leggiImpostazioni } from "../registro.ts";
import type { ConfigPosta, TipoPosta } from "./coda.ts";

export type PostaDaInviare = { id: string; utente_id: string; tipo: TipoPosta; dati: Record<string, unknown>; richiesta_da: string };
export type Messaggio = { a: { nome: string; email: string }; ente: string; oggetto: string; testo: string };

const pulito = (valore: unknown, massimo = 300): string => (typeof valore === "string" ? valore.replace(/\s+/g, " ").trim().slice(0, massimo) : "");

/** Compone il messaggio. Null se non serve più: utente sospeso, indirizzo già confermato, notifiche spente. */
export async function componiMessaggio(posta: PostaDaInviare, config: ConfigPosta, tx: Db): Promise<Messaggio | null> {
  const [utente] = await tx.query<{ nome: string; email: string; stato: string; accede: boolean; verificata: boolean; email_notifiche: boolean }>(
    `SELECT nome, email, stato, password_hash IS NOT NULL AS accede, email_verificata_il IS NOT NULL AS verificata, email_notifiche
       FROM utenti WHERE id = $1`,
    [posta.utente_id],
  );
  if (!utente || utente.stato !== "attivo") return null;
  const { ente } = await leggiImpostazioni(tx);
  const indirizzo = (percorso: string) => new URL(percorso, config.base).toString();
  const linkMonouso = async (scopo: "password" | "email") => {
    const token = await creaInvito(posta.utente_id, posta.richiesta_da, tx, { scopo, email: utente.email });
    return indirizzo(scopo === "password" ? `/invito/${token}` : `/conferma-email/${token}`);
  };
  // Il nome lo scrive chi si registra, l'indirizzo può essere di un altro: finché
  // non è confermato il messaggio non ripete testo scelto da chi l'ha provocato.
  const nome = utente.verificata ? utente.nome : "";
  const scrivi = (oggetto: string, ...paragrafi: Array<string | false>): Messaggio => ({
    a: { nome, email: utente.email },
    ente: ente.nome,
    oggetto: pulito(oggetto, 150),
    testo: `${[
      nome ? `Ciao ${nome},` : "Ciao,",
      ...paragrafi.filter(Boolean),
      [ente.nome, ente.email && `Per informazioni: ${ente.email}`].filter(Boolean).join("\n"),
    ].join("\n\n")}\n`,
  });

  switch (posta.tipo) {
    case "invito":
      return scrivi(
        utente.accede ? "Scegli una nuova password per Aula" : "Il tuo accesso ad Aula",
        utente.accede
          ? "per scegliere una nuova password apri questo link:"
          : `${ente.nome} ti ha creato un account su Aula, la piattaforma dei corsi. Per scegliere la password ed entrare apri questo link:`,
        await linkMonouso("password"),
        `Il link vale ${ORE_INVITO} ore e una volta sola. Non inoltrare questo messaggio.`,
        utente.accede && "Se non l'hai chiesto tu, ignora il messaggio: la password attuale resta valida.",
      );
    case "conferma_email":
      if (utente.verificata) return null;
      return scrivi(
        "Conferma il tuo indirizzo email",
        "per confermare che questo indirizzo è tuo apri il link e premi il pulsante:",
        await linkMonouso("email"),
        `Il link vale ${ORE_INVITO} ore. Se non hai un account su Aula, ignora il messaggio.`,
      );
    case "notifica": {
      if (!utente.email_notifiche || !utente.verificata) return null;
      const link = pulito(posta.dati.link);
      return scrivi(
        pulito(posta.dati.titolo),
        pulito(posta.dati.titolo),
        pulito(posta.dati.testo, 1000),
        /^\/[^/\\]/.test(link) && `Apri in Aula: ${indirizzo(link)}`,
        `Per non ricevere più le notifiche per email: ${indirizzo("/profilo")}`,
      );
    }
    case "sollecito": {
      const corso = pulito(posta.dati.corso);
      return scrivi(
        `Ti aspettiamo nel corso ${corso}`,
        `il corso "${corso}" è in svolgimento: hai ancora lezioni o prove da completare.`,
        utente.accede
          ? `Riprendi da qui: ${indirizzo("/pannello")}`
          : `Non hai ancora scelto la password. Per farlo apri questo link, che vale ${ORE_INVITO} ore e una volta sola:\n${await linkMonouso("password")}`,
        "Se hai un problema o non puoi più seguire, scrivi al docente o alla segreteria.",
      );
    }
  }
}
