import type { Metadata } from "next";
import Icona from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Campo, Vuoto } from "@/components/Pagina";
import { getDb, strutturaCorso } from "@/lib/dominio";
import { TIPI_LEZIONE } from "@/lib/formato";
import { leggiOrigineScorm, pacchettiEsterniAmmessi } from "@/lib/origine-scorm";
import { richiediCorsoModificabile } from "@/lib/permessi";
import { permessoAnteprima } from "@/lib/permessi-firmati";
import { eliminaPacchetto, lezioneDaPacchetto } from "../../azioni";
import Intestazione from "../Intestazione";
import CaricaPacchetto from "./CaricaPacchetto";
import GeneraPacchetto from "./GeneraPacchetto";

export const metadata: Metadata = { title: "Pacchetti SCORM" };

type Pacchetto = { id: string; titolo: string; versione: string; sco: Array<{ href: string }>; lezioni: number; tentativi: number };

export default async function PacchettiScorm({ params }: { params: Promise<{ corsoId: string }> }) {
  const { corso } = await richiediCorsoModificabile((await params).corsoId);
  const db = await getDb();
  const [pacchetti, moduli] = await Promise.all([
    db.query<Pacchetto>(
      `SELECT p.id, p.titolo, p.versione, p.sco, (SELECT count(*)::int FROM lezioni l WHERE l.pacchetto_id = p.id) AS lezioni,
              (SELECT count(*)::int FROM tentativi_scorm t WHERE t.pacchetto_id = p.id) AS tentativi
         FROM pacchetti_scorm p WHERE p.corso_id = $1 ORDER BY p.titolo, p.id`,
      [corso.id],
    ),
    strutturaCorso(corso.id, db),
  ]);
  const esportabili = moduli.flatMap((m) =>
    m.lezioni.filter((l) => l.tipo === "contenuto" || l.tipo === "quiz").map((l) => ({ id: l.id, titolo: l.titolo, modulo: m.titolo, tipo: TIPI_LEZIONE[l.tipo]! })),
  );

  return (
    <>
      <Intestazione corso={corso} />
      <section>
        <h2 style={{ marginTop: 0 }}>Pacchetti del corso</h2>
        {pacchetti.length === 0 ? (
          <Vuoto titolo="Ancora nessun pacchetto">Carica uno zip fatto altrove oppure creane uno con le tue lezioni.</Vuoto>
        ) : (
          <ul className="elenco">
            {pacchetti.map((p) => (
              <li key={p.id}>
                <span className="tipo">
                  <Icona nome="pacchetto" />
                </span>
                <span className="principale">
                  <strong>{p.titolo}</strong>
                  <small>
                    {p.id} · SCORM {p.versione} · {p.lezioni > 0 ? `usato in ${p.lezioni} ${p.lezioni === 1 ? "lezione" : "lezioni"}` : "non ancora in una lezione"}
                  </small>
                </span>
                <span className="azioni">
                  {p.sco[0] && (
                    <a className="pulsante secondario piccolo" href={`/anteprima-scorm/${permessoAnteprima(p.id)}/${p.id}/${p.sco[0].href}`} target="_blank" rel="noreferrer">
                      Anteprima
                    </a>
                  )}
                  {p.lezioni === 0 && p.tentativi === 0 && (
                    <Modulo
                      azione={eliminaPacchetto}
                      compatto
                      stile="sottile piccolo"
                      invio="Elimina"
                      valori={{ corsoId: corso.id, pacchettoId: p.id }}
                      conferma={`Eliminare il pacchetto "${p.titolo}"?`}
                    />
                  )}
                </span>
                {p.lezioni === 0 && moduli.length > 0 && (
                  <details style={{ flexBasis: "100%" }}>
                    <summary style={{ cursor: "pointer" }}>Mettilo in una lezione</summary>
                    <div style={{ marginTop: ".6rem", maxWidth: "24rem" }}>
                      <Modulo azione={lezioneDaPacchetto} invio="Crea la lezione" stile="secondario piccolo" valori={{ corsoId: corso.id, pacchettoId: p.id }}>
                        <Campo nome="Modulo">
                          <select name="moduloId">
                            {moduli.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.titolo}
                              </option>
                            ))}
                          </select>
                        </Campo>
                      </Modulo>
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="griglia" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))", marginTop: "1.5rem", alignItems: "start" }}>
        <section className="scheda">
          <h2>Crea dalle tue lezioni</h2>
          <p className="nota">Aula costruisce il pacchetto da sola. Lo puoi usare qui o in un&apos;altra piattaforma.</p>
          {esportabili.length === 0 ? (
            <p>Prima aggiungi al corso almeno una lezione o un esercizio.</p>
          ) : (
            <GeneraPacchetto corsoId={corso.id} titolo={corso.titolo} lezioni={esportabili} />
          )}
        </section>
        <section className="scheda">
          <h2>Carica un pacchetto già pronto</h2>
          {pacchettiEsterniAmmessi() ? (
            <>
              <CaricaPacchetto corsoId={corso.id} />
              <p className="nota">
                Carica solo pacchetti di cui ti fidi: contengono codice che gira nel browser degli allievi.{" "}
                {leggiOrigineScorm().config ? "Aula lo tiene su un indirizzo separato, dove non trova i dati degli allievi." : "Finché non c'è un indirizzo separato, quel codice può leggere le pagine dell'allievo."}
              </p>
            </>
          ) : (
            <p>Per caricare pacchetti fatti da altri serve un indirizzo separato per gli SCORM: lo imposta chi gestisce il server.</p>
          )}
        </section>
      </div>
    </>
  );
}
