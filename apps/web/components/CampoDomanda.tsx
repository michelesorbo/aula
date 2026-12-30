"use client";

// Una domanda da compilare. La usano lo svolgimento dell'allievo e l'anteprima del docente.
import { useState, type ReactNode } from "react";
import Icona from "@/components/Icona";
import type { DomandaPubblica, Risposta } from "@/lib/didattica";

type Props = { domanda: DomandaPubblica; numero: number; risposta: Risposta; cambia: (risposta: Risposta) => void; children?: ReactNode };

const ISTRUZIONI: Partial<Record<DomandaPubblica["tipo"], string>> = {
  scelta_multipla: "Più risposte possibili",
  ordinamento: "Metti in ordine con le frecce",
  abbinamento: "Scegli l'elemento che corrisponde",
};

export default function CampoDomanda({ domanda, numero, risposta, cambia, children }: Props) {
  const istruzione = ISTRUZIONI[domanda.tipo];
  return (
    <fieldset className="domanda-quiz" id={`domanda-${domanda.id}`}>
      <legend>
        <small>
          Domanda {numero} · {domanda.punti} {domanda.punti === 1 ? "punto" : "punti"}
          {istruzione && ` · ${istruzione}`}
        </small>
        {domanda.testo}
      </legend>
      <Controllo domanda={domanda} risposta={risposta} cambia={cambia} />
      {children}
    </fieldset>
  );
}

function Controllo({ domanda, risposta, cambia }: Pick<Props, "domanda" | "risposta" | "cambia">) {
  const opzioni = domanda.opzioni ?? [];
  const gruppo = `risposta-${domanda.id}`;
  switch (domanda.tipo) {
    case "scelta_singola":
      return (
        <div className="opzioni">
          {opzioni.map((o) => (
            <label key={o.id} className="opzione">
              <input type="radio" name={gruppo} checked={risposta === o.id} onChange={() => cambia(o.id)} />
              {o.testo}
            </label>
          ))}
        </div>
      );
    case "scelta_multipla": {
      const scelte = Array.isArray(risposta) ? risposta : [];
      return (
        <div className="opzioni">
          {opzioni.map((o) => (
            <label key={o.id} className="opzione">
              <input
                type="checkbox"
                checked={scelte.includes(o.id)}
                onChange={(e) => cambia(e.target.checked ? [...scelte, o.id] : scelte.filter((s) => s !== o.id))}
              />
              {o.testo}
            </label>
          ))}
        </div>
      );
    }
    case "vero_falso":
      return (
        <div className="opzioni">
          {[true, false].map((v) => (
            <label key={String(v)} className="opzione">
              <input type="radio" name={gruppo} checked={risposta === v} onChange={() => cambia(v)} />
              {v ? "Vero" : "Falso"}
            </label>
          ))}
        </div>
      );
    case "abbinamento": {
      const coppie = risposta !== null && typeof risposta === "object" && !Array.isArray(risposta) ? risposta : {};
      return (
        <div className="abbinamento">
          {domanda.sinistra?.map((s) => (
            <label key={s.id}>
              <span>{s.testo}</span>
              <select value={coppie[s.id] ?? ""} onChange={(e) => cambia({ ...coppie, [s.id]: e.target.value })}>
                <option value="">Scegli…</option>
                {domanda.destra?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.testo}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      );
    }
    case "ordinamento":
      return <Ordinamento opzioni={opzioni} risposta={risposta} cambia={cambia} />;
    case "aperta":
      return <textarea rows={6} maxLength={10_000} aria-label="La tua risposta" value={typeof risposta === "string" ? risposta : ""} onChange={(e) => cambia(e.target.value)} />;
    case "numerica":
    case "completamento":
      return (
        <input
          aria-label="La tua risposta"
          maxLength={200}
          autoComplete="off"
          inputMode={domanda.tipo === "numerica" ? "decimal" : undefined}
          value={typeof risposta === "string" ? risposta : ""}
          onChange={(e) => cambia(e.target.value)}
        />
      );
  }
}

function Ordinamento({ opzioni, risposta, cambia }: { opzioni: Array<{ id: string; testo: string }>; risposta: Risposta; cambia: Props["cambia"] }) {
  const [annuncio, setAnnuncio] = useState("");
  const ordine = Array.isArray(risposta) && risposta.length === opzioni.length ? risposta : opzioni.map((o) => o.id);
  const testoDi = (id: string) => opzioni.find((o) => o.id === id)?.testo ?? "";
  function sposta(da: number, a: number) {
    if (a < 0 || a >= ordine.length) return;
    const nuovo = [...ordine];
    [nuovo[da], nuovo[a]] = [nuovo[a]!, nuovo[da]!];
    cambia(nuovo);
    setAnnuncio(`${testoDi(ordine[da]!)}: ora è al posto ${a + 1} di ${ordine.length}`);
  }
  return (
    <>
      <ol className="ordinamento">
        {ordine.map((id, i) => (
          <li key={id}>
            <span>{testoDi(id)}</span>
            <button type="button" className="secondario solo-icona" aria-disabled={i === 0} onClick={() => sposta(i, i - 1)}>
              <Icona nome="su" />
              <span className="solo-lettori">Sposta su: {testoDi(id)}</span>
            </button>
            <button type="button" className="secondario solo-icona" aria-disabled={i === ordine.length - 1} onClick={() => sposta(i, i + 1)}>
              <Icona nome="giu" />
              <span className="solo-lettori">Sposta giù: {testoDi(id)}</span>
            </button>
          </li>
        ))}
      </ol>
      <span className="solo-lettori" aria-live="polite">
        {annuncio}
      </span>
    </>
  );
}
