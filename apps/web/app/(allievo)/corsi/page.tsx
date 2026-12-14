import type { Metadata } from "next";
import Link from "next/link";
import { statoAllievo } from "@/lib/dominio";
import { data, minuti } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "I miei corsi" };

export default async function Corsi() {
  const sessione = await richiediRuolo("allievo");
  const stato = await statoAllievo(sessione.id);
  const iscrizioni = stato?.iscrizioni ?? [];

  return (
    <>
      <h1>I miei corsi</h1>
      <p className="sottotitolo">Ciao {sessione.nome}: ecco i corsi a cui sei iscritto.</p>
      {iscrizioni.length === 0 && <p>Non risulti iscritto a nessun corso.</p>}
      <div className="griglia">
        {iscrizioni.map((i) => (
          <article className="scheda" key={i.edizioneId}>
            <h3>
              <Link href={`/corsi/${i.corsoId}`}>{i.corso}</Link>
            </h3>
            <span className="etichetta">{i.regione}</span>
            <dl>
              <dt>Frequenza</dt>
              <dd>{minuti(i.minutiFrequenza.totale)}</dd>
              <dt>Test</dt>
              <dd>
                {i.test.svolti} su {i.test.previsti}
              </dd>
              <dt>Contenuti</dt>
              <dd>
                {i.contenutiScorm.completati} su {i.contenutiScorm.totali} completati
              </dd>
              <dt>Ultimo accesso</dt>
              <dd>{i.ultimoAccesso ? data(i.ultimoAccesso) : "mai"}</dd>
            </dl>
          </article>
        ))}
      </div>
    </>
  );
}
