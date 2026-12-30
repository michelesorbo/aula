"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import CampoDomanda from "@/components/CampoDomanda";
import Contenuto from "@/components/Contenuto";
import { domandaPubblica, type Blocco, type Domanda, type Risposta } from "@/lib/didattica";
import type { ImpostazioniQuiz, TipoLezione } from "@/lib/dominio";
import type { Esito } from "@/lib/modulo";
import { salvaEditor } from "../../../azioni";
import EditorBlocchi from "./EditorBlocchi";
import EditorDomande from "./EditorDomande";

type Meta = { titolo: string; pubblicata: boolean; obbligatoria: boolean; durata_minuti: number; minuti_minimi: number; pacchetto_id: string | null };
type Props = {
  corsoId: string;
  lezioneId: string;
  tipo: TipoLezione;
  iniziale: Meta;
  blocchiIniziali: Blocco[];
  quiz: { impostazioni: ImpostazioniQuiz; domande: Domanda[] } | null;
  pacchetti: Array<{ id: string; titolo: string; versione: string }>;
};

export default function Editor({ corsoId, lezioneId, tipo, iniziale, blocchiIniziali, quiz, pacchetti }: Props) {
  const [meta, setMeta] = useState(iniziale);
  const [blocchi, setBlocchi] = useState(blocchiIniziali);
  const [impostazioni, setImpostazioni] = useState(quiz?.impostazioni ?? null);
  const [domande, setDomande] = useState(quiz?.domande ?? []);
  const [anteprima, setAnteprima] = useState(false);
  const [daSalvare, setDaSalvare] = useState(false);
  const [esito, setEsito] = useState<Esito>(null);
  const [inCorso, avvia] = useTransition();

  /** Ogni modifica passa da qui: segna che c'è qualcosa da salvare. */
  function segna() {
    setDaSalvare(true);
    setEsito(null);
  }
  function cambiaMeta(parte: Partial<Meta>) {
    setMeta({ ...meta, ...parte });
    segna();
  }
  function cambiaImpostazioni(parte: Partial<ImpostazioniQuiz>) {
    setImpostazioni({ ...impostazioni!, ...parte });
    segna();
  }

  function salva() {
    setDaSalvare(false);
    avvia(async () => {
      let risultato: Esito;
      try {
        risultato = await salvaEditor(lezioneId, { lezione: { ...meta, blocchi }, ...(impostazioni ? { quiz: { impostazioni, domande } } : {}) });
      } catch {
        risultato = { errore: "Salvataggio non riuscito: controlla la connessione e riprova." };
      }
      setEsito(risultato);
      if (risultato?.errore) setDaSalvare(true);
    });
  }

  // Ctrl+S (o Cmd+S) salva. Il riferimento evita di registrare il tasto a ogni modifica.
  const salvaCorrente = useRef(salva);
  useEffect(() => {
    salvaCorrente.current = salva;
  });
  useEffect(() => {
    const tasti = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        salvaCorrente.current();
      }
    };
    window.addEventListener("keydown", tasti);
    return () => window.removeEventListener("keydown", tasti);
  }, []);

  useEffect(() => {
    if (!daSalvare) return;
    const avvisa = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avvisa);
    return () => window.removeEventListener("beforeunload", avvisa);
  }, [daSalvare]);

  const facoltativo = (testo: string) => (testo === "" ? null : Number(testo));
  const stato = inCorso ? "Salvo…" : daSalvare ? "Ci sono modifiche da salvare." : (esito?.ok ?? "Tutto salvato.");

  return (
    <>
      <div className="editor">
        <div>
          <label className="campo" style={{ marginBottom: "1rem" }}>
            <span>Titolo</span>
            <input value={meta.titolo} maxLength={200} onChange={(e) => cambiaMeta({ titolo: e.target.value })} style={{ fontSize: "1.2rem", fontWeight: 600 }} />
          </label>
          {tipo === "compito" && <p className="nota">Scrivi qui la consegna del compito. L&apos;allievo risponde con un testo, un file o entrambi.</p>}
          {anteprima ? (
            <div className="foglio">{impostazioni ? <AnteprimaDomande domande={domande} istruzioni={impostazioni.istruzioni} /> : <Contenuto blocchi={blocchi} />}</div>
          ) : tipo === "scorm" ? (
            <section className="scheda">
              <h2>Pacchetto</h2>
              {pacchetti.length === 0 ? (
                <p>
                  In questo corso non ci sono ancora pacchetti. <Link href={`/progettazione/${corsoId}/scorm`}>Caricane uno o crealo</Link>.
                </p>
              ) : (
                <label className="campo">
                  <span>Pacchetto da mostrare</span>
                  <select value={meta.pacchetto_id ?? ""} onChange={(e) => cambiaMeta({ pacchetto_id: e.target.value || null })}>
                    <option value="" disabled={iniziale.pacchetto_id !== null}>
                      Scegli…
                    </option>
                    {pacchetti.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.titolo} (SCORM {p.versione})
                      </option>
                    ))}
                  </select>
                  <small>La lezione risulta completata quando lo dice il pacchetto.</small>
                </label>
              )}
            </section>
          ) : impostazioni ? (
            <EditorDomande
              domande={domande}
              impostazioni={impostazioni}
              cambia={(nuove) => {
                setDomande(nuove);
                segna();
              }}
            />
          ) : (
            <EditorBlocchi
              corsoId={corsoId}
              blocchi={blocchi}
              cambia={(nuovi) => {
                setBlocchi(nuovi);
                segna();
              }}
            />
          )}
        </div>

        <aside className="pila">
          <section className="scheda pila">
            <h2 style={{ margin: 0 }}>Impostazioni</h2>
            <label className="spunta">
              <input type="checkbox" checked={meta.pubblicata} onChange={(e) => cambiaMeta({ pubblicata: e.target.checked })} />
              <span>
                Visibile agli allievi<small>Se è spenta, la lezione resta in bozza.</small>
              </span>
            </label>
            <label className="spunta">
              <input type="checkbox" checked={meta.obbligatoria} onChange={(e) => cambiaMeta({ obbligatoria: e.target.checked })} />
              <span>
                Obbligatoria<small>Conta per il completamento e per l&apos;attestato.</small>
              </span>
            </label>
            <label className="campo">
              <span>Durata prevista (minuti)</span>
              <input type="number" min={1} max={600} value={meta.durata_minuti || ""} onChange={(e) => cambiaMeta({ durata_minuti: Number(e.target.value) })} />
            </label>
            {tipo === "contenuto" && (
              <label className="campo">
                <span>Tempo minimo (minuti)</span>
                <input type="number" min={0} max={600} placeholder="Nessuno" value={meta.minuti_minimi || ""} onChange={(e) => cambiaMeta({ minuti_minimi: Number(e.target.value) })} />
                <small>Prima di questo tempo l&apos;allievo non può segnarla come completata.</small>
              </label>
            )}
          </section>
          {impostazioni && (
            <section className="scheda pila">
              <h2 style={{ margin: 0 }}>Regole dell&apos;esercizio</h2>
              <label className="campo">
                <span>Tipo</span>
                <select value={impostazioni.tipo} onChange={(e) => cambiaImpostazioni({ tipo: e.target.value as ImpostazioniQuiz["tipo"] })}>
                  <option value="esercizio">Esercizio</option>
                  <option value="verifica_finale">Verifica finale</option>
                </select>
              </label>
              <label className="campo">
                <span>Soglia per superarlo (%)</span>
                <input type="number" min={0} max={100} value={impostazioni.soglia} onChange={(e) => cambiaImpostazioni({ soglia: Number(e.target.value) })} />
              </label>
              <label className="campo">
                <span>Tentativi</span>
                <input type="number" min={1} max={100} placeholder="Senza limite" value={impostazioni.tentativi_massimi ?? ""} onChange={(e) => cambiaImpostazioni({ tentativi_massimi: facoltativo(e.target.value) })} />
              </label>
              <label className="campo">
                <span>Tempo (minuti)</span>
                <input type="number" min={1} max={600} placeholder="Senza limite" value={impostazioni.tempo_minuti ?? ""} onChange={(e) => cambiaImpostazioni({ tempo_minuti: facoltativo(e.target.value) })} />
              </label>
              <label className="campo">
                <span>Domande da estrarre a caso</span>
                <input type="number" min={1} max={300} placeholder="Tutte" value={impostazioni.domande_estratte ?? ""} onChange={(e) => cambiaImpostazioni({ domande_estratte: facoltativo(e.target.value) })} />
                <small>Ogni allievo riceve domande diverse.</small>
              </label>
              <label className="spunta">
                <input type="checkbox" checked={impostazioni.mescola_domande} onChange={(e) => cambiaImpostazioni({ mescola_domande: e.target.checked })} />
                <span>Mescola le domande</span>
              </label>
              <label className="spunta">
                <input type="checkbox" checked={impostazioni.mescola_risposte} onChange={(e) => cambiaImpostazioni({ mescola_risposte: e.target.checked })} />
                <span>Mescola le risposte</span>
              </label>
              <label className="campo">
                <span>Soluzioni</span>
                <select value={impostazioni.mostra_soluzioni} onChange={(e) => cambiaImpostazioni({ mostra_soluzioni: e.target.value as ImpostazioniQuiz["mostra_soluzioni"] })}>
                  <option value="dopo_invio">Dopo la consegna</option>
                  <option value="dopo_superamento">Solo a chi supera la prova</option>
                  <option value="mai">Mai</option>
                </select>
              </label>
              <label className="campo">
                <span>Istruzioni</span>
                <textarea rows={3} style={{ minHeight: "4.5rem" }} maxLength={5000} value={impostazioni.istruzioni} onChange={(e) => cambiaImpostazioni({ istruzioni: e.target.value })} />
              </label>
            </section>
          )}
        </aside>
      </div>
      <div className="barra-salva">
        <div className="stato" aria-live="polite">
          {esito?.errore && !inCorso ? <span className="errore">{[esito.ok, esito.errore].filter(Boolean).join(" ")}</span> : stato}
        </div>
        {tipo !== "scorm" && (
          <button type="button" className="secondario" onClick={() => setAnteprima(!anteprima)}>
            {anteprima ? "Torna a modificare" : "Anteprima"}
          </button>
        )}
        <button type="button" aria-disabled={inCorso || !daSalvare} onClick={() => !inCorso && daSalvare && salva()}>
          Salva
        </button>
      </div>
    </>
  );
}

/** Le domande come le vede l'allievo. Le risposte date qui non contano e non si salvano. */
function AnteprimaDomande({ domande, istruzioni }: { domande: Domanda[]; istruzioni: string }) {
  const [risposte, setRisposte] = useState<Record<string, Risposta>>({});
  if (domande.length === 0) return <p>Aggiungi una domanda per vedere l&apos;anteprima.</p>;
  return (
    <div className="pila">
      {istruzioni && <p style={{ whiteSpace: "pre-wrap" }}>{istruzioni}</p>}
      {domande.map((d, i) => (
        <CampoDomanda key={d.id} numero={i + 1} domanda={domandaPubblica(d)} risposta={risposte[d.id] ?? null} cambia={(r) => setRisposte({ ...risposte, [d.id]: r })} />
      ))}
    </div>
  );
}
