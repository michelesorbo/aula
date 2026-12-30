import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Titolo } from "@/components/Pagina";
import { getDb, leggiLezione, leggiQuiz } from "@/lib/dominio";
import { TIPI_LEZIONE } from "@/lib/formato";
import { FORMATO_UUID, richiediCorsoModificabile } from "@/lib/permessi";
import { eliminaElemento } from "../../../azioni";
import Editor from "./Editor";

export async function generateMetadata({ params }: { params: Promise<{ corsoId: string; lezioneId: string }> }): Promise<Metadata> {
  const { corsoId, lezioneId } = await params;
  const { corso } = await richiediCorsoModificabile(corsoId);
  const lezione = FORMATO_UUID.test(lezioneId) ? await leggiLezione(lezioneId, await getDb()) : null;
  return { title: lezione?.corso_id === corso.id ? `Modifica "${lezione.titolo}"` : "Modifica lezione" };
}

export default async function ModificaLezione({ params }: { params: Promise<{ corsoId: string; lezioneId: string }> }) {
  const { corsoId, lezioneId } = await params;
  const { corso } = await richiediCorsoModificabile(corsoId);
  if (!FORMATO_UUID.test(lezioneId)) notFound();
  const db = await getDb();
  const lezione = await leggiLezione(lezioneId, db);
  if (!lezione || lezione.corso_id !== corso.id) notFound();
  const quiz = lezione.quiz_id ? await leggiQuiz(lezione.quiz_id, db) : null;
  const pacchetti =
    lezione.tipo === "scorm"
      ? await db.query<{ id: string; titolo: string; versione: string }>("SELECT id, titolo, versione FROM pacchetti_scorm WHERE corso_id = $1 ORDER BY titolo", [corso.id])
      : [];
  const { titolo, pubblicata, obbligatoria, durata_minuti, minuti_minimi, pacchetto_id } = lezione;
  return (
    <>
      <Titolo
        titolo={TIPI_LEZIONE[lezione.tipo]!}
        sotto={lezione.modulo}
        briciole={[
          ["Corsi", "/progettazione"],
          [corso.titolo, `/progettazione/${corso.id}`],
        ]}
      >
        <Modulo
          azione={eliminaElemento}
          compatto
          stile="pericolo piccolo"
          invio="Elimina"
          valori={{ tabella: "lezioni", id: lezioneId, torna: "on" }}
          conferma={`Eliminare "${titolo}"? Non si può annullare.`}
        />
      </Titolo>
      <Editor
        corsoId={corso.id}
        lezioneId={lezioneId}
        tipo={lezione.tipo}
        iniziale={{ titolo, pubblicata, obbligatoria, durata_minuti, minuti_minimi, pacchetto_id }}
        blocchiIniziali={lezione.blocchi}
        quiz={
          quiz && {
            impostazioni: {
              istruzioni: quiz.istruzioni,
              tipo: quiz.tipo,
              soglia: quiz.soglia,
              tentativi_massimi: quiz.tentativi_massimi,
              tempo_minuti: quiz.tempo_minuti,
              domande_estratte: quiz.domande_estratte,
              mescola_domande: quiz.mescola_domande,
              mescola_risposte: quiz.mescola_risposte,
              mostra_soluzioni: quiz.mostra_soluzioni,
            },
            domande: quiz.domande,
          }
        }
        pacchetti={pacchetti}
      />
    </>
  );
}
