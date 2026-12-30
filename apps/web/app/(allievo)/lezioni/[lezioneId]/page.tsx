import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Contenuto from "@/components/Contenuto";
import Icona, { ICONE_LEZIONE } from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Stato } from "@/components/Pagina";
import ScormPlayer from "@/components/ScormPlayer";
import SegnaleStudio from "@/components/SegnaleStudio";
import {
  accessoVerificaFinale, calendarioAsincrono, cmiPerAvvio, getDb, impostazioniVerifica, leggiQuiz, regoleRegione, scadenzaFruizione, secondiSenzaConferma, secondiStudio, tentativiQuiz, verificaAperta,
  type ScoScorm, type VersioneScorm,
} from "@/lib/dominio";
import { data, dataOra, STATI_LEZIONE, STATI_TENTATIVO, TIPI_LEZIONE } from "@/lib/formato";
import { leggiOrigineScorm } from "@/lib/origine-scorm";
import { permessoScorm } from "@/lib/permessi-firmati";
import { leggiSessione, richiediRuolo } from "@/lib/sessione";
import { trovaLezione, type LezioneAllievo } from "@/lib/studio";
import { completa, inizia } from "../../azioni";
import ConsegnaCompito from "./ConsegnaCompito";

export async function generateMetadata({ params }: { params: Promise<{ lezioneId: string }> }): Promise<Metadata> {
  const sessione = await leggiSessione();
  const trovata = sessione && (await trovaLezione(sessione, (await params).lezioneId));
  return { title: trovata ? `${trovata.lezione.titolo} · ${trovata.iscrizione.corso}` : "Lezione" };
}

export default async function PaginaLezione({ params }: { params: Promise<{ lezioneId: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const trovata = await trovaLezione(sessione, (await params).lezioneId);
  if (!trovata) notFound();
  const { lezione, voce, iscrizione, percorso, attiva } = trovata;
  const tutte = percorso.moduli.flatMap((m) => m.lezioni);
  const posizione = tutte.findIndex((l) => l.id === lezione.id);
  const precedente = tutte[posizione - 1];
  const prossima = tutte[posizione + 1];
  const bloccata = voce.stato === "bloccata";
  const regole = regoleRegione(iscrizione.regione);
  const calendario = attiva && voce.stato !== "completata" && regole.giorniFruizioneAsincrona !== null ? await calendarioAsincrono(iscrizione.edizione_id, await getDb()) : [];
  const confermaOgni = impostazioniVerifica(regole)?.ogniSecondi ?? null;
  const trascorsi = confermaOgni !== null && lezione.tipo !== "scorm" ? await secondiSenzaConferma(trovata.chiave, await getDb()) : 0;
  const inCalendario = calendario.find((c) => c.lezioneId === lezione.id);

  return (
    <div className={`lettura tema-${iscrizione.tema}`}>
      <article className="foglio">
        <p className="nota" style={{ display: "flex", gap: ".6rem", alignItems: "center", margin: "0 0 .4rem" }}>
          <Icona nome={ICONE_LEZIONE[lezione.tipo]!} /> {TIPI_LEZIONE[lezione.tipo]} · {lezione.durata_minuti} min
          {voce.stato !== "da_iniziare" && <Stato stato={voce.stato} testo={STATI_LEZIONE[voce.stato]!} />}
        </p>
        <h1 style={{ marginBottom: "1.25rem" }}>{lezione.titolo}</h1>
        {inCalendario && (
          <p className="messaggio info" style={{ marginBottom: "1.25rem" }}>
            Da seguire entro le 24:00 del {data(scadenzaFruizione(inCalendario.calendarizzatoIl, regole)!)}.
          </p>
        )}
        {bloccata ? (
          <p className="messaggio avviso">
            {percorso.schedaDaConfermare ? (
              <>
                Per aprire le lezioni <Link href={`/corsi/${iscrizione.corso_id}/scheda`}>leggi la scheda del corso</Link> e conferma la presa visione.
              </>
            ) : (
              "Per aprire questa lezione completa prima le precedenti."
            )}
          </p>
        ) : (
          <>
            {attiva && (lezione.tipo === "contenuto" || lezione.tipo === "compito") && (
              <SegnaleStudio key={lezione.id} lezioneId={lezione.id} confermaOgni={confermaOgni} trascorsi={trascorsi} />
            )}
            <Attivita trovata={trovata} allievo={{ id: sessione.id, nome: sessione.nome }} />
          </>
        )}
        <div className="piede-lezione">
          {precedente ? (
            <Link href={`/lezioni/${precedente.id}`}>← {precedente.titolo}</Link>
          ) : (
            <Link href={`/corsi/${iscrizione.corso_id}`}>← Torna al corso</Link>
          )}
          {attiva && lezione.tipo === "contenuto" && voce.stato !== "completata" ? (
            <Modulo azione={completa} invio={prossima ? "Ho finito, continua" : "Ho finito"} valori={{ lezioneId: lezione.id }} compatto />
          ) : prossima ? (
            <Link className={voce.stato === "completata" ? "pulsante" : ""} href={`/lezioni/${prossima.id}`}>
              {prossima.titolo} →
            </Link>
          ) : (
            <Link className="pulsante" href={`/corsi/${iscrizione.corso_id}`}>
              Torna al corso
            </Link>
          )}
        </div>
      </article>

      <nav className="indice" aria-label="Lezioni del corso">
        <Link href={`/corsi/${iscrizione.corso_id}`}>← {iscrizione.corso}</Link>
        {percorso.moduli.map((m) => (
          <div key={m.id}>
            <h2>{m.titolo}</h2>
            <ol>
              {m.lezioni.map((l) => (
                <li key={l.id} className={l.stato === "completata" ? "fatta" : ""}>
                  {l.stato === "bloccata" ? (
                    <span>
                      <Icona nome="lucchetto" />
                      {l.titolo}
                      <span className="solo-lettori">, bloccata</span>
                    </span>
                  ) : (
                    <Link href={`/lezioni/${l.id}`} aria-current={l.id === lezione.id ? "page" : undefined}>
                      <Icona nome={l.stato === "completata" ? "cerchioSpunta" : "cerchio"} />
                      <span>
                        {l.titolo}
                        {l.stato === "completata" && <span className="solo-lettori">, completata</span>}
                      </span>
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </nav>
    </div>
  );
}

async function Attivita({ trovata, allievo }: { trovata: LezioneAllievo; allievo: { id: string; nome: string } }) {
  const { lezione, voce, chiave, attiva } = trovata;
  const db = await getDb();

  if (lezione.tipo === "contenuto") {
    const mancano = lezione.minuti_minimi > 0 && voce.stato !== "completata" ? Math.ceil((lezione.minuti_minimi * 60 - (await secondiStudio(chiave, db))) / 60) : 0;
    return (
      <>
        {attiva && mancano > 0 && (
          <p className="messaggio info" style={{ marginBottom: "1.25rem" }}>
            Questa lezione chiede almeno {lezione.minuti_minimi} minuti di studio. Ne mancano circa {mancano}.
          </p>
        )}
        <Contenuto blocchi={lezione.blocchi} />
      </>
    );
  }

  if (lezione.tipo === "quiz") {
    const [quiz, tentativi] = await Promise.all([leggiQuiz(lezione.quiz_id!, db), tentativiQuiz(lezione.quiz_id!, chiave.allievoId, chiave.edizioneId, db)]);
    if (!quiz) return null;
    const domande = Math.min(quiz.domande_estratte ?? quiz.domande.length, quiz.domande.length);
    const aperto = tentativi.some((t) => t.stato === "in_corso");
    const finiti = quiz.tentativi_massimi !== null && tentativi.length >= quiz.tentativi_massimi && !aperto;
    const superata = quiz.tipo === "verifica_finale" && tentativi.some((t) => t.stato === "superato");
    const inCorrezione = tentativi.some((t) => t.stato === "da_correggere");
    const accesso = attiva && !aperto && quiz.tipo === "verifica_finale" ? await accessoVerificaFinale(chiave.edizioneId, chiave.allievoId, db) : null;
    return (
      <>
        {quiz.istruzioni && <p style={{ whiteSpace: "pre-wrap" }}>{quiz.istruzioni}</p>}
        <ul>
          <li>
            {domande} {domande === 1 ? "domanda" : "domande"}, si supera con {quiz.soglia} su 100
          </li>
          <li>{quiz.tempo_minuti ? `${quiz.tempo_minuti} minuti di tempo: alla fine si consegna da solo` : "Nessun limite di tempo"}</li>
          <li>{quiz.tentativi_massimi ? `${quiz.tentativi_massimi === 1 ? "Un solo tentativo" : `Al massimo ${quiz.tentativi_massimi} tentativi`}` : "Puoi riprovare quando vuoi"}</li>
        </ul>
        {tentativi.length > 0 && (
          <ul className="elenco" style={{ margin: "1.25rem 0" }}>
            {tentativi.map((t) => (
              <li key={t.id}>
                <span className="principale">
                  <Link href={`/tentativi/${t.id}`}>Tentativo {t.numero}</Link>
                  <small>
                    {dataOra(t.inviato_il ?? t.iniziato_il)}
                    {t.punteggio !== null && ` · ${t.punteggio} su 100`}
                  </small>
                </span>
                <Stato stato={t.stato} testo={STATI_TENTATIVO[t.stato]!} />
              </li>
            ))}
          </ul>
        )}
        {superata ? (
          <p className="messaggio ok">Hai superato la verifica.</p>
        ) : inCorrezione ? (
          <p className="messaggio info">Il docente sta correggendo le risposte aperte. Ti avvisiamo appena ha finito.</p>
        ) : finiti ? (
          <p className="messaggio avviso">Hai usato tutti i tentativi. Se serve, scrivi al docente dall&apos;assistenza.</p>
        ) : accesso && !accesso.ammesso ? (
          <p className="messaggio avviso">
            La verifica si apre con almeno il {accesso.soglia}% di frequenza: finora risulta il {accesso.frequenza}%. Se manca una presenza, scrivi al docente dall&apos;assistenza.
          </p>
        ) : (
          attiva && <Modulo azione={inizia} invio={aperto ? "Riprendi" : tentativi.length > 0 ? "Riprova" : "Comincia"} valori={{ lezioneId: lezione.id }} />
        )}
      </>
    );
  }

  if (lezione.tipo === "compito") {
    const consegne = await db.query<{ id: string; testo: string; file_id: string | null; file: string | null; esito: string; voto: number | null; commento: string; inviata_il: Date }>(
      `SELECT c.id, c.testo, c.file_id, f.nome AS file, c.esito, c.voto, c.commento, c.inviata_il FROM consegne c LEFT JOIN file_caricati f ON f.id = c.file_id
        WHERE c.lezione_id = $1 AND c.allievo_id = $2 AND c.edizione_id = $3 ORDER BY c.inviata_il DESC`,
      [chiave.lezioneId, chiave.allievoId, chiave.edizioneId],
    );
    return (
      <>
        <Contenuto blocchi={lezione.blocchi} />
        {consegne.map((c) => (
          <section key={c.id} className="scheda" style={{ marginTop: "1.25rem" }}>
            <h2>
              Consegna del {dataOra(c.inviata_il)} <Stato stato={c.esito} testo={ESITI[c.esito]!} />
            </h2>
            {c.testo && <p style={{ whiteSpace: "pre-wrap" }}>{c.testo}</p>}
            {c.file_id && (
              <p>
                <a className="b-file" href={`/file/${c.file_id}`} target="_blank" rel="noreferrer">
                  {c.file}
                </a>
              </p>
            )}
            {c.voto !== null && (
              <p>
                <strong>Voto: {c.voto} su 100</strong>
              </p>
            )}
            {c.commento && (
              <p className="messaggio info" style={{ whiteSpace: "pre-wrap" }}>
                {c.commento}
              </p>
            )}
          </section>
        ))}
        {attiva && (consegne.length === 0 || consegne[0]!.esito === "da_rifare") && (
          <section style={{ marginTop: "1.5rem" }}>
            <h2>{consegne.length === 0 ? "Consegna" : "Consegna di nuovo"}</h2>
            <ConsegnaCompito lezioneId={lezione.id} />
          </section>
        )}
      </>
    );
  }

  return attiva ? <LezioneScorm trovata={trovata} allievo={allievo} /> : <p className="messaggio info">Il corso è finito: questo contenuto non si può più aprire.</p>;
}

const ESITI: Record<string, string> = { da_valutare: "Da valutare", approvata: "Approvato", da_rifare: "Da rifare" };

async function LezioneScorm({ trovata, allievo }: { trovata: LezioneAllievo; allievo: { id: string; nome: string } }) {
  const { lezione, chiave, iscrizione } = trovata;
  const db = await getDb();
  const [pacchetto] = await db.query<{ id: string; titolo: string; versione: VersioneScorm; sco: ScoScorm[] }>(
    "SELECT id, titolo, versione, sco FROM pacchetti_scorm WHERE id = $1 AND corso_id = $2",
    [lezione.pacchetto_id, lezione.corso_id],
  );
  const sco = pacchetto?.sco[0];
  if (!pacchetto || !sco) return <p className="messaggio avviso">Questo contenuto non è ancora pronto.</p>;

  // Un tentativo per pacchetto, allievo ed edizione: si crea al primo accesso.
  const [tentativo] = await db.query<{ id: string; cmi: Record<string, unknown>; versione: number }>(
    `INSERT INTO tentativi_scorm (pacchetto_id, allievo_id, edizione_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (pacchetto_id, allievo_id, edizione_id) DO UPDATE SET aggiornato_il = tentativi_scorm.aggiornato_il
     RETURNING id, cmi, (SELECT versione_sessione FROM utenti WHERE id = $2) AS versione`,
    [pacchetto.id, chiave.allievoId, chiave.edizioneId],
  );
  // Una richiesta di conferma rimasta aperta ricompare subito: il tempo riparte
  // solo dal clic, anche dopo aver ricaricato la pagina.
  const impostazioni = impostazioniVerifica(regoleRegione(iscrizione.regione));
  const aperta = impostazioni && (await verificaAperta(tentativo!.id, db));
  const trascorsi = impostazioni ? await secondiSenzaConferma({ tentativoId: tentativo!.id }, db) : 0;
  const separata = leggiOrigineScorm().config;
  return (
    <>
      <p className="nota">I progressi si salvano da soli.</p>
      <ScormPlayer
        key={tentativo!.id}
        tentativoId={tentativo!.id}
        contenuto={
          separata
            ? { esterno: `${separata.scorm}/scorm-esterno/${permessoScorm(tentativo!.id, tentativo!.versione)}/lettore` }
            : {
                tentativoId: tentativo!.id,
                versione: pacchetto.versione,
                urlAvvio: `/contenuti-scorm/${pacchetto.id}/${sco.href}`,
                cmi: cmiPerAvvio(pacchetto.versione, tentativo!.cmi, allievo),
              }
        }
        verifica={impostazioni && { impostazioni, aperta: aperta && { secondiRimanenti: aperta.secondiRimanenti, mancataRegistrata: aperta.mancataRegistrata }, trascorsi }}
      />
    </>
  );
}
