import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Titolo } from "@/components/Pagina";
import PulsanteStampa from "@/components/PulsanteStampa";
import SchedaCorso from "@/components/SchedaCorso";
import { getDb, leggiCorso, presaVisione, schedaCorso } from "@/lib/dominio";
import { dataOra } from "@/lib/formato";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";
import { confermaScheda } from "../../../azioni";

export const metadata: Metadata = { title: "Scheda del corso" };

export default async function PaginaScheda({ params }: { params: Promise<{ corsoId: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const { corsoId } = await params;
  const iscrizione = await iscrizioneAlCorso(sessione.id, corsoId);
  if (!iscrizione) notFound();
  const db = await getDb();
  const [scheda, corso, confermata] = await Promise.all([
    schedaCorso(iscrizione.edizione_id, db),
    leggiCorso(corsoId, db),
    presaVisione(iscrizione.edizione_id, sessione.id, db),
  ]);
  if (!scheda) notFound();
  return (
    <>
      <Titolo
        titolo="Scheda del corso"
        sotto={scheda.titolo}
        briciole={[
          ["I miei corsi", "/corsi"],
          [iscrizione.corso, `/corsi/${corsoId}`],
        ]}
      >
        <PulsanteStampa />
      </Titolo>
      <div className="pila">
        <SchedaCorso scheda={scheda} />
        {corso?.presa_visione && (
          <section className="scheda">
            <h2>Presa visione</h2>
            {confermata ? (
              <p className="messaggio ok">Hai confermato la presa visione il {dataOra(confermata)}.</p>
            ) : (
              <>
                <p>
                  Confermando dichiari di aver letto questa scheda e di accettarla. L&apos;ente lo registra con la data e l&apos;ora.
                  {corso.sicurezza_lavoro && " Le lezioni online si aprono dopo la conferma."}
                </p>
                <Modulo azione={confermaScheda} compatto invio="Ho letto la scheda e la accetto" valori={{ corsoId }} />
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}
