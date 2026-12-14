import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Tutor from "@/components/Tutor";
import { generaReportFrequenza, getDb, statoAllievo, totaliReport } from "@/lib/dominio";
import { dataOra, minuti, STATI_TENTATIVO } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";

export async function generateMetadata({ params }: { params: Promise<{ corsoId: string }> }): Promise<Metadata> {
  const db = await getDb();
  const [corso] = await db.query<{ titolo: string }>("SELECT titolo FROM corsi WHERE id = $1", [(await params).corsoId]);
  return { title: corso?.titolo ?? "Corso" };
}

export default async function Corso({ params }: { params: Promise<{ corsoId: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const { corsoId } = await params;
  const stato = await statoAllievo(sessione.id);
  // Solo i corsi a cui l'allievo è iscritto: un id nell'URL non basta.
  const iscrizione = stato?.iscrizioni.find((i) => i.corsoId === corsoId);
  if (!iscrizione) notFound();

  const db = await getDb();
  const [sessioni, pacchetti, report] = await Promise.all([
    db.query<{ id: string; titolo: string; inizio_previsto: Date; fine_prevista: Date; chiusa_il: Date | null }>(
      "SELECT id, titolo, inizio_previsto, fine_prevista, chiusa_il FROM sessioni_live WHERE edizione_id = $1 ORDER BY inizio_previsto",
      [iscrizione.edizioneId],
    ),
    db.query<{ id: string; titolo: string; versione: string; stato: string | null; punteggio: string | null }>(
      `SELECT p.id, p.titolo, p.versione, t.stato, t.punteggio::text
         FROM pacchetti_scorm p
         LEFT JOIN tentativi_scorm t ON t.pacchetto_id = p.id AND t.allievo_id = $1 AND t.edizione_id = $2
        WHERE p.corso_id = $3 ORDER BY p.id`,
      [sessione.id, iscrizione.edizioneId, corsoId],
    ),
    generaReportFrequenza(iscrizione.edizioneId, sessione.id, db),
  ]);
  const totali = totaliReport(report);

  return (
    <>
      <p className="nota">
        <Link href="/corsi">← I miei corsi</Link>
      </p>
      <h1>{iscrizione.corso}</h1>
      <p className="sottotitolo">
        Edizione {iscrizione.edizioneId} · {iscrizione.regione}
      </p>

      <h2>Contenuti</h2>
      {pacchetti.length === 0 ? (
        <p>Nessun contenuto disponibile.</p>
      ) : (
        <div className="griglia">
          {pacchetti.map((p) => (
            <article className="scheda" key={p.id}>
              <h3>{p.titolo}</h3>
              <span className={`etichetta ${p.stato === "superato" || p.stato === "completato" ? "ok" : ""}`}>
                {STATI_TENTATIVO[p.stato ?? "non_iniziato"]}
              </span>
              {p.punteggio && <span className="nota"> · punteggio {p.punteggio}</span>}
              <p>
                <Link className="pulsante" href={`/scorm/${p.id}`}>
                  {p.stato ? "Riprendi" : "Inizia"}
                </Link>
              </p>
            </article>
          ))}
        </div>
      )}

      <h2>Lezioni in diretta</h2>
      <table>
        <thead>
          <tr>
            <th>Lezione</th>
            <th>Inizio</th>
            <th>Stato</th>
          </tr>
        </thead>
        <tbody>
          {sessioni.map((s) => (
            <tr key={s.id}>
              <td>{s.titolo}</td>
              <td>{dataOra(s.inizio_previsto)}</td>
              <td>{s.chiusa_il ? "Conclusa" : "In programma"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>La mia frequenza</h2>
      <p className="nota">
        Sincrona {minuti(totali.sincrona)} · asincrona {minuti(totali.asincrona)} · totale {minuti(totali.totale)}
      </p>
      <table>
        <thead>
          <tr>
            <th>Giorno</th>
            <th>Fascia oraria</th>
            <th className="numero">Minuti</th>
            <th>Modalità</th>
            <th>Attività</th>
          </tr>
        </thead>
        <tbody>
          {report.map((r, indice) => (
            <tr key={indice}>
              <td>{r.giorno}</td>
              <td>{r.fasciaOraria}</td>
              <td className="numero">{r.durataMinuti}</td>
              <td>{r.modalita}</td>
              <td>{r.attivita}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Tutor AI</h2>
      <Tutor corsoId={corsoId} />
    </>
  );
}
