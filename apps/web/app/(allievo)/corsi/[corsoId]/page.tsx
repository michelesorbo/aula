import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { copertina } from "@/components/Copertina";
import Calendario from "@/components/Calendario";
import { ElencoDiscussioni, NuovaDiscussione } from "@/components/Discussioni";
import Icona, { ICONE_LEZIONE } from "@/components/Icona";
import { Linguette } from "@/components/Linguette";
import { Segmenti, Stato, Vuoto } from "@/components/Pagina";
import Tutor from "@/components/Tutor";
import { testoInHtml } from "@/lib/didattica";
import { generaReportFrequenza, getDb, leggiCorso, percorsoAllievo, presaVisione, requisitiAttestato, totaliReport } from "@/lib/dominio";
import { data, giaContati, minuti, STATI_LEZIONE, TIPI_LEZIONE } from "@/lib/formato";
import { avvisiVisibili, discussioniVisibili, sessioniInCalendario } from "@/lib/letture";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

export async function generateMetadata({ params }: { params: Promise<{ corsoId: string }> }): Promise<Metadata> {
  const db = await getDb();
  const [corso] = await db.query<{ titolo: string }>("SELECT titolo FROM corsi WHERE id = $1 AND stato <> 'bozza'", [(await params).corsoId]);
  return { title: corso?.titolo ?? "Corso" };
}

const VISTE = ["percorso", "calendario", "attestato", "forum"] as const;
type Vista = (typeof VISTE)[number];

export default async function PaginaCorso({ params, searchParams }: { params: Promise<{ corsoId: string }>; searchParams: Promise<{ vista?: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const { corsoId } = await params;
  const richiesta = (await searchParams).vista;
  const vista: Vista = VISTE.find((v) => v === richiesta) ?? "percorso";
  // Solo i corsi a cui l'allievo è iscritto: un id nell'URL non basta.
  const iscrizione = await iscrizioneAlCorso(sessione.id, corsoId);
  if (!iscrizione) notFound();
  const edizioneId = iscrizione.edizione_id;
  const db = await getDb();
  const [corso, percorso, sessioni, report, requisiti, avvisi, forum, schedaLetta, [attestato]] = await Promise.all([
    leggiCorso(corsoId, db),
    percorsoAllievo(corsoId, edizioneId, sessione.id, db),
    sessioniInCalendario(sessione, { edizioneId }),
    generaReportFrequenza(edizioneId, sessione.id, db),
    requisitiAttestato(edizioneId, sessione.id, db),
    avvisiVisibili(sessione, { edizioneId, limite: 5 }),
    discussioniVisibili(sessione, "forum", edizioneId),
    presaVisione(edizioneId, sessione.id, db),
    db.query<{ id: string }>("SELECT id FROM attestati WHERE edizione_id = $1 AND allievo_id = $2 AND revocato_il IS NULL", [edizioneId, sessione.id]),
  ]);
  const totali = totaliReport(report);
  const aperta = iscrizione.stato !== "pianificata";
  const gradimento = requisiti.find((r) => r.nome === "Questionario di gradimento");
  const prossima = aperta && !attestato ? percorso.prossima : null;
  const riprende = percorso.completate > 0 || prossima?.stato === "in_corso";
  const mancano = percorso.moduli.flatMap((m) => m.lezioni).reduce((somma, l) => somma + (l.stato === "completata" ? 0 : l.durata_minuti), 0);
  const base = `/corsi/${corsoId}`;
  const indirizzo = (v: Vista) => (v === "percorso" ? base : `${base}?vista=${v}`);

  return (
    <div className={`tema-${iscrizione.tema}`}>
      <header {...copertina(iscrizione.copertina_id, "testata-corso")}>
        <h1>{iscrizione.corso}</h1>
        {corso!.descrizione && <p className="sottotitolo">{corso!.descrizione}</p>}
        {percorso.totale > 0 && (
          <>
            <Segmenti fatte={percorso.completate} totale={percorso.totale} nome="Avanzamento nel corso" />
            <p style={{ margin: 0 }}>
              {percorso.completate} di {percorso.totale} attività completate
              {mancano > 0 && ` · mancano circa ${minuti(mancano)}`}
            </p>
          </>
        )}
        {(attestato || (prossima && vista !== "percorso")) && (
          <div className="azioni" style={{ marginTop: ".5rem" }}>
            {attestato ? (
              <Link className="pulsante" href={`/attestati/${attestato.id}`}>
                Vedi l&apos;attestato
              </Link>
            ) : (
              <Link className="pulsante" href={`/lezioni/${prossima!.id}`}>
                {riprende ? "Continua" : "Inizia"}: {prossima!.titolo}
              </Link>
            )}
          </div>
        )}
      </header>
      {!aperta && <p className="messaggio info">Il corso non è ancora iniziato: le lezioni si aprono quando parte l&apos;edizione.</p>}
      {iscrizione.stato === "conclusa" && <p className="messaggio info">Il corso è finito: puoi rileggere le lezioni, ma non fare altri esercizi.</p>}

      {corso!.presa_visione && !schedaLetta && (
        <p className="messaggio info" style={{ marginBottom: "1rem" }}>
          Prima di cominciare <Link href={`${base}/scheda`}>leggi la scheda del corso</Link> e conferma la presa visione.
          {percorso.schedaDaConfermare && " Le lezioni online si aprono subito dopo."}
        </p>
      )}

      <Linguette
        nome="Sezioni del corso"
        voci={[
          ["Percorso", indirizzo("percorso")],
          ["Calendario", indirizzo("calendario")],
          ["Attestato", indirizzo("attestato")],
          ["Forum", indirizzo("forum")],
        ]}
        scelta={indirizzo(vista)}
      />

      {vista === "percorso" && (
        <div className="colonne">
          <div>
            {avvisi.map((a) => (
              <section key={a.id} className="scheda" style={{ marginBottom: "1rem" }}>
                <h2 className="minore">{a.titolo}</h2>
                <p style={{ whiteSpace: "pre-wrap" }}>{a.testo}</p>
                <p className="nota">
                  {a.autore}, {data(a.pubblicato_il)}
                </p>
              </section>
            ))}

            {percorso.moduli.length === 0 && <Vuoto titolo="Solo lezioni in aula o in diretta">Le date sono nel calendario del corso.</Vuoto>}
            {percorso.moduli.map((m) => (
              // Resta aperto il modulo in cui si è arrivati; a corso finito (o non iniziato) si vedono tutti.
              <details key={m.id} className="percorso-modulo" open={!prossima || m.lezioni.some((l) => l.id === prossima.id)}>
                <summary>
                  <span>{m.titolo}</span>
                  <small>
                    {m.lezioni.filter((l) => l.stato === "completata").length} di {m.lezioni.length}
                  </small>
                  <Icona nome="giu" />
                </summary>
                <ol className="tappe">
                  {m.lezioni.map((l) => {
                    const attuale = l.id === prossima?.id;
                    const chiusa = l.stato === "bloccata" || !aperta;
                    const dettagli = (
                      <small>
                        {attuale && "Sei qui · "}
                        {TIPI_LEZIONE[l.tipo]} · {l.durata_minuti} min{!l.obbligatoria && " · facoltativa"}
                        {l.voto !== null && ` · voto ${Math.round(l.voto)}/100`}
                        {l.stato === "bloccata" && (percorso.schedaDaConfermare ? " · prima conferma la scheda del corso" : " · prima completa le lezioni precedenti")}
                      </small>
                    );
                    return (
                      <li key={l.id} className={attuale ? "attuale" : l.stato === "completata" ? "completata" : undefined}>
                        <span className="nodo" aria-hidden="true">
                          {!attuale && <Icona nome={l.stato === "completata" ? "spunta" : l.stato === "bloccata" ? "lucchetto" : ICONE_LEZIONE[l.tipo]!} />}
                        </span>
                        {attuale ? (
                          <div className="qui">
                            <span className="principale">
                              <strong>{l.titolo}</strong>
                              {dettagli}
                            </span>
                            <Link className="pulsante" href={`/lezioni/${l.id}`}>
                              {riprende ? "Continua" : "Inizia"} <Icona nome="freccia" />
                            </Link>
                          </div>
                        ) : (
                          <>
                            <span className={`principale ${chiusa ? "spenta" : ""}`}>
                              {chiusa ? <strong>{l.titolo}</strong> : <Link href={`/lezioni/${l.id}`}>{l.titolo}</Link>}
                              {dettagli}
                            </span>
                            {l.stato !== "da_iniziare" && l.stato !== "bloccata" && <Stato stato={l.stato} testo={STATI_LEZIONE[l.stato]!} />}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </details>
            ))}
          </div>

          <aside className="pila">
            <div className="riquadri">
              <Link href={indirizzo("attestato")}>
                Verso l&apos;attestato
                <strong>
                  {requisiti.filter((r) => r.soddisfatto).length} su {requisiti.length}
                </strong>
                requisiti raggiunti
              </Link>
              <Link href={indirizzo("attestato")}>
                La mia frequenza
                <strong>{minuti(totali.totale)}</strong>
                in aula e online
              </Link>
            </div>

            <section className="scheda">
              <h2>{corso!.obiettivi ? "Cosa imparerai" : "Il corso"}</h2>
              {corso!.obiettivi && <div dangerouslySetInnerHTML={{ __html: testoInHtml(corso!.obiettivi) }} />}
              <p style={{ marginBottom: 0 }}>
                <Link href={`${base}/scheda`}>Scheda del corso</Link>
              </p>
            </section>

            <section className="scheda">
              <h2>Tutor AI</h2>
              <Tutor corsoId={corsoId} />
            </section>
          </aside>
        </div>
      )}

      {vista === "calendario" &&
        (sessioni.length > 0 ? <Calendario sessioni={sessioni} /> : <Vuoto titolo="Nessuna lezione in calendario">Le date in aula o in diretta compaiono qui appena vengono fissate.</Vuoto>)}

      {vista === "attestato" && (
        <div className="colonne">
          <section className="scheda">
            <h2>Verso l&apos;attestato</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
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
            {!gradimento?.soddisfatto && aperta && (
              <p>
                <Link href={`${base}/gradimento`}>Compila il questionario di gradimento</Link>
              </p>
            )}
          </section>

          <section className="scheda">
            <h2>La mia frequenza: {minuti(totali.totale)}</h2>
            <p className="nota">
              In aula o in diretta {minuti(totali.sincrona)}, online {minuti(totali.asincrona)}.
            </p>
            {report.length > 0 && (
              <ul style={{ paddingLeft: "1.1rem" }}>
                {report.map((r, i) => (
                  <li key={i} className="nota">
                    {data(r.giorno)}, {r.fasciaOraria}: {r.attivita} ({minuti(r.durataMinuti)}){giaContati(r)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {vista === "forum" && (
        <div className="pila">
          {forum.length > 0 && <ElencoDiscussioni discussioni={forum} />}
          {iscrizione.stato === "attiva" && <NuovaDiscussione tipo="forum" edizioni={[{ id: edizioneId, corso: iscrizione.corso }]} />}
          {forum.length === 0 && iscrizione.stato !== "attiva" && <p className="nota">Nessuna discussione.</p>}
        </div>
      )}
    </div>
  );
}
