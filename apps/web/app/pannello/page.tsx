import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { mandaPromemoria } from "@/app/(docente)/edizioni/azioni";
import AvvisoEmail from "@/components/AvvisoEmail";
import Calendario from "@/components/Calendario";
import Icona from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Segmenti, Vuoto } from "@/components/Pagina";
import { allieviInattivi, DA_FARE_ORDINI, getDb, percorsoAllievo } from "@/lib/dominio";
import { data, dataIso, dataOra, giornoBreve, giornoEsteso, minuti, ora, STATI_EDIZIONE, TIPI_LEZIONE } from "@/lib/formato";
import { avvisiVisibili, ingressoAperto, sessioniInCalendario, type AvvisoPubblicato, type SessioneLive } from "@/lib/letture";
import { EDIZIONI_VISIBILI, edizioniVisibili, parametriVisibilita, type Edizione } from "@/lib/permessi";
import { leggiSessione, richiediRuolo, type Sessione } from "@/lib/sessione";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await leggiSessione())?.ruolo === "ispettore" ? "Pannello" : "Oggi" };
}

const GIORNI = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
const QUANTE_COSE = ["", "una cosa", "due cose", "tre cose"];
const durataMinuti = (s: SessioneLive) => Math.round((s.fine_prevista.getTime() - s.inizio_previsto.getTime()) / 60_000);
const inProgramma = (s: SessioneLive, adesso: Date) => !s.chiusa_il && s.fine_prevista > adesso;

/** I sette giorni, da lunedì, della settimana che contiene `oggi` ("AAAA-MM-GG"). */
function settimanaDi(oggi: string): string[] {
  const giorno = new Date(`${oggi}T00:00:00Z`);
  const daLunedi = (giorno.getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => new Date(giorno.getTime() + (i - daLunedi) * 86_400_000).toISOString().slice(0, 10));
}

function Settimana({ oggi, sessioni }: { oggi: string; sessioni: SessioneLive[] }) {
  const conLezioni = new Set(sessioni.map((s) => dataIso(s.inizio_previsto)));
  return (
    <ol className="settimana" aria-label="Questa settimana">
      {settimanaDi(oggi).map((giorno, i) => (
        <li key={giorno} className={conLezioni.has(giorno) ? "con-lezioni" : undefined} aria-current={giorno === oggi ? "date" : undefined}>
          <span>{GIORNI[i]}</span>
          <strong>{Number(giorno.slice(8))}</strong>
          {conLezioni.has(giorno) && <span className="solo-lettori">, lezione in programma</span>}
        </li>
      ))}
    </ol>
  );
}

/** Dove e come si segue la lezione: piattaforma e accesso sono indicati sempre (PIE-06). */
function Accesso({ s }: { s: SessioneLive }) {
  if (s.modalita === "presenza") return <>In presenza{s.luogo ? `: ${s.luogo}` : ""}</>;
  return (
    <>
      Videoconferenza su {s.piattaforma || "piattaforma da indicare"}
      {s.link_accesso && !s.chiusa_il && (
        <>
          {" · "}
          <a href={s.link_accesso} target="_blank" rel="noopener noreferrer">
            link di accesso
          </a>
        </>
      )}
    </>
  );
}

const EntraInAula = ({ s }: { s: SessioneLive }) => (
  <Link className="pulsante" href={`/live/${s.id}`} prefetch={false} target="_blank">
    Entra in aula
  </Link>
);

function Bacheca({ avvisi }: { avvisi: AvvisoPubblicato[] }) {
  if (avvisi.length === 0) return null;
  return (
    <section className="scheda">
      <h2>Avvisi</h2>
      {avvisi.map((a) => (
        <article key={a.id} style={{ marginTop: ".9rem" }}>
          <h3>{a.titolo}</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{a.testo}</p>
          <p className="nota">
            {a.autore} · {a.corso ?? "per tutti"} · {data(a.pubblicato_il)}
          </p>
        </article>
      ))}
    </section>
  );
}

function Momento({ quando, adesso, children }: { quando: ReactNode; adesso?: boolean; children: ReactNode }) {
  return (
    <li className={adesso ? "adesso" : undefined}>
      <span className="quando">{quando}</span>
      <span className="filo" aria-hidden="true">
        <span />
      </span>
      {children}
    </li>
  );
}

async function PannelloAllievo({ sessione }: { sessione: Sessione }) {
  const db = await getDb();
  const [edizioni, sessioni, avvisi] = await Promise.all([edizioniVisibili(sessione), sessioniInCalendario(sessione), avvisiVisibili(sessione, { limite: 3 })]);
  const adesso = new Date();
  const oggi = dataIso(adesso);
  const prossime = sessioni.filter((s) => inProgramma(s, adesso)).slice(0, 3);
  const attive = edizioni.filter((e) => e.stato === "attiva");
  const corsi = await Promise.all(attive.map(async (e) => ({ ...e, percorso: await percorsoAllievo(e.corso_id, e.id, sessione.id, db) })));
  // Prima il corso già cominciato e non finito.
  const ripresa = corsi.filter((c) => c.percorso.prossima).sort((a, b) => b.percorso.completate - a.percorso.completate)[0];
  const prossima = ripresa?.percorso.prossima;
  const daConfermare = corsi.filter((c) => c.percorso.schedaDaConfermare);
  const cose = daConfermare.length + (ripresa ? 1 : 0) + prossime.filter((s) => dataIso(s.inizio_previsto) === oggi).length;
  const nome = sessione.nome.split(" ")[0];

  return (
    <>
      <header className="oggi">
        <div>
          <p className="oggi-data">{giornoEsteso(adesso)}</p>
          <h1>{cose > 0 ? `Ciao ${nome}, oggi hai ${QUANTE_COSE[cose] ?? `${cose} cose`}` : `Ciao ${nome}`}</h1>
          {cose === 0 && <p className="sottotitolo">Per oggi non c&apos;è niente in programma.</p>}
        </div>
        <Settimana oggi={oggi} sessioni={sessioni} />
      </header>
      <AvvisoEmail utenteId={sessione.id} />
      <div className="colonne">
        <section>
          <h2 style={{ marginTop: 0 }}>La tua giornata</h2>
          {corsi.length === 0 && prossime.length === 0 ? (
            <Vuoto
              titolo="Nessun corso in svolgimento"
              azione={
                <Link className="pulsante" href="/catalogo">
                  Sfoglia il catalogo
                </Link>
              }
            >
              I corsi a cui ti iscrivi compaiono qui.
            </Vuoto>
          ) : !ripresa && daConfermare.length === 0 && prossime.length === 0 ? (
            <Vuoto titolo="Sei in pari">Hai completato le attività disponibili e non ci sono lezioni in calendario.</Vuoto>
          ) : (
            <ol className="giornata">
              {daConfermare.map((c) => (
                <Momento key={c.id} quando="Prima" adesso={!ripresa}>
                  <div className={`evento tema-${c.tema}`}>
                    <div>
                      <p className="sopra">Presa visione</p>
                      <h3>Scheda del corso</h3>
                      <p>{c.corso} · le lezioni si aprono dopo la conferma</p>
                    </div>
                    <Link className="pulsante" href={`/corsi/${c.corso_id}/scheda`}>
                      Leggi e conferma <Icona nome="freccia" />
                    </Link>
                  </div>
                </Momento>
              ))}
              {ripresa && prossima && (
                <Momento quando="Adesso" adesso>
                  <div className={`evento tema-${ripresa.tema}`}>
                    <div>
                      <p className="sopra">
                        {TIPI_LEZIONE[prossima.tipo]} · circa {prossima.durata_minuti} minuti
                      </p>
                      <h3>{prossima.titolo}</h3>
                      <p>
                        {ripresa.corso} · corso al {ripresa.percorso.percentuale}%
                      </p>
                    </div>
                    <Link className="pulsante" href={`/lezioni/${prossima.id}`}>
                      {ripresa.percorso.completate > 0 || prossima.stato === "in_corso" ? "Continua" : "Inizia"} <Icona nome="freccia" />
                    </Link>
                  </div>
                </Momento>
              )}
              {prossime.map((s) => (
                <Momento
                  key={s.id}
                  quando={
                    dataIso(s.inizio_previsto) === oggi ? (
                      ora(s.inizio_previsto)
                    ) : (
                      <>
                        {giornoBreve(s.inizio_previsto)}
                        <br />
                        {ora(s.inizio_previsto)}
                      </>
                    )
                  }
                >
                  <div className="evento">
                    <div>
                      <p className="sopra">
                        {s.modalita === "presenza" ? "In aula" : "Diretta"} · {minuti(durataMinuti(s))}
                      </p>
                      <h3>{s.titolo}</h3>
                      <p>{s.corso}</p>
                      <p>
                        <Accesso s={s} />
                      </p>
                    </div>
                    {ingressoAperto(s) ? <EntraInAula s={s} /> : s.modalita === "videoconferenza" && <span className="etichetta neutra">Si entra da 15 minuti prima</span>}
                  </div>
                </Momento>
              ))}
            </ol>
          )}
        </section>
        <div className="pila">
          {corsi.length > 0 && (
            <section>
              <h2 style={{ marginTop: 0 }}>A che punto sei</h2>
              <ul className="elenco">
                {corsi.map((c) => (
                  <li key={c.id} className={`tema-${c.tema}`}>
                    <span className="principale">
                      <Link href={`/corsi/${c.corso_id}`}>{c.corso}</Link>
                      <small>fino al {data(c.data_fine)}</small>
                      <Segmenti fatte={c.percorso.completate} totale={c.percorso.totale} nome={`Avanzamento: ${c.corso}`} />
                    </span>
                    <strong className="frazione">
                      {c.percorso.completate}/{c.percorso.totale}
                    </strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Bacheca avvisi={avvisi} />
        </div>
      </div>
    </>
  );
}

function ElencoEdizioni({ edizioni }: { edizioni: Edizione[] }) {
  return (
    <ul className="elenco">
      {edizioni.map((e) => (
        <li key={e.id} className={`tema-${e.tema}`}>
          <span className="tipo">
            <Icona nome="persone" />
          </span>
          <span className="principale">
            <Link href={`/edizioni/${e.id}`}>{e.corso}</Link>
            <small>
              {e.id} · {e.iscritti} {e.iscritti === 1 ? "iscritto" : "iscritti"} · {data(e.data_inizio)} – {data(e.data_fine)}
            </small>
          </span>
          <span className="etichetta neutra">{STATI_EDIZIONE[e.stato]}</span>
        </li>
      ))}
    </ul>
  );
}

function Numero({ valore, testo, indirizzo }: { valore: ReactNode; testo: string; indirizzo: string }) {
  return (
    <Link href={indirizzo}>
      <strong>{valore}</strong>
      {testo}
    </Link>
  );
}

type DaFare = { quanti: number; uno: string; molti: string; dettaglio?: string; indirizzo: string };

function DaSbrigare({ voci }: { voci: DaFare[] }) {
  const aperte = voci.filter((v) => v.quanti > 0);
  if (aperte.length === 0) return <Vuoto titolo="Niente in sospeso">Prove, richieste e allievi sono a posto.</Vuoto>;
  return (
    <ul className="elenco">
      {aperte.map((v) => (
        <li key={v.indirizzo}>
          <span className="conto">{v.quanti}</span>
          <span className="principale">
            <Link href={v.indirizzo}>{v.quanti === 1 ? v.uno : v.molti}</Link>
            {v.dettaglio && <small>{v.dettaglio}</small>}
          </span>
          <Icona nome="freccia" />
        </li>
      ))}
    </ul>
  );
}

const conta = (quanti: number, uno: string, molti: string) => `${quanti} ${quanti === 1 ? uno : molti}`;

async function PannelloStaff({ sessione }: { sessione: Sessione }) {
  const db = await getDb();
  const ispettore = sessione.ruolo === "ispettore";
  const admin = sessione.ruolo === "amministratore";
  const [edizioni, prossime, avvisi, inattiviTutti, [conti], [utente]] = await Promise.all([
    edizioniVisibili(sessione),
    sessioniInCalendario(sessione, { soloProssime: true, limite: 4 }),
    avvisiVisibili(sessione, { limite: 3 }),
    allieviInattivi({ giorni: 7 }, db),
    db.query<{ consegne: number; quiz: number; assistenza: number; attestati: number; allievi: number; bonifici: number; recessi: number; fatture: number }>(
      `WITH v AS (SELECT e.id FROM edizioni e JOIN corsi c ON c.id = e.corso_id WHERE ${EDIZIONI_VISIBILI})
       SELECT (SELECT count(*)::int FROM consegne WHERE esito = 'da_valutare' AND edizione_id IN (SELECT id FROM v)) AS consegne,
              (SELECT count(*)::int FROM tentativi_quiz WHERE stato = 'da_correggere' AND edizione_id IN (SELECT id FROM v)) AS quiz,
              (SELECT count(*)::int FROM discussioni d WHERE tipo = 'assistenza' AND NOT chiusa AND edizione_id IN (SELECT id FROM v)
                  AND (SELECT m.autore_id ~ '^ALL' FROM messaggi m WHERE m.discussione_id = d.id ORDER BY m.id DESC LIMIT 1)) AS assistenza,
              (SELECT count(*)::int FROM attestati WHERE revocato_il IS NULL AND edizione_id IN (SELECT id FROM v)) AS attestati,
              (SELECT count(DISTINCT allievo_id)::int FROM iscrizioni WHERE edizione_id IN (SELECT id FROM v)) AS allievi,
              (SELECT count(*)::int FROM ordini WHERE metodo = 'bonifico' AND stato = 'in_attesa' AND scade_il > now()) AS bonifici,
              (SELECT count(*)::int FROM ordini o WHERE ${DA_FARE_ORDINI.recesso}) AS recessi,
              (SELECT count(*)::int FROM ordini o WHERE ${DA_FARE_ORDINI.fattura} AND o.pagato_il < now() - interval '7 days') AS fatture`,
      parametriVisibilita(sessione),
    ),
    db.query<{ valido_fino: string | null }>("SELECT valido_fino::text FROM utenti WHERE id = $1", [sessione.id]),
  ]);
  const adesso = new Date();
  const attive = edizioni.filter((e) => e.stato === "attiva");
  const inattivi = inattiviTutti.filter((i) => edizioni.some((e) => e.id === i.edizioneId));
  const prossima = prossime[0];
  const daFare: DaFare[] = [
    {
      quanti: conti!.consegne + conti!.quiz,
      uno: "Prova da valutare",
      molti: "Prove da valutare",
      dettaglio: [conti!.consegne > 0 && conta(conti!.consegne, "compito", "compiti"), conti!.quiz > 0 && conta(conti!.quiz, "esercizio", "esercizi")].filter(Boolean).join(" e "),
      indirizzo: "/valutazioni",
    },
    { quanti: conti!.assistenza, uno: "Richiesta senza risposta", molti: "Richieste senza risposta", indirizzo: "/assistenza" },
    { quanti: admin ? conti!.recessi : 0, uno: "Recesso da rimborsare", molti: "Recessi da rimborsare", dettaglio: "entro 14 giorni", indirizzo: "/ordini?stato=recesso" },
    { quanti: admin ? conti!.fatture : 0, uno: "Fattura in scadenza", molti: "Fatture in scadenza", dettaglio: "entro 12 giorni dal pagamento", indirizzo: "/ordini?stato=fattura" },
    { quanti: admin ? conti!.bonifici : 0, uno: "Bonifico da registrare", molti: "Bonifici da registrare", indirizzo: "/ordini?stato=in_attesa" },
    {
      quanti: inattivi.length,
      uno: "Allievo da sentire",
      molti: "Allievi da sentire",
      dettaglio: [...new Set(inattivi.map((i) => i.nome))].slice(0, 3).join(", "),
      indirizzo: "#allievi-da-sentire",
    },
  ];

  return (
    <>
      <header className="oggi">
        <div>
          <p className="oggi-data">{giornoEsteso(adesso)}</p>
          <h1>{ispettore ? "Area ispettiva" : `Ciao ${sessione.nome.split(" ")[0]}`}</h1>
          <p className="sottotitolo">
            {ispettore
              ? `Accesso in sola lettura${sessione.ambitoRegione ? ` alle attività in ${sessione.ambitoRegione}` : " a tutte le attività"}${utente?.valido_fino ? `, fino al ${data(utente.valido_fino)}` : ""}. Le consultazioni vengono registrate.`
              : "Cosa c'è da fare oggi."}
          </p>
          {!ispettore && (
            <div className="azioni non-stampare">
              <Link className="pulsante" href="/progettazione/nuovo">
                <Icona nome="piu" /> Nuovo corso
              </Link>
              {admin && (
                <Link className="pulsante secondario" href="/amministrazione/edizioni/nuova">
                  <Icona nome="piu" /> Nuova edizione
                </Link>
              )}
            </div>
          )}
        </div>
        {prossima && (
          <section className="prossima" aria-label="Prossima lezione">
            <div>
              <p className="sopra">
                {dataIso(prossima.inizio_previsto) === dataIso(adesso) ? "Oggi" : giornoEsteso(prossima.inizio_previsto)}, {ora(prossima.inizio_previsto)}–{ora(prossima.fine_prevista)}
              </p>
              <h2>{prossima.titolo}</h2>
              <p>{prossima.corso}</p>
              <p>
                <Accesso s={prossima} />
              </p>
            </div>
            <div className="azioni">
              {ingressoAperto(prossima) && <EntraInAula s={prossima} />}
              <Link className="pulsante secondario" href={ispettore ? `/edizioni/${prossima.edizione_id}/calendario` : `/edizioni/${prossima.edizione_id}/calendario/${prossima.id}`}>
                {ispettore ? "Vedi il calendario" : "Appello e gestione"}
              </Link>
            </div>
          </section>
        )}
      </header>
      <AvvisoEmail utenteId={sessione.id} />
      <div className="numeri tre">
        <Numero valore={attive.length} testo="edizioni in corso" indirizzo="/edizioni" />
        <Numero valore={conti!.allievi} testo="allievi iscritti" indirizzo={admin ? "/amministrazione/utenti?ruolo=allievo" : "/edizioni"} />
        <Numero valore={conti!.attestati} testo="attestati validi" indirizzo={ispettore || admin ? "/report" : "/edizioni"} />
      </div>
      <div className="colonne">
        <div className="pila">
          {!ispettore && (
            <section>
              <h2 style={{ marginTop: 0 }}>Da sbrigare</h2>
              <DaSbrigare voci={daFare} />
            </section>
          )}
          <section>
            <h2 style={{ marginTop: 0 }}>Edizioni in corso</h2>
            {attive.length > 0 ? <ElencoEdizioni edizioni={attive} /> : <Vuoto titolo="Nessuna edizione in corso" />}
          </section>
          {prossime.length > 0 && (
            <section>
              <h2 style={{ marginTop: 0 }}>Prossime lezioni</h2>
              <Calendario sessioni={prossime} />
            </section>
          )}
        </div>
        <div className="pila">
          {!ispettore && inattivi.length > 0 && (
            <section className="scheda" id="allievi-da-sentire">
              <h2>Allievi da sentire</h2>
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {inattivi.slice(0, 6).map((i) => (
                  <li key={`${i.allievoId}-${i.edizioneId}`} style={{ marginBottom: ".5rem" }}>
                    <Link href={`/edizioni/${i.edizioneId}/allievi/${i.allievoId}`}>{i.nome}</Link>
                    <span className="nota">
                      {" "}
                      {i.corso}: {i.motivi.join(", ")}
                      {i.ultimoAccesso && ` (ultimo accesso ${dataOra(i.ultimoAccesso)})`}
                    </span>
                    <Modulo azione={mandaPromemoria} compatto stile="secondario piccolo" valori={{ edizioneId: i.edizioneId, allievoId: i.allievoId }} invio="Manda un promemoria" />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Bacheca avvisi={avvisi} />
        </div>
      </div>
    </>
  );
}

export default async function Pannello() {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
  return sessione.ruolo === "allievo" ? <PannelloAllievo sessione={sessione} /> : <PannelloStaff sessione={sessione} />;
}
