import type { Metadata } from "next";
import Link from "next/link";
import { copertina } from "@/components/Copertina";
import Icona from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Stato, Titolo, Vuoto } from "@/components/Pagina";
import { getDb } from "@/lib/dominio";
import { STATI_CORSO } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";
import { duplica } from "./azioni";

export const metadata: Metadata = { title: "Progettazione" };

export default async function Progettazione({ searchParams }: { searchParams: Promise<{ archiviati?: string }> }) {
  const sessione = await richiediRuolo("docente", "amministratore");
  const archiviati = (await searchParams).archiviati !== undefined;
  const db = await getDb();
  const corsi = await db.query<{ id: string; titolo: string; descrizione: string; stato: string; tema: string; copertina_id: string | null; ore_totali: number; regione: string; lezioni: number; esercizi: number; edizioni: number }>(
    `SELECT c.id, c.titolo, c.descrizione, c.stato, c.tema, c.copertina_id, c.ore_totali, c.regione,
            (SELECT count(*)::int FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE m.corso_id = c.id) AS lezioni,
            (SELECT count(*)::int FROM quiz q WHERE q.corso_id = c.id) AS esercizi,
            (SELECT count(*)::int FROM edizioni e WHERE e.corso_id = c.id) AS edizioni
       FROM corsi c
      WHERE ($1 = 'amministratore' OR c.creato_da = $2 OR EXISTS (SELECT 1 FROM edizioni e WHERE e.corso_id = c.id AND e.docente_id = $2))
        AND (c.stato = 'archiviato') = $3
      ORDER BY c.aggiornato_il DESC, c.titolo`,
    [sessione.ruolo, sessione.id, archiviati],
  );
  return (
    <>
      <Titolo titolo={archiviati ? "Corsi archiviati" : "Corsi"} sotto="Costruisci lezioni, esercizi e pacchetti SCORM. Un corso si può riusare in tutte le edizioni che vuoi.">
        <Link className="pulsante" href="/progettazione/nuovo">
          <Icona nome="piu" /> Nuovo corso
        </Link>
      </Titolo>
      {corsi.length === 0 ? (
        <Vuoto titolo={archiviati ? "Nessun corso archiviato" : "Ancora nessun corso"}>{archiviati ? "" : "Bastano un titolo e le ore: il resto lo aggiungi quando vuoi."}</Vuoto>
      ) : (
        <div className="griglia">
          {corsi.map((c) => (
            <article key={c.id} className={`scheda-corso tema-${c.tema}`}>
              <div {...copertina(c.copertina_id)}>
                <h2>
                  <Link href={`/progettazione/${c.id}`}>{c.titolo}</Link>
                </h2>
              </div>
              <div className="corpo">
                <p>
                  <Stato stato={c.stato} testo={STATI_CORSO[c.stato]!} />
                </p>
                {c.descrizione && <p>{c.descrizione}</p>}
                <p className="nota">
                  {c.lezioni} attività, di cui {c.esercizi} {c.esercizi === 1 ? "esercizio" : "esercizi"} · {c.ore_totali} ore · {c.regione} · {c.edizioni}{" "}
                  {c.edizioni === 1 ? "edizione" : "edizioni"}
                </p>
                <div className="azioni">
                  <Modulo azione={duplica} invio="Duplica" valori={{ corsoId: c.id }} stile="secondario piccolo" compatto />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="nota" style={{ marginTop: "1.5rem" }}>
        <Link href={archiviati ? "/progettazione" : "/progettazione?archiviati"}>{archiviati ? "Torna ai corsi attivi" : "Vedi i corsi archiviati"}</Link>
      </p>
    </>
  );
}
