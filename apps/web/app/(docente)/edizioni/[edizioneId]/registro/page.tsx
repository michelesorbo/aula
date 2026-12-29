import type { Metadata } from "next";
import PulsanteStampa from "@/components/PulsanteStampa";
import TabellaFrequenza from "@/components/TabellaFrequenza";
import { leggiClasse } from "@/lib/classe";
import { avvisiFrequenza, getDb, leggiCorso, leggiImpostazioni, regoleRegione, strutturaCorso } from "@/lib/dominio";
import { dataIso, dataOra, giornoEsteso, minuti, ora, STATI_TENTATIVO, TIPI_LEZIONE } from "@/lib/formato";
import { sessioniInCalendario } from "@/lib/letture";
import { richiediEdizione } from "@/lib/permessi";
import Intestazione from "../Intestazione";

export async function generateMetadata({ params }: { params: Promise<{ edizioneId: string }> }): Promise<Metadata> {
  // Il titolo diventa anche il nome proposto per il PDF stampato.
  return { title: `Registro ${(await params).edizioneId}` };
}

// Fascicolo dell'edizione: programma, calendario, presenze e fruizione per
// allievo (CAL-04, CAM-04), stampabile (CAL-07).
export default async function Registro({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione } = await richiediEdizione((await params).edizioneId);
  const db = await getDb();
  const [corso, moduli, sessioni, classe, tentativi, { ente }] = await Promise.all([
    leggiCorso(edizione.corso_id, db),
    strutturaCorso(edizione.corso_id, db, { soloPubblicate: true }),
    sessioniInCalendario(sessione, { edizioneId: edizione.id }),
    leggiClasse(edizione),
    db.query<{ allievo_id: string; titolo: string; stato: string; punteggio: string | null }>(
      `SELECT t.allievo_id, p.titolo, t.stato, t.punteggio::text
         FROM tentativi_scorm t JOIN pacchetti_scorm p ON p.id = t.pacchetto_id
        WHERE t.edizione_id = $1 ORDER BY p.titolo`,
      [edizione.id],
    ),
    leggiImpostazioni(db),
  ]);
  const regole = regoleRegione(edizione.regione);
  const concluse = sessioni.filter((s) => s.chiusa_il).map((s) => ({ titolo: s.titolo, inizioPrevisto: s.inizio_previsto, finePrevista: s.fine_prevista }));

  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo}>
        <a className="pulsante secondario" href={`/api/esporta/frequenza?edizione=${edizione.id}`} download>
          Scarica in CSV
        </a>
        <PulsanteStampa />
      </Intestazione>
      <p className="nota">
        {ente.nome}. Orari in ora italiana, misurati dal server. Gli avvisi applicano le regole di {regole.regione} ({regole.stato}): sono casi da controllare, non un giudizio di
        conformità. Generato il {dataOra(new Date())}.
      </p>

      <section>
        <h2>Programma</h2>
        {corso!.riferimento_normativo && <p>{corso!.riferimento_normativo}</p>}
        {moduli.map((m) => (
          <div key={m.id}>
            <h3>{m.titolo}</h3>
            <ul>
              {m.lezioni.map((l) => (
                <li key={l.id}>
                  {l.titolo} <span className="nota">({TIPI_LEZIONE[l.tipo]}, {l.durata_minuti} min)</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section>
        <h2>Calendario</h2>
        {sessioni.length === 0 ? (
          <p>Nessuna lezione in aula o in diretta.</p>
        ) : (
          <div className="tabella">
            <table>
              <thead>
                <tr>
                  <th>Lezione</th>
                  <th>Giorno</th>
                  <th>Orario</th>
                  <th>Dove</th>
                  <th>Stato</th>
                </tr>
              </thead>
              <tbody>
                {sessioni.map((s) => (
                  <tr key={s.id}>
                    <td>{s.titolo}</td>
                    <td>
                      {giornoEsteso(s.inizio_previsto)} {dataIso(s.inizio_previsto).slice(0, 4)}
                    </td>
                    <td>
                      {ora(s.inizio_previsto)}–{ora(s.fine_prevista)}
                    </td>
                    <td>{s.modalita === "presenza" ? `In presenza${s.luogo ? `, ${s.luogo}` : ""}` : s.piattaforma || "Videoconferenza"}</td>
                    <td>{s.chiusa_il ? "Conclusa" : "Non conclusa"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <h2>Presenze e fruizione</h2>
      {classe.map((a) => {
        const avvisi = avvisiFrequenza(a.report, regole, concluse);
        const scorm = tentativi.filter((t) => t.allievo_id === a.id);
        return (
          <section key={a.id} style={{ marginBottom: "2rem" }}>
            <h3>
              {a.nome} <span className="nota">{a.id}</span>
            </h3>
            <p className="nota">
              Sincrona {minuti(a.totali.sincrona)} · asincrona {minuti(a.totali.asincrona)} · totale {minuti(a.totali.totale)} ({a.frequenza}% delle ore) · attività completate{" "}
              {a.percorso.completate} di {a.percorso.totale}
            </p>
            {avvisi.length > 0 && (
              <ul className="avvisi">
                {avvisi.map((v, i) => (
                  <li key={i}>
                    <strong>{v.requisito}</strong> {v.messaggio}
                  </li>
                ))}
              </ul>
            )}
            <TabellaFrequenza righe={a.report} />
            {scorm.length > 0 && (
              <p className="nota">
                Contenuti SCORM: {scorm.map((t) => `${t.titolo} (${STATI_TENTATIVO[t.stato] ?? t.stato}${t.punteggio ? `, ${t.punteggio}` : ""})`).join("; ")}
              </p>
            )}
          </section>
        );
      })}
      {classe.length === 0 && <p>Nessun iscritto.</p>}
    </>
  );
}
