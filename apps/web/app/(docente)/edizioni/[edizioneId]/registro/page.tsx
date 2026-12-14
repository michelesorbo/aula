import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PulsanteStampa from "@/components/PulsanteStampa";
import { avvisiFrequenza, generaReportFrequenza, getDb, regoleRegione, totaliReport } from "@/lib/dominio";
import { data, dataOra, minuti, STATI_TENTATIVO } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";

export async function generateMetadata({ params }: { params: Promise<{ edizioneId: string }> }): Promise<Metadata> {
  // Il titolo diventa anche il nome proposto per il PDF stampato.
  return { title: `Registro ${(await params).edizioneId}` };
}

// Registro dell'edizione: presenze e fruizione per allievo (CAL-04, CAM-04),
// stampabile (CAL-07). Il docente vede le sue edizioni; l'ispettore tutte.
export default async function Registro({ params }: { params: Promise<{ edizioneId: string }> }) {
  const sessione = await richiediRuolo("docente", "ispettore");
  const { edizioneId } = await params;
  const db = await getDb();

  const [edizione] = await db.query<{
    id: string; corso: string; regione: string; docente_id: string; docente: string; data_inizio: string; data_fine: string;
  }>(
    `SELECT e.id, c.titolo AS corso, c.regione, e.docente_id, d.nome AS docente, e.data_inizio::text, e.data_fine::text
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id
      WHERE e.id = $1`,
    [edizioneId],
  );
  if (!edizione || (sessione.ruolo === "docente" && edizione.docente_id !== sessione.id)) notFound();

  const [iscritti, sessioni, tentativi] = await Promise.all([
    db.query<{ id: string; nome: string }>(
      "SELECT a.id, a.nome FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id WHERE i.edizione_id = $1 ORDER BY a.nome",
      [edizioneId],
    ),
    db.query<{ titolo: string; inizio_previsto: Date; fine_prevista: Date; chiusa_il: Date | null }>(
      "SELECT titolo, inizio_previsto, fine_prevista, chiusa_il FROM sessioni_live WHERE edizione_id = $1 ORDER BY inizio_previsto",
      [edizioneId],
    ),
    db.query<{ allievo_id: string; titolo: string; stato: string; punteggio: string | null }>(
      `SELECT t.allievo_id, p.titolo, t.stato, t.punteggio::text
         FROM tentativi_scorm t JOIN pacchetti_scorm p ON p.id = t.pacchetto_id
        WHERE t.edizione_id = $1 ORDER BY p.titolo`,
      [edizioneId],
    ),
  ]);

  const regole = regoleRegione(edizione.regione);
  const concluse = sessioni
    .filter((s) => s.chiusa_il)
    .map((s) => ({ titolo: s.titolo, inizioPrevisto: s.inizio_previsto, finePrevista: s.fine_prevista }));
  const schede = await Promise.all(
    iscritti.map(async (allievo) => {
      const righe = await generaReportFrequenza(edizioneId, allievo.id, db);
      return { allievo, righe, totali: totaliReport(righe), avvisi: avvisiFrequenza(righe, regole, concluse) };
    }),
  );

  return (
    <>
      <p className="nota non-stampare">
        <Link href="/edizioni">← Edizioni</Link>
      </p>
      <h1>Registro · {edizione.corso}</h1>
      <p className="sottotitolo">
        Edizione {edizione.id} · {edizione.regione} · docente {edizione.docente} · {data(edizione.data_inizio)} –{" "}
        {data(edizione.data_fine)}
      </p>
      <p className="non-stampare">
        <PulsanteStampa />
      </p>
      <p className="nota">
        Orari in ora italiana, misurati dal server. Gli avvisi applicano le regole di {regole.regione} ({regole.stato}): sono
        casi da controllare, non un giudizio di conformità. Generato il {dataOra(new Date())}.
      </p>

      {schede.map(({ allievo, righe, totali, avvisi }) => (
        <section key={allievo.id}>
          <h2>
            {allievo.nome} <span className="nota">{allievo.id}</span>
          </h2>
          <p className="nota">
            Sincrona {minuti(totali.sincrona)} · asincrona {minuti(totali.asincrona)} · totale {minuti(totali.totale)}
          </p>
          {avvisi.length > 0 && (
            <ul className="avvisi">
              {avvisi.map((a, i) => (
                <li key={i}>
                  <strong>{a.requisito}</strong> {a.messaggio}
                </li>
              ))}
            </ul>
          )}
          {righe.length === 0 ? (
            <p>Nessun collegamento registrato.</p>
          ) : (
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
                {righe.map((r, i) => (
                  <tr key={i}>
                    <td>{r.giorno}</td>
                    <td>{r.fasciaOraria}</td>
                    <td className="numero">{r.durataMinuti}</td>
                    <td>{r.modalita}</td>
                    <td>{r.attivita}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tentativi.filter((t) => t.allievo_id === allievo.id).length > 0 && (
            <p className="nota">
              Contenuti SCORM:{" "}
              {tentativi
                .filter((t) => t.allievo_id === allievo.id)
                .map((t) => `${t.titolo} (${STATI_TENTATIVO[t.stato] ?? t.stato}${t.punteggio ? `, ${t.punteggio}` : ""})`)
                .join("; ")}
            </p>
          )}
        </section>
      ))}
    </>
  );
}
