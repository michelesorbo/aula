import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Icona, { ICONE_LEZIONE } from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Progresso, Stato, Titolo } from "@/components/Pagina";
import PulsanteStampa from "@/components/PulsanteStampa";
import TabellaFrequenza from "@/components/TabellaFrequenza";
import { getDb, requisitiAttestato } from "@/lib/dominio";
import { leggiClasse } from "@/lib/classe";
import { dataOra, minuti, STATI_LEZIONE, STATI_TENTATIVO, TIPI_LEZIONE } from "@/lib/formato";
import { richiediEdizione } from "@/lib/permessi";
import { mandaPromemoria } from "../../../azioni";

// Il codice e non il nome: il titolo resta nella cronologia del browser.
export async function generateMetadata({ params }: { params: Promise<{ allievoId: string }> }): Promise<Metadata> {
  return { title: `Scheda allievo ${(await params).allievoId}` };
}

export default async function SchedaAllievo({ params }: { params: Promise<{ edizioneId: string; allievoId: string }> }) {
  const { edizioneId, allievoId } = await params;
  const { sessione, edizione, gestisce } = await richiediEdizione(edizioneId);
  const [allievo] = await leggiClasse(edizione, allievoId);
  if (!allievo) notFound();
  const db = await getDb();
  const [requisiti, prove] = await Promise.all([
    requisitiAttestato(edizione.id, allievo.id, db),
    db.query<{ id: string; tipo: "quiz" | "compito"; titolo: string; numero: number | null; stato: string; voto: number | null; quando: Date }>(
      `SELECT t.id, 'quiz' AS tipo, l.titolo, t.numero, t.stato, t.punteggio::float8 AS voto, coalesce(t.inviato_il, t.iniziato_il) AS quando
         FROM tentativi_quiz t JOIN lezioni l ON l.quiz_id = t.quiz_id WHERE t.edizione_id = $1 AND t.allievo_id = $2
       UNION ALL
       SELECT c.id, 'compito', l.titolo, NULL, c.esito, c.voto::float8, c.inviata_il
         FROM consegne c JOIN lezioni l ON l.id = c.lezione_id WHERE c.edizione_id = $1 AND c.allievo_id = $2
       ORDER BY quando DESC`,
      [edizione.id, allievo.id],
    ),
  ]);
  const esiti: Record<string, string> = { ...STATI_TENTATIVO, da_valutare: "Da valutare", approvata: "Approvato", da_rifare: "Da rifare" };

  return (
    <>
      <Titolo
        titolo={allievo.nome}
        sotto={`${allievo.id} · ultimo accesso ${allievo.ultimoAccesso ? dataOra(allievo.ultimoAccesso) : "mai"}`}
        briciole={[
          ["Edizioni", "/edizioni"],
          [`${edizione.corso} (${edizione.id})`, `/edizioni/${edizione.id}`],
        ]}
      >
        {sessione.ruolo === "amministratore" && (
          <Link className="pulsante secondario" href={`/amministrazione/utenti/${allievo.id}`}>
            Dati e accesso
          </Link>
        )}
        <a className="pulsante secondario" href={`/edizioni/${edizione.id}/registro/pdf?allievo=${allievo.id}`}>
          Scheda PDF
        </a>
        {gestisce && edizione.stato === "attiva" && !allievo.chiusaIl && (
          <Modulo azione={mandaPromemoria} compatto stile="secondario" valori={{ edizioneId: edizione.id, allievoId: allievo.id }} invio="Manda un promemoria" />
        )}
        <PulsanteStampa />
      </Titolo>
      {allievo.chiusaIl && (
        <p className="messaggio avviso" style={{ marginBottom: "1rem" }}>
          Iscrizione chiusa il {dataOra(allievo.chiusaIl)} dopo un recesso. Non entra più nel corso; quello che ha già frequentato resta nel registro.
        </p>
      )}
      <div className="numeri">
        <div>
          <strong>{allievo.percorso.percentuale}%</strong>attività online completate
        </div>
        <div>
          <strong>{allievo.frequenza}%</strong>frequenza: {minuti(allievo.totali.totale)} su {edizione.ore_totali} ore
        </div>
        <div>
          <strong>{prove.length}</strong>prove consegnate o in corso
        </div>
      </div>
      <div className="colonne">
        <div className="pila">
          <section>
            <h2 style={{ marginTop: 0 }}>Percorso</h2>
            {allievo.percorso.totale > 0 && <Progresso valore={allievo.percorso.percentuale} nome="Avanzamento" />}
            {allievo.percorso.moduli.map((m) => (
              <div key={m.id} style={{ marginTop: "1rem" }}>
                <h3 style={{ marginBottom: ".5rem" }}>{m.titolo}</h3>
                <ul className="elenco">
                  {m.lezioni.map((l) => (
                    <li key={l.id}>
                      <span className={`tipo ${l.stato}`}>
                        <Icona nome={ICONE_LEZIONE[l.tipo]!} />
                      </span>
                      <span className="principale">
                        <strong>{l.titolo}</strong>
                        <small>
                          {TIPI_LEZIONE[l.tipo]}
                          {l.voto !== null && ` · voto ${Math.round(l.voto)}/100`}
                        </small>
                      </span>
                      <Stato stato={l.stato} testo={STATI_LEZIONE[l.stato]!} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
          <section>
            <h2>Frequenza</h2>
            <p className="nota">
              In aula o in diretta {minuti(allievo.totali.sincrona)}, online {minuti(allievo.totali.asincrona)}.
            </p>
            <TabellaFrequenza righe={allievo.report} />
          </section>
        </div>
        <div className="pila">
          <section className="scheda">
            <h2>Requisiti per l&apos;attestato</h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {requisiti.map((r) => (
                <li key={r.nome} style={{ display: "flex", gap: ".55rem", margin: ".55rem 0", lineHeight: 1.4 }}>
                  <span style={{ color: r.soddisfatto ? "var(--ok)" : "var(--bordo-forte)" }}>
                    <Icona nome={r.soddisfatto ? "cerchioSpunta" : "cerchio"} />
                  </span>
                  <span>
                    {r.nome}
                    <span className="solo-lettori">{r.soddisfatto ? ": raggiunto." : ": non ancora."}</span>
                    <small className="nota" style={{ display: "block" }}>
                      {r.dettaglio}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className="scheda">
            <h2>Prove</h2>
            {prove.length === 0 && <p>Nessuna prova.</p>}
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {prove.map((p) => (
                <li key={p.id} style={{ margin: ".7rem 0" }}>
                  {p.stato !== "in_corso" ? <Link href={`/valutazioni/${p.tipo === "quiz" ? "quiz" : "consegne"}/${p.id}`}>{p.titolo}</Link> : p.titolo}
                  <br />
                  <span className="nota">
                    {dataOra(p.quando)}
                    {p.numero !== null && ` · tentativo ${p.numero}`}
                    {p.voto !== null && ` · ${p.voto}/100`}
                  </span>{" "}
                  <Stato stato={p.stato} testo={esiti[p.stato] ?? p.stato} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
