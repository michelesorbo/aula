import type { Metadata } from "next";
import Link from "next/link";
import { copertina } from "@/components/Copertina";
import { Progresso, Stato, Titolo, Vuoto } from "@/components/Pagina";
import { getDb, percorsoAllievo, statoAllievo } from "@/lib/dominio";
import { data, minuti, STATI_EDIZIONE } from "@/lib/formato";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "I miei corsi" };

export default async function Corsi() {
  const sessione = await richiediRuolo("allievo");
  const db = await getDb();
  const stato = await statoAllievo(sessione.id);
  // Un corso compare una volta sola, con l'edizione in cui lo si segue adesso.
  const corsi = [];
  for (const corsoId of new Set(stato?.iscrizioni.map((i) => i.corsoId))) {
    const iscrizione = await iscrizioneAlCorso(sessione.id, corsoId);
    if (!iscrizione) continue;
    const frequenza = stato!.iscrizioni.find((i) => i.edizioneId === iscrizione.edizione_id)!;
    corsi.push({ ...iscrizione, frequenza, percorso: await percorsoAllievo(corsoId, iscrizione.edizione_id, sessione.id, db) });
  }

  return (
    <>
      <Titolo titolo="I miei corsi" sotto={corsi.length > 0 ? "Riprendi da dove avevi lasciato." : undefined} />
      {corsi.length === 0 && (
        <Vuoto
          titolo="Non sei ancora iscritto a un corso"
          azione={
            <Link className="pulsante" href="/catalogo">
              Sfoglia il catalogo
            </Link>
          }
        >
          Scegline uno dal catalogo. Se ti iscrive la segreteria, riceverai una notifica.
        </Vuoto>
      )}
      <div className="griglia">
        {corsi.map((c) => (
          <article key={c.edizione_id} className={`scheda-corso tema-${c.tema}`}>
            <div {...copertina(c.copertina_id)}>
              <h3>
                <Link href={`/corsi/${c.corso_id}`}>{c.corso}</Link>
              </h3>
            </div>
            <div className="corpo">
              <div>
                <Progresso valore={c.percorso.percentuale} nome={`Avanzamento in ${c.corso}`} />
                <p className="nota" style={{ marginTop: ".4rem" }}>
                  {c.percorso.totale === 0 ? "Solo lezioni in aula o in diretta" : `${c.percorso.completate} di ${c.percorso.totale} attività completate`}
                </p>
              </div>
              <p className="nota">
                Frequenza: {minuti(c.frequenza.minutiFrequenza.totale)} · fino al {data(c.data_fine)}
              </p>
              <p>
                <Stato stato={c.stato} testo={STATI_EDIZIONE[c.stato]!} />
              </p>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
