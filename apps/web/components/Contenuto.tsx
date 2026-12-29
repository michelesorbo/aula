"use client";

// Contenuto di una lezione, come lo vede l'allievo. Usato anche dall'anteprima dell'editor.
import { useId, useState } from "react";
import { bloccoInHtml, testoInHtml, type Blocco } from "@/lib/didattica";

export default function Contenuto({ blocchi }: { blocchi: readonly Blocco[] }) {
  return (
    <div className="contenuto">
      {blocchi.map((b) =>
        b.tipo === "domanda" ? (
          <Autoverifica key={b.id} blocco={b} />
        ) : (
          // L'HTML nasce da bloccoInHtml, che neutralizza tutto il testo scritto dal docente.
          <div key={b.id} dangerouslySetInnerHTML={{ __html: bloccoInHtml(b) }} />
        ),
      )}
    </div>
  );
}

/** Domanda per verificare da soli se si è capito. Non dà voto e non viene registrata. */
function Autoverifica({ blocco }: { blocco: Extract<Blocco, { tipo: "domanda" }> }) {
  const [scelte, setScelte] = useState<string[]>([]);
  const [controllata, setControllata] = useState(false);
  const nome = useId();
  const multipla = blocco.opzioni.filter((o) => o.corretta).length > 1;
  const giusta = blocco.opzioni.every((o) => o.corretta === scelte.includes(o.id));

  function cambia(id: string, attiva: boolean) {
    setControllata(false);
    setScelte(multipla ? (attiva ? [...scelte, id] : scelte.filter((s) => s !== id)) : [id]);
  }

  return (
    <div className="autoverifica" role="group" aria-label="Verifica se hai capito">
      <p>{blocco.testo}</p>
      <div className="opzioni">
        {blocco.opzioni.map((o) => {
          const scelta = scelte.includes(o.id);
          return (
            <label key={o.id} className={`opzione ${controllata && scelta ? (o.corretta ? "giusta" : "sbagliata") : ""}`}>
              <input type={multipla ? "checkbox" : "radio"} name={nome} checked={scelta} onChange={(e) => cambia(o.id, e.target.checked)} />
              {o.testo}
            </label>
          );
        })}
      </div>
      <p>
        <button type="button" className="secondario" disabled={scelte.length === 0} onClick={() => setControllata(true)}>
          Controlla
        </button>
      </p>
      <div aria-live="polite">
        {controllata && (
          <div className={`messaggio ${giusta ? "ok" : "avviso"}`}>
            <strong>{giusta ? "Giusto." : "Non ancora: riprova."}</strong>
            {giusta && blocco.spiegazione && <div dangerouslySetInnerHTML={{ __html: testoInHtml(blocco.spiegazione) }} />}
          </div>
        )}
      </div>
    </div>
  );
}
