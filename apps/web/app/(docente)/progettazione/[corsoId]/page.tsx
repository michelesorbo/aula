import type { Metadata } from "next";
import Link from "next/link";
import Icona, { ICONE_LEZIONE } from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Campo, Stato } from "@/components/Pagina";
import { haAlternativa, type Blocco } from "@/lib/didattica";
import { getDb, mancanzeProgetto, strutturaCorso } from "@/lib/dominio";
import { minuti, TIPI_LEZIONE } from "@/lib/formato";
import { edizioniVisibili, richiediCorsoModificabile } from "@/lib/permessi";
import { aggiungiLezione, aggiungiModulo, cambiaNomeModulo, cambiaStatoCorso, eliminaElemento, pubblicaLezione, spostaElemento } from "../azioni";
import Intestazione from "./Intestazione";

export async function generateMetadata({ params }: { params: Promise<{ corsoId: string }> }): Promise<Metadata> {
  const { corso } = await richiediCorsoModificabile((await params).corsoId);
  return { title: `Lezioni ed esercizi · ${corso.titolo}` };
}

const DA_AGGIUNGERE = [
  ["contenuto", "Lezione"],
  ["quiz", "Esercizio"],
  ["compito", "Compito"],
  ["scorm", "SCORM"],
] as const;

function Sposta({ tabella, id, nome, su, giu }: { tabella: "moduli" | "lezioni"; id: string; nome: string; su: boolean; giu: boolean }) {
  return (
    <>
      {(["su", "giu"] as const).map((verso) => (
        <fieldset key={verso} className="piano" disabled={verso === "su" ? !su : !giu}>
          <Modulo
            azione={spostaElemento}
            compatto
            stile="sottile solo-icona"
            valori={{ tabella, id, verso }}
            invio={
              <>
                <Icona nome={verso} />
                <span className="solo-lettori">
                  Sposta {verso === "su" ? "su" : "giù"}: {nome}
                </span>
              </>
            }
          />
        </fieldset>
      ))}
    </>
  );
}

export default async function Progetto({ params }: { params: Promise<{ corsoId: string }> }) {
  const { corso, sessione } = await richiediCorsoModificabile((await params).corsoId);
  const db = await getDb();
  const [moduli, quiz, multimediali, edizioni] = await Promise.all([
    strutturaCorso(corso.id, db),
    db.query<{ id: string; tipo: string; domande: number }>(
      "SELECT q.id, q.tipo, (SELECT count(*)::int FROM domande d WHERE d.quiz_id = q.id) AS domande FROM quiz q WHERE q.corso_id = $1",
      [corso.id],
    ),
    db
      .query<{ blocchi: Blocco[] }>(
        `SELECT l.blocchi FROM lezioni l JOIN moduli m ON m.id = l.modulo_id
          WHERE m.corso_id = $1 AND l.pubblicata AND (l.blocchi @> '[{"tipo": "video"}]' OR l.blocchi @> '[{"tipo": "audio"}]')`,
        [corso.id],
      )
      .then((lezioni) => lezioni.flatMap((l) => l.blocchi).filter((b) => (b.tipo === "video" || b.tipo === "audio") && b.url !== "")),
    edizioniVisibili(sessione).then((tutte) => tutte.filter((e) => e.corso_id === corso.id)),
  ]);
  const lezioni = moduli.flatMap((m) => m.lezioni);
  const pubblicate = lezioni.filter((l) => l.pubblicata);
  const minutiPrevisti = pubblicate.reduce((s, l) => s + l.durata_minuti, 0);
  const mancanze = mancanzeProgetto(corso);
  const controlli: Array<[boolean, string]> = [
    [corso.descrizione !== "", "Descrizione scritta"],
    [corso.obiettivi !== "", "Obiettivi scritti"],
    [pubblicate.length > 0, "Almeno una lezione visibile"],
    [quiz.some((q) => q.tipo === "verifica_finale" && pubblicate.some((l) => l.quiz_id === q.id)), "Verifica finale visibile"],
    [lezioni.length > 0 && pubblicate.length === lezioni.length, "Nessuna lezione rimasta in bozza"],
    ...(corso.sicurezza_lavoro
      ? ([
          [mancanze.length === 0, mancanze.length === 0 ? "Scheda progettuale completa" : `Scheda progettuale da completare: ${mancanze.join(", ")}`],
          [corso.riferimento_normativo !== "", "Riferimento normativo scritto"],
        ] as Array<[boolean, string]>)
      : []),
    ...(multimediali.length > 0 ? [[multimediali.every(haAlternativa), "Video e audio con sottotitoli o trascrizione"] as [boolean, string]] : []),
  ];

  return (
    <>
      <Intestazione corso={corso}>
        {corso.stato !== "pubblicato" && <Modulo azione={cambiaStatoCorso} compatto invio="Pubblica il corso" valori={{ corsoId: corso.id, stato: "pubblicato" }} />}
      </Intestazione>
      <div className="editor">
        <div>
          {moduli.map((m, indice) => (
            <section key={m.id} className={`modulo-corso tema-${corso.tema}`} style={indice === 0 ? { marginTop: 0 } : undefined}>
              <div className="titolo-pagina" style={{ marginBottom: ".6rem" }}>
                <div>
                  <details>
                    <summary style={{ cursor: "pointer" }}>
                      <strong style={{ fontSize: "1.15rem" }}>{m.titolo}</strong> <span className="nota">rinomina</span>
                    </summary>
                    <div style={{ marginTop: ".6rem" }}>
                      <Modulo azione={cambiaNomeModulo} invio="Salva nome" valori={{ id: m.id }} stile="secondario piccolo">
                        <Campo nome="Nome del modulo">
                          <input name="titolo" defaultValue={m.titolo} maxLength={200} required />
                        </Campo>
                      </Modulo>
                    </div>
                  </details>
                </div>
                <div className="azioni">
                  <Sposta tabella="moduli" id={m.id} nome={m.titolo} su={indice > 0} giu={indice < moduli.length - 1} />
                  <Modulo
                    azione={eliminaElemento}
                    compatto
                    stile="sottile solo-icona"
                    valori={{ tabella: "moduli", id: m.id }}
                    conferma={`Eliminare il modulo "${m.titolo}" e tutte le sue lezioni? Non si può annullare.`}
                    invio={
                      <>
                        <Icona nome="cestino" />
                        <span className="solo-lettori">Elimina il modulo {m.titolo}</span>
                      </>
                    }
                  />
                </div>
              </div>
              {m.lezioni.length > 0 && (
                <ul className="elenco">
                  {m.lezioni.map((l, i) => {
                    const q = quiz.find((x) => x.id === l.quiz_id);
                    return (
                      <li key={l.id}>
                        <span className="tipo">
                          <Icona nome={ICONE_LEZIONE[l.tipo]!} />
                        </span>
                        <span className="principale">
                          <Link href={`/progettazione/${corso.id}/lezioni/${l.id}`}>{l.titolo}</Link>
                          <small>
                            {q?.tipo === "verifica_finale" ? "Verifica finale" : TIPI_LEZIONE[l.tipo]}
                            {q && ` · ${q.domande} ${q.domande === 1 ? "domanda" : "domande"}`} · {l.durata_minuti} min{!l.obbligatoria && " · facoltativa"}
                          </small>
                        </span>
                        <Stato stato={l.pubblicata ? "pubblicato" : "bozza"} testo={l.pubblicata ? "Visibile" : "Bozza"} />
                        <span className="azioni">
                          <Modulo azione={pubblicaLezione} compatto stile="secondario piccolo" valori={{ id: l.id }} invio={l.pubblicata ? "Nascondi" : "Pubblica"} />
                          <Sposta tabella="lezioni" id={l.id} nome={l.titolo} su={i > 0 || indice > 0} giu={i < m.lezioni.length - 1 || indice < moduli.length - 1} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="azioni" style={{ marginTop: ".7rem" }}>
                <span className="nota">Aggiungi:</span>
                {DA_AGGIUNGERE.map(([tipo, nome]) => (
                  <Modulo
                    key={tipo}
                    azione={aggiungiLezione}
                    compatto
                    stile="secondario piccolo"
                    valori={{ moduloId: m.id, tipo }}
                    invio={
                      <>
                        <Icona nome={ICONE_LEZIONE[tipo]!} /> {nome}
                      </>
                    }
                  />
                ))}
              </div>
            </section>
          ))}
          <div className="scheda" style={{ marginTop: "2rem" }}>
            <Modulo azione={aggiungiModulo} invio="Aggiungi modulo" valori={{ corsoId: corso.id }} stile="secondario" svuota>
              <Campo nome="Nuovo modulo" aiuto="I moduli raggruppano le lezioni, come i capitoli di un libro.">
                <input name="titolo" maxLength={200} required />
              </Campo>
            </Modulo>
          </div>
        </div>
        <aside className="pila">
          <section className="scheda">
            <h2>Pronto per la classe?</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {controlli.map(([fatto, testo]) => (
                <li key={testo} style={{ display: "flex", gap: ".5rem", margin: ".4rem 0", color: fatto ? "var(--ok)" : "var(--tenue)" }}>
                  <Icona nome={fatto ? "cerchioSpunta" : "cerchio"} />
                  <span>
                    {testo}
                    <span className="solo-lettori">{fatto ? ": fatto" : ": da fare"}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="nota">
              Attività online: circa {minuti(minutiPrevisti)} sulle {corso.ore_totali} ore del corso. Le altre si fanno in aula o in diretta.
            </p>
          </section>
          <section className="scheda">
            <h2>Edizioni</h2>
            {edizioni.length === 0 && <p>Nessuna edizione: gli allievi si iscrivono a un&apos;edizione del corso.</p>}
            {edizioni.map((e) => (
              <p key={e.id}>
                <Link href={`/edizioni/${e.id}`}>{e.id}</Link>
              </p>
            ))}
            {sessione.ruolo === "amministratore" && (
              <p>
                <Link href={`/amministrazione/edizioni/nuova?corso=${corso.id}`}>Crea un&apos;edizione</Link>
              </p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
