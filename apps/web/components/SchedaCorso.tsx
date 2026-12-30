// Contenuto della scheda del corso: lo stesso per l'allievo che la conferma (ASR-08)
// e per chi gestisce o controlla l'edizione.
import { Fragment } from "react";
import { testoInHtml } from "@/lib/didattica";
import type { SchedaCorso as Scheda } from "@/lib/dominio";
import { data, MODALITA_CORSO, TIPI_LEZIONE } from "@/lib/formato";

export default function SchedaCorso({ scheda }: { scheda: Scheda }) {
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
      {scheda.progettuale.length > 0 && (
        <section className="scheda">
          <h2>Come funziona il corso</h2>
          {scheda.progettuale.map(({ voce, testo }) => (
            <div key={voce}>
              <h3>{voce}</h3>
              <p style={{ whiteSpace: "pre-line" }}>{testo}</p>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
