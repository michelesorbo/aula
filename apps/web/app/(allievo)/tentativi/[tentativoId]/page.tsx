import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import Revisione from "@/components/Revisione";
import { Stato, Titolo } from "@/components/Pagina";
import SegnaleStudio from "@/components/SegnaleStudio";
import { domandaPubblica, type Risposta } from "@/lib/didattica";
import { getDb, leggiTentativo, impostazioniVerifica, regoleRegione, secondiSenzaConferma, type Regione } from "@/lib/dominio";
import { dataOra, STATI_TENTATIVO } from "@/lib/formato";
import { FORMATO_UUID } from "@/lib/permessi";
import { leggiSessione, richiediRuolo } from "@/lib/sessione";
import { secondiA } from "@/lib/studio";
import Svolgimento from "./Svolgimento";

type LezioneQuiz = { id: string; titolo: string; corso_id: string; corso: string; regione: Regione; istruzioni: string; mostra_soluzioni: string };

/** Il tentativo, se è dell'allievo che lo chiede. Una volta sola per richiesta: lo leggono la pagina e il suo titolo. */
const trovaTentativo = cache(async (allievoId: string, tentativoId: string) => {
  if (!FORMATO_UUID.test(tentativoId)) return null;
  const db = await getDb();
  const tentativo = await leggiTentativo(tentativoId, db);
  if (!tentativo || tentativo.allievo_id !== allievoId) return null;
  const [lezione] = await db.query<LezioneQuiz>(
    `SELECT l.id, l.titolo, c.id AS corso_id, c.titolo AS corso, c.regione, q.istruzioni, q.mostra_soluzioni
       FROM quiz q JOIN lezioni l ON l.quiz_id = q.id JOIN moduli m ON m.id = l.modulo_id JOIN corsi c ON c.id = m.corso_id WHERE q.id = $1`,
    [tentativo.quiz_id],
  );
  return lezione ? { tentativo, lezione } : null;
});

// Dopo la consegna il titolo cambia: così uno screen reader annuncia che ora c'è l'esito.
export async function generateMetadata({ params }: { params: Promise<{ tentativoId: string }> }): Promise<Metadata> {
  const sessione = await leggiSessione();
  const trovato = sessione && (await trovaTentativo(sessione.id, (await params).tentativoId));
  return { title: trovato ? `${trovato.lezione.titolo} · ${trovato.tentativo.stato === "in_corso" ? "domande" : "esito"}` : "Esercizio" };
}

export default async function PaginaTentativo({ params }: { params: Promise<{ tentativoId: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const trovato = await trovaTentativo(sessione.id, (await params).tentativoId);
  if (!trovato) notFound();
  const { tentativo, lezione } = trovato;
  const briciole: Array<[string, string]> = [
    [lezione.corso, `/corsi/${lezione.corso_id}`],
    [lezione.titolo, `/lezioni/${lezione.id}`],
  ];

  if (tentativo.stato === "in_corso") {
    const confermaOgni = impostazioniVerifica(regoleRegione(lezione.regione))?.ogniSecondi ?? null;
    const chiave = { lezioneId: lezione.id, allievoId: sessione.id, edizioneId: tentativo.edizione_id };
    const trascorsi = confermaOgni === null ? 0 : await secondiSenzaConferma(chiave, await getDb());
    return (
      <>
        <Titolo titolo={lezione.titolo} sotto={lezione.istruzioni || undefined} briciole={briciole} />
        <SegnaleStudio lezioneId={lezione.id} confermaOgni={confermaOgni} trascorsi={trascorsi} />
        <Svolgimento
          tentativoId={tentativo.id}
          domande={tentativo.domande.map(domandaPubblica)}
          iniziali={tentativo.risposte as Record<string, Risposta>}
          secondiRimasti={tentativo.scade_il && secondiA(tentativo.scade_il)}
        />
      </>
    );
  }

  const superato = tentativo.stato === "superato";
  const soluzioni = tentativo.stato !== "da_correggere" && (lezione.mostra_soluzioni === "dopo_invio" || (lezione.mostra_soluzioni === "dopo_superamento" && superato));
  return (
    <>
      <Titolo titolo={lezione.titolo} sotto={`Tentativo ${tentativo.numero}, consegnato il ${dataOra(tentativo.inviato_il!)}`} briciole={briciole} />
      <section className="scheda esito-quiz" style={{ marginBottom: "1.5rem" }}>
        {tentativo.punteggio !== null && (
          <div>
            <span className="voto">{tentativo.punteggio.toLocaleString("it-IT")}</span> <span className="nota">su 100</span>
          </div>
        )}
        <div style={{ flex: 1 }}>
          <Stato stato={tentativo.stato} testo={STATI_TENTATIVO[tentativo.stato]!} />
          <p>
            {tentativo.stato === "da_correggere"
              ? "Il docente deve correggere le risposte aperte. Ti avvisiamo appena ha finito."
              : superato
                ? "Hai superato la prova."
                : `Per superare la prova servono ${tentativo.soglia} punti su 100.`}
          </p>
        </div>
        <Link className="pulsante secondario" href={`/lezioni/${lezione.id}`}>
          {superato ? "Torna alla lezione" : "Torna all'esercizio"}
        </Link>
      </section>
      {!soluzioni && lezione.mostra_soluzioni === "dopo_superamento" && tentativo.stato === "non_superato" && <p className="nota">Vedrai le soluzioni dopo aver superato la prova.</p>}
      <Revisione tentativo={tentativo} soluzioni={soluzioni} />
    </>
  );
}
