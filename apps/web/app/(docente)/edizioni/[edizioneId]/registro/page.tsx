import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PulsanteStampa from "@/components/PulsanteStampa";
import QuoteFad from "@/components/QuoteFad";
import TabellaFrequenza from "@/components/TabellaFrequenza";
import { getDb, registroEdizione } from "@/lib/dominio";
import { data, dataIso, dataOra, giornoEsteso, minuti, ora, STATI_TENTATIVO, TIPI_LEZIONE } from "@/lib/formato";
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
  const registro = await registroEdizione(edizione.id, await getDb());
  if (!registro) notFound();
  const { ente, regole, programma, sessioni, schede, fad, archivio } = registro;
  const pdf = `/edizioni/${edizione.id}/registro/pdf`;

  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo}>
        <a className="pulsante secondario" href={`/api/esporta/frequenza?edizione=${edizione.id}`} download>
          Scarica in CSV
        </a>
        <a className="pulsante secondario" href={pdf}>
          Report PDF di fine corso
        </a>
        <PulsanteStampa />
      </Intestazione>
      <p className="nota">
        {ente && `${ente}. `}Orari in ora italiana, misurati dal server. Gli avvisi applicano le regole di {regole.regione} ({regole.stato}): sono casi da controllare, non un giudizio di
        conformità. Generato il {dataOra(new Date())}.
      </p>

      <section>
        <h2>Programma</h2>
        {registro.edizione.riferimentoNormativo && <p>{registro.edizione.riferimentoNormativo}</p>}
        {programma.map((m) => (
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
        <QuoteFad {...fad} />
      </section>

      <section>
        <h2>Report giornalieri</h2>
        <p>
          {archivio.report === 0 ? (
            "Nessun report archiviato: li crea ogni notte il servizio in background."
          ) : (
            <>
              {archivio.report} archiviati, l&apos;ultimo il {dataOra(archivio.ultimo!)}.{" "}
              <a href={`/api/esporta/archivio?edizione=${edizione.id}`} download>
                Scarica l&apos;elenco in CSV
              </a>
            </>
          )}{" "}
          {archivio.conservareFinoAl && `Da conservare almeno fino al ${data(archivio.conservareFinoAl)} (CAM-02, regola in bozza).`}
        </p>
      </section>

      <h2>Presenze e fruizione</h2>
      {schede.map(({ allievo, righe, totali, frequenza, attivita, avvisi, contenutiScorm, presaVisione }) => {
        return (
          <section key={allievo.id} style={{ marginBottom: "2rem" }}>
            <h3>
              {allievo.nome} <span className="nota">{allievo.id}</span>
            </h3>
            <p className="nota">
              Sincrona {minuti(totali.sincrona)} · asincrona {minuti(totali.asincrona)} · totale {minuti(totali.totale)} ({frequenza}% delle ore) · attività completate{" "}
              {attivita.completate} di {attivita.totale} ·{" "}
              {registro.edizione.chiedePresaVisione && (presaVisione ? `scheda del corso letta il ${dataOra(presaVisione)} · ` : "scheda del corso non ancora confermata · ")}
              <a href={`${pdf}?allievo=${allievo.id}`} aria-label={`Scheda PDF di ${allievo.nome}`}>
                Scheda PDF
              </a>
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
            <TabellaFrequenza righe={righe} />
            {contenutiScorm.length > 0 && (
              <p className="nota">
                Contenuti SCORM: {contenutiScorm.map((t) => `${t.titolo} (${STATI_TENTATIVO[t.stato] ?? t.stato}${t.punteggio ? `, ${t.punteggio}` : ""})`).join("; ")}
              </p>
            )}
          </section>
        );
      })}
      {schede.length === 0 && <p>Nessun iscritto.</p>}
    </>
  );
}
