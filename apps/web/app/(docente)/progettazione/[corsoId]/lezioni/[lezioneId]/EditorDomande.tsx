"use client";

import { useState } from "react";
import Icona from "@/components/Icona";
import { useFuoco } from "@/components/useFuoco";
import { avvisiVerificaFinale, domandaVuota, domandeDaTesto, ESEMPIO_TESTO_DOMANDE, nuovoId, TIPI_DOMANDA, type Domanda, type TipoDomanda } from "@/lib/didattica";
import type { ImpostazioniQuiz } from "@/lib/dominio";

type Props = { domande: Domanda[]; cambia: (domande: Domanda[]) => void; impostazioni: ImpostazioniQuiz };

export default function EditorDomande({ domande, cambia, impostazioni }: Props) {
  const portaFuoco = useFuoco(domande);
  const aggiorna = (nuova: Domanda) => cambia(domande.map((d) => (d.id === nuova.id ? nuova : d)));
  const sposta = (da: number, a: number) => {
    if (!domande[a]) return;
    const copia = [...domande];
    [copia[da], copia[a]] = [copia[a]!, copia[da]!];
    cambia(copia);
  };
  function aggiungi(nuove: Domanda[], posto = domande.length) {
    portaFuoco(nuove[0]?.id, true);
    cambia(domande.toSpliced(posto, 0, ...nuove));
  }
  function togli(i: number) {
    portaFuoco((domande[i + 1] ?? domande[i - 1])?.id);
    cambia(domande.toSpliced(i, 1));
  }
  const avvisi = impostazioni.tipo === "verifica_finale" && domande.length > 0 ? avvisiVerificaFinale(impostazioni, domande) : [];
  return (
    <>
      {avvisi.length > 0 && (
        <ul className="avvisi">
          {avvisi.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      {domande.map((d, i) => (
        <section key={d.id} id={`blocco-${d.id}`} tabIndex={-1} className="blocco" aria-label={`Domanda ${i + 1}`}>
          <header>
            <Icona nome="domanda" />
            <span>
              {i + 1}. {TIPI_DOMANDA[d.tipo].nome}
            </span>
            <button type="button" className="sottile solo-icona" aria-disabled={i === 0} onClick={() => sposta(i, i - 1)}>
              <Icona nome="su" />
              <span className="solo-lettori">Sposta su la domanda {i + 1}</span>
            </button>
            <button type="button" className="sottile solo-icona" aria-disabled={i === domande.length - 1} onClick={() => sposta(i, i + 1)}>
              <Icona nome="giu" />
              <span className="solo-lettori">Sposta giù la domanda {i + 1}</span>
            </button>
            <button type="button" className="sottile solo-icona" onClick={() => aggiungi([{ ...structuredClone(d), id: crypto.randomUUID() }], i + 1)}>
              <Icona nome="copia" />
              <span className="solo-lettori">Duplica la domanda {i + 1}</span>
            </button>
            <button type="button" className="sottile solo-icona" onClick={() => togli(i)}>
              <Icona nome="cestino" />
              <span className="solo-lettori">Elimina la domanda {i + 1}</span>
            </button>
          </header>
          <div>
            <label className="campo">
              <span>Domanda</span>
              <textarea rows={2} style={{ minHeight: "3.5rem" }} value={d.testo} maxLength={2000} onChange={(e) => aggiorna({ ...d, testo: e.target.value })} />
            </label>
            <Soluzione domanda={d} cambia={aggiorna} />
            <div className="campi">
              <label className="campo" style={{ maxWidth: "8rem" }}>
                <span>Punti</span>
                <input type="number" min={0.5} max={100} step={0.5} value={d.punti} onChange={(e) => aggiorna({ ...d, punti: Number(e.target.value) })} />
              </label>
              <label className="campo">
                <span>Spiegazione</span>
                <input value={d.spiegazione} maxLength={2000} onChange={(e) => aggiorna({ ...d, spiegazione: e.target.value })} />
                <small>Facoltativa: la vede chi rilegge la prova.</small>
              </label>
            </div>
          </div>
        </section>
      ))}
      <section className="scheda" style={{ marginTop: domande.length > 0 ? "1rem" : 0 }}>
        <h2 id="aggiungi-blocco" tabIndex={-1}>
          {domande.length === 0 ? "Comincia con una domanda" : "Aggiungi una domanda"}
        </h2>
        <div className="aggiungi" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(13rem, 1fr))" }}>
          {(Object.keys(TIPI_DOMANDA) as TipoDomanda[]).map((tipo) => (
            <button key={tipo} type="button" onClick={() => aggiungi([domandaVuota(tipo)])}>
              <span style={{ textAlign: "left" }}>
                {TIPI_DOMANDA[tipo].nome}
                <small className="nota" style={{ display: "block" }}>
                  {TIPI_DOMANDA[tipo].aiuto}
                </small>
              </span>
            </button>
          ))}
        </div>
        <InserimentoRapido aggiungi={aggiungi} />
      </section>
    </>
  );
}

function InserimentoRapido({ aggiungi }: { aggiungi: (domande: Domanda[]) => void }) {
  const [testo, setTesto] = useState("");
  const { domande, errori } = domandeDaTesto(testo);
  return (
    <details style={{ marginTop: "1rem" }}>
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>Incolla tante domande insieme</summary>
      <div className="pila" style={{ marginTop: ".75rem" }}>
        <p className="nota" style={{ margin: 0 }}>
          Una riga vuota separa le domande. <strong>*</strong> risposta giusta, <strong>-</strong> sbagliata, <strong>&gt;</strong> spiegazione, <strong>=</strong> vero, falso, un numero o una parola.
        </p>
        <label className="campo">
          <span>Domande</span>
          <textarea rows={10} value={testo} onChange={(e) => setTesto(e.target.value)} placeholder={ESEMPIO_TESTO_DOMANDE} />
        </label>
        {errori.length > 0 && (
          <ul className="avvisi" aria-live="polite">
            {errori.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <div className="azioni">
          <button
            type="button"
            className="secondario"
            disabled={domande.length === 0}
            onClick={() => {
              aggiungi(domande);
              setTesto("");
            }}
          >
            {domande.length === 1 ? "Aggiungi 1 domanda" : `Aggiungi ${domande.length} domande`}
          </button>
          {testo === "" && (
            <button type="button" className="sottile" onClick={() => setTesto(ESEMPIO_TESTO_DOMANDE)}>
              Prova con un esempio
            </button>
          )}
        </div>
      </div>
    </details>
  );
}

function Soluzione({ domanda: d, cambia }: { domanda: Domanda; cambia: (d: Domanda) => void }) {
  switch (d.tipo) {
    case "scelta_singola":
    case "scelta_multipla": {
      const singola = d.tipo === "scelta_singola";
      const { opzioni, corrette } = d.dati;
      return (
        <fieldset className="piano pila" style={{ gap: ".5rem" }}>
          <legend>{singola ? "Risposte (scegli quella giusta)" : "Risposte (spunta quelle giuste)"}</legend>
          {opzioni.map((o, i) => (
            <div key={o.id} className="riga-voce">
              <input
                type={singola ? "radio" : "checkbox"}
                name={`giusta-${d.id}`}
                aria-label={`Risposta ${i + 1} giusta`}
                checked={corrette.includes(o.id)}
                onChange={(e) =>
                  cambia({ ...d, dati: { opzioni, corrette: singola ? [o.id] : e.target.checked ? [...corrette, o.id] : corrette.filter((c) => c !== o.id) } })
                }
              />
              <input
                aria-label={`Risposta ${i + 1}`}
                value={o.testo}
                maxLength={500}
                onChange={(e) => cambia({ ...d, dati: { corrette, opzioni: opzioni.map((x) => (x.id === o.id ? { ...x, testo: e.target.value } : x)) } })}
              />
              <Togli
                testo={`la risposta ${i + 1}`}
                disabilitato={opzioni.length <= 2}
                azione={() => cambia({ ...d, dati: { opzioni: opzioni.filter((x) => x.id !== o.id), corrette: corrette.filter((c) => c !== o.id) } })}
              />
            </div>
          ))}
          <Altra testo="Risposta" disabilitato={opzioni.length >= 20} azione={() => cambia({ ...d, dati: { corrette, opzioni: [...opzioni, { id: nuovoId(), testo: "" }] } })} />
        </fieldset>
      );
    }
    case "vero_falso":
      return (
        <label className="campo" style={{ maxWidth: "12rem" }}>
          <span>L&apos;affermazione è</span>
          <select value={d.dati.corretta ? "vero" : "falso"} onChange={(e) => cambia({ ...d, dati: { corretta: e.target.value === "vero" } })}>
            <option value="vero">Vera</option>
            <option value="falso">Falsa</option>
          </select>
        </label>
      );
    case "completamento": {
      const { accettate } = d.dati;
      return (
        <fieldset className="piano pila" style={{ gap: ".5rem" }}>
          <legend>Risposte accettate</legend>
          {accettate.map((a, i) => (
            <div key={i} className="riga-voce">
              <input aria-label={`Risposta accettata ${i + 1}`} value={a} maxLength={200} onChange={(e) => cambia({ ...d, dati: { accettate: accettate.with(i, e.target.value) } })} />
              <Togli testo={`la risposta accettata ${i + 1}`} disabilitato={accettate.length <= 1} azione={() => cambia({ ...d, dati: { accettate: accettate.toSpliced(i, 1) } })} />
            </div>
          ))}
          <p className="nota" style={{ margin: 0 }}>
            Maiuscole e spazi in più non contano. Nel testo segna il vuoto con ____.
          </p>
          <Altra testo="Variante" disabilitato={accettate.length >= 20} azione={() => cambia({ ...d, dati: { accettate: [...accettate, ""] } })} />
        </fieldset>
      );
    }
    case "abbinamento": {
      const { coppie } = d.dati;
      const modifica = (id: string, parte: Partial<(typeof coppie)[number]>) => cambia({ ...d, dati: { coppie: coppie.map((c) => (c.id === id ? { ...c, ...parte } : c)) } });
      return (
        <fieldset className="piano pila" style={{ gap: ".5rem" }}>
          <legend>Coppie giuste</legend>
          {coppie.map((c, i) => (
            <div key={c.id} className="riga-voce">
              <input aria-label={`Coppia ${i + 1}, a sinistra`} value={c.sinistra} maxLength={300} onChange={(e) => modifica(c.id, { sinistra: e.target.value })} />
              <Icona nome="freccia" />
              <input aria-label={`Coppia ${i + 1}, a destra`} value={c.destra} maxLength={300} onChange={(e) => modifica(c.id, { destra: e.target.value })} />
              <Togli testo={`la coppia ${i + 1}`} disabilitato={coppie.length <= 2} azione={() => cambia({ ...d, dati: { coppie: coppie.filter((x) => x.id !== c.id) } })} />
            </div>
          ))}
          <Altra
            testo="Coppia"
            disabilitato={coppie.length >= 20}
            azione={() => cambia({ ...d, dati: { coppie: [...coppie, { id: nuovoId(), idDestra: nuovoId(), sinistra: "", destra: "" }] } })}
          />
        </fieldset>
      );
    }
    case "ordinamento": {
      const { elementi } = d.dati;
      return (
        <fieldset className="piano pila" style={{ gap: ".5rem" }}>
          <legend>Elementi nell&apos;ordine giusto</legend>
          {elementi.map((el, i) => (
            <div key={el.id} className="riga-voce">
              <strong>{i + 1}.</strong>
              <input
                aria-label={`Elemento ${i + 1}`}
                value={el.testo}
                maxLength={300}
                onChange={(e) => cambia({ ...d, dati: { elementi: elementi.map((x) => (x.id === el.id ? { ...x, testo: e.target.value } : x)) } })}
              />
              <Togli testo={`l'elemento ${i + 1}`} disabilitato={elementi.length <= 2} azione={() => cambia({ ...d, dati: { elementi: elementi.filter((x) => x.id !== el.id) } })} />
            </div>
          ))}
          <Altra testo="Elemento" disabilitato={elementi.length >= 20} azione={() => cambia({ ...d, dati: { elementi: [...elementi, { id: nuovoId(), testo: "" }] } })} />
        </fieldset>
      );
    }
    case "numerica":
      return (
        <div className="campi">
          <label className="campo">
            <span>Numero giusto</span>
            <input type="number" step="any" defaultValue={d.dati.valore} onChange={(e) => cambia({ ...d, dati: { ...d.dati, valore: e.target.valueAsNumber } })} />
          </label>
          <label className="campo">
            <span>Tolleranza</span>
            <input type="number" step="any" min={0} defaultValue={d.dati.tolleranza} onChange={(e) => cambia({ ...d, dati: { ...d.dati, tolleranza: e.target.valueAsNumber } })} />
            <small>Con 0,5 valgono anche i numeri fino a mezzo punto sopra o sotto.</small>
          </label>
        </div>
      );
    case "aperta":
      return (
        <label className="campo">
          <span>Traccia per chi corregge</span>
          <textarea rows={3} style={{ minHeight: "4.5rem" }} value={d.dati.traccia} maxLength={2000} onChange={(e) => cambia({ ...d, dati: { traccia: e.target.value } })} />
          <small>Cosa deve contenere una buona risposta. L&apos;allievo la vede solo insieme alle soluzioni.</small>
        </label>
      );
  }
}

const Togli = ({ testo, disabilitato, azione }: { testo: string; disabilitato: boolean; azione: () => void }) => (
  <button type="button" className="sottile solo-icona" disabled={disabilitato} onClick={azione}>
    <Icona nome="cestino" />
    <span className="solo-lettori">Togli {testo}</span>
  </button>
);
const Altra = ({ testo, disabilitato, azione }: { testo: string; disabilitato: boolean; azione: () => void }) => (
  <div>
    <button type="button" className="secondario piccolo" disabled={disabilitato} onClick={azione}>
      <Icona nome="piu" /> {testo}
    </button>
  </div>
);
