import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import Modulo from "@/components/Modulo";
import { Titolo } from "@/components/Pagina";
import PulsanteStampa from "@/components/PulsanteStampa";
import { testoInHtml } from "@/lib/didattica";
import { getDb, leggiCorso, presaVisione, schedaCorso } from "@/lib/dominio";
import { data, dataOra, MODALITA_CORSO, TIPI_LEZIONE } from "@/lib/formato";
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
  const voci: Array<[string, string]> = [
    ["Ente", scheda.ente],
    ["Docente", scheda.docente],
    ["Date", `${data(scheda.dal)} – ${data(scheda.al)}`],
    ["Durata", `${scheda.ore} ore`],
    ["Modalità", MODALITA_CORSO[scheda.modalita] ?? scheda.modalita],
    ["Frequenza minima", `${scheda.frequenzaMinima}% delle ore`],
    ["Riferimento normativo", scheda.riferimentoNormativo],
  ];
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
        <section className="scheda">
          {scheda.descrizione && <p>{scheda.descrizione}</p>}
          <dl>
            {voci
              .filter(([, valore]) => valore)
              .map(([nome, valore]) => (
                <Fragment key={nome}>
                  <dt>{nome}</dt>
                  <dd>{valore}</dd>
                </Fragment>
              ))}
          </dl>
        </section>
        {scheda.obiettivi && (
          <section className="scheda">
            <h2>Obiettivi</h2>
            <div dangerouslySetInnerHTML={{ __html: testoInHtml(scheda.obiettivi) }} />
          </section>
        )}
        <section className="scheda">
          <h2>Programma</h2>
          {scheda.programma.length === 0 && <p>Solo lezioni in aula o in diretta: le date sono nel calendario del corso.</p>}
          {scheda.programma.map((m, i) => (
            <div key={i}>
              <h3>{m.titolo}</h3>
              <ul>
                {m.lezioni.map((l, j) => (
                  <li key={j}>
                    {l.titolo} <span className="nota">({TIPI_LEZIONE[l.tipo] ?? l.tipo}, {l.minuti} min)</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {corso?.presa_visione && (
          <section className="scheda">
            <h2>Presa visione</h2>
            {confermata ? (
              <p className="messaggio ok">Hai confermato di aver letto la scheda il {dataOra(confermata)}.</p>
            ) : (
              <>
                <p>Confermando, l&apos;ente registra che hai letto questa scheda, con la data e l&apos;ora.</p>
                <Modulo azione={confermaScheda} compatto invio="Ho letto la scheda del corso" valori={{ corsoId }} />
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}
