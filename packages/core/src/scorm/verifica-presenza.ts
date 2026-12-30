// Pop-up periodico di verifica della presenza nella fruizione asincrona (CAL-03).
// DGR Calabria 133/2022, All. 2, art. 4 c. 2 lett. d: il pop-up blocca
// l'avanzamento del tempo finché l'allievo non ci clicca sopra.
//
// Qui si registrano gli eventi in `eventi_fruizione` (sola aggiunta, orologio
// del server) e si decide lo stato del pop-up: scadenze e ritardi li calcola il
// server, non il browser. Il tempo valido lo calcola frequenza/report.ts.
//
// Il pop-up lo mostra il browser: un client modificato, o il codice dello SCO
// che gira nella stessa origine, può confermare da solo. La verifica prova che
// qualcuno ha cliccato, non chi. Se invece il pop-up non compare mai, il tempo si
// ferma comunque: lo fa frequenza/report.ts.
import { getDb, type Db } from "../../../db/src/client.ts";
import { PAUSA_MASSIMA_LEZIONE_MS, type ChiaveProgresso } from "../didattica/progressi.ts";
import { PAUSA_MASSIMA_ASINCRONA_MS } from "../frequenza/report.ts";
import { regoleRegione } from "../regioni/index.ts";
import type { RegoleRegione } from "../regioni/tipi.ts";

export type AzioneVerifica = "mostrata" | "confermata" | "mancata";
export const AZIONI_VERIFICA: readonly AzioneVerifica[] = ["mostrata", "confermata", "mancata"];

/** Ogni quanti secondi compare il pop-up ed entro quanti secondi va confermato. */
export type ImpostazioniVerifica = { ogniSecondi: number; rispostaEntroSecondi: number };

/** Intervallo minimo accettato da AULA_VERIFICA_PRESENZA_SECONDI. */
const MINIMO_SECONDI_PROVA = 10;

/**
 * Impostazioni del pop-up per la regione, oppure null se la regione non lo
 * prevede. `abbreviaASecondi` (variabile AULA_VERIFICA_PRESENZA_SECONDI) serve
 * alle prove: accorcia l'intervallo, non lo allunga mai e non cambia la regola.
 */
export function impostazioniVerifica(
  regole: RegoleRegione,
  abbreviaASecondi: string | undefined = process.env.AULA_VERIFICA_PRESENZA_SECONDI,
): ImpostazioniVerifica | null {
  const regola = regole.verificaPresenzaPopup;
  if (!regola) return null;
  const ogniSecondi = regola.ogniMinuti * 60;
  const prova = Number(abbreviaASecondi);
  const abbreviato = Number.isInteger(prova) && prova >= MINIMO_SECONDI_PROVA && prova < ogniSecondi;
  return { ogniSecondi: abbreviato ? prova : ogniSecondi, rispostaEntroSecondi: regola.rispostaEntroMinuti * 60 };
}

/** Pop-up comparso e non ancora confermato. `secondiRimanenti` è negativo se il tempo è scaduto. */
export type VerificaAperta = { id: string; secondiTrascorsi: number; secondiRimanenti: number; mancataRegistrata: boolean };

/** Ultimo pop-up del tentativo, se è ancora in attesa del clic. */
export async function verificaAperta(tentativoId: string, db?: Db): Promise<VerificaAperta | null> {
  const conn = db ?? (await getDb());
  const [riga] = await conn.query<{ id: string; secondi_trascorsi: number; risposta_entro: number; mancata: boolean }>(
    `SELECT m.id::text AS id,
            extract(epoch FROM now() - m.avvenuto_il)::float8 AS secondi_trascorsi,
            coalesce((m.dettagli->>'rispostaEntroSecondi')::float8, 0) AS risposta_entro,
            EXISTS (SELECT 1 FROM eventi_fruizione x
                     WHERE x.tentativo_id = m.tentativo_id AND x.id > m.id
                       AND x.tipo = 'verifica_presenza_mancata') AS mancata
       FROM (SELECT id, tentativo_id, avvenuto_il, dettagli FROM eventi_fruizione
              WHERE tentativo_id = $1 AND tipo = 'verifica_presenza_mostrata'
              ORDER BY id DESC LIMIT 1) m
      WHERE NOT EXISTS (SELECT 1 FROM eventi_fruizione c
                         WHERE c.tentativo_id = m.tentativo_id AND c.id > m.id
                           AND c.tipo = 'verifica_presenza_confermata')`,
    [tentativoId],
  );
  if (!riga) return null;
  return {
    id: riga.id,
    secondiTrascorsi: riga.secondi_trascorsi,
    secondiRimanenti: riga.risposta_entro - riga.secondi_trascorsi,
    mancataRegistrata: riga.mancata,
  };
}

/**
 * Secondi passati sul contenuto dall'ultima conferma, anche in più visite: la
 * richiesta successiva deve comparire prima che il report smetta di contare.
 */
export async function secondiSenzaConferma(contenuto: { tentativoId: string } | ChiaveProgresso, db: Db): Promise<number> {
  const scorm = "tentativoId" in contenuto;
  const eventi = await db.query<{ avvenuto_il: Date; conferma: boolean; adesso: Date }>(
    `SELECT avvenuto_il, tipo IN ('verifica_presenza_confermata', 'verifica_presenza') AS conferma, now() AS adesso FROM eventi_fruizione
      WHERE ${scorm ? "tentativo_id = $1" : "lezione_id = $1 AND allievo_id = $2 AND edizione_id = $3"} ORDER BY avvenuto_il, id`,
    scorm ? [contenuto.tentativoId] : [contenuto.lezioneId, contenuto.allievoId, contenuto.edizioneId],
  );
  const pausa = scorm ? PAUSA_MASSIMA_ASINCRONA_MS : PAUSA_MASSIMA_LEZIONE_MS;
  const ultima = eventi.findLastIndex((e) => e.conferma);
  const istanti = eventi.slice(Math.max(0, ultima)).map((e) => e.avvenuto_il.getTime());
  if (eventi.length > 0) istanti.push(eventi[0]!.adesso.getTime());
  let ms = 0;
  for (let i = 1; i < istanti.length; i++) {
    const distanza = istanti[i]! - istanti[i - 1]!;
    if (distanza <= pausa) ms += distanza;
  }
  return Math.floor(ms / 1000);
}

export type EsitoVerifica =
  /** Pop-up registrato, oppure già aperto (per esempio in un'altra scheda): resta quello. */
  | { esito: "mostrata"; id: string; secondiRimanenti: number }
  | { esito: "confermata"; inRitardo: boolean }
  | { esito: "mancata" }
  /** Tentativo inesistente, di un altro allievo o di un'edizione non attiva. */
  | { esito: "non_trovato" }
  /** La regione dell'edizione non prevede il pop-up. */
  | { esito: "non_prevista" }
  /** Conferma o mancata risposta senza un pop-up in attesa. */
  | { esito: "nessuna_aperta" }
  /** Mancata risposta segnalata prima della scadenza. */
  | { esito: "non_scaduta"; secondiRimanenti: number };

/**
 * Registra un'azione sul pop-up di verifica della presenza di un tentativo.
 * - `mostrata`: il pop-up compare. Se ce n'è già uno in attesa non se ne apre un altro.
 * - `confermata`: l'allievo ha cliccato. Se è oltre la scadenza e la mancata
 *   risposta non è ancora registrata, la registra il server.
 * - `mancata`: il browser segnala la scadenza; il server la verifica con il suo orologio.
 */
export async function registraVerificaPresenza(
  tentativoId: string,
  allievoId: string,
  azione: AzioneVerifica,
  db?: Db,
): Promise<EsitoVerifica> {
  const conn = db ?? (await getDb());
  return conn.transazione(async (tx) => {
    // Il lucchetto sul tentativo mette in fila le richieste di più schede.
    const [tentativo] = await tx.query<{ allievo_id: string; edizione_id: string; regione: string }>(
      `SELECT t.allievo_id, t.edizione_id, c.regione
         FROM tentativi_scorm t JOIN edizioni e ON e.id = t.edizione_id JOIN corsi c ON c.id = e.corso_id
        WHERE t.id = $1 AND t.allievo_id = $2 AND e.stato = 'attiva'
          AND NOT EXISTS (SELECT 1 FROM iscrizioni i WHERE i.edizione_id = t.edizione_id AND i.allievo_id = t.allievo_id AND i.chiusa_il IS NOT NULL)
          FOR UPDATE OF t`,
      [tentativoId, allievoId],
    );
    if (!tentativo) return { esito: "non_trovato" };
    const impostazioni = impostazioniVerifica(regoleRegione(tentativo.regione));
    if (!impostazioni) return { esito: "non_prevista" };

    const registra = (tipo: string, dettagli: Record<string, unknown>) =>
      tx.query<{ id: string }>(
        `INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo, dettagli)
         VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING id::text AS id`,
        [tentativo.allievo_id, tentativo.edizione_id, tentativoId, tipo, JSON.stringify(dettagli)],
      );
    const aperta = await verificaAperta(tentativoId, tx);

    if (azione === "mostrata") {
      if (aperta) return { esito: "mostrata", id: aperta.id, secondiRimanenti: aperta.secondiRimanenti };
      const [nuova] = await registra("verifica_presenza_mostrata", impostazioni);
      return { esito: "mostrata", id: nuova!.id, secondiRimanenti: impostazioni.rispostaEntroSecondi };
    }

    if (!aperta) return { esito: "nessuna_aperta" };
    const scaduta = aperta.secondiRimanenti < 0;

    if (azione === "mancata") {
      if (aperta.mancataRegistrata) return { esito: "mancata" };
      if (!scaduta) return { esito: "non_scaduta", secondiRimanenti: aperta.secondiRimanenti };
      await registra("verifica_presenza_mancata", { mostrataId: aperta.id, rilevataDa: "browser" });
      return { esito: "mancata" };
    }

    if (scaduta && !aperta.mancataRegistrata) {
      await registra("verifica_presenza_mancata", { mostrataId: aperta.id, rilevataDa: "server" });
    }
    await registra("verifica_presenza_confermata", {
      mostrataId: aperta.id,
      secondiAttesa: Math.round(aperta.secondiTrascorsi),
      inRitardo: scaduta,
    });
    return { esito: "confermata", inRitardo: scaduta };
  });
}
