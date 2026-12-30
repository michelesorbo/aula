"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import CampoDomanda from "@/components/CampoDomanda";
import type { DomandaPubblica, Risposta } from "@/lib/didattica";
import { consegnaEsercizio } from "../../azioni";

type Risposte = Record<string, Risposta>;
type Props = { tentativoId: string; domande: DomandaPubblica[]; iniziali: Risposte; secondiRimasti: number | null };

const data = (r: Risposta | undefined) =>
  typeof r === "boolean" || (typeof r === "string" && r.trim() !== "") || (Array.isArray(r) && r.length > 0) || (r !== null && typeof r === "object" && !Array.isArray(r) && Object.values(r).some(Boolean));

export default function Svolgimento({ tentativoId, domande, iniziali, secondiRimasti }: Props) {
  const [risposte, setRisposte] = useState<Risposte>(() => ({
    // Chi lascia l'ordine com'è risponde con quell'ordine.
    ...Object.fromEntries(domande.filter((d) => d.tipo === "ordinamento").map((d) => [d.id, d.opzioni!.map((o) => o.id)])),
    ...iniziali,
  }));
  const [rimasti, setRimasti] = useState(secondiRimasti);
  const [salvataggio, setSalvataggio] = useState("");
  const [errore, setErrore] = useState("");
  const [inCorso, avvia] = useTransition();
  const correnti = useRef(risposte);
  const modificate = useRef(false);

  function cambia(id: string, risposta: Risposta) {
    const nuove = { ...correnti.current, [id]: risposta };
    correnti.current = nuove;
    modificate.current = true;
    setRisposte(nuove);
    setSalvataggio("Salvo…");
  }

  const salva = async () => {
    if (!modificate.current) return;
    modificate.current = false;
    const esito = await fetch(`/api/tentativi/${tentativoId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(correnti.current),
      keepalive: true,
    }).catch(() => null);
    if (esito?.ok) setSalvataggio("Risposte salvate");
    else {
      modificate.current = true;
      setSalvataggio("Non riesco a salvare: controlla la connessione");
    }
  };

  // Salva poco dopo ogni risposta, e di nuovo quando si lascia la pagina.
  useEffect(() => {
    const timer = setTimeout(() => void salva(), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- legge le risposte da `correnti`
  }, [risposte]);
  useEffect(() => {
    const uscita = () => void (document.visibilityState === "hidden" && salva());
    document.addEventListener("visibilitychange", uscita);
    return () => document.removeEventListener("visibilitychange", uscita);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- legge le risposte da `correnti`
  }, []);

  function consegna() {
    setErrore("");
    avvia(async () => {
      try {
        const esito = await consegnaEsercizio(tentativoId, correnti.current);
        modificate.current = false;
        if (esito?.errore) setErrore(esito.errore);
        else {
          // Il voto è in cima alla pagina: ci va anche il fuoco, perché il pulsante sparisce.
          window.scrollTo(0, 0);
          document.getElementById("contenuto")?.focus({ preventScroll: true });
        }
      } catch {
        setErrore("Consegna non riuscita: controlla la connessione e riprova. Le risposte restano qui.");
      }
    });
  }

  // Il tempo parte dai secondi calcolati dal server: l'orologio del computer può essere sbagliato.
  const scaduto = useRef(false);
  useEffect(() => {
    if (secondiRimasti === null) return;
    const fine = performance.now() + secondiRimasti * 1000;
    const timer = setInterval(() => {
      const mancano = Math.max(0, Math.ceil((fine - performance.now()) / 1000));
      setRimasti(mancano);
      if (mancano === 0 && !scaduto.current) {
        scaduto.current = true;
        clearInterval(timer);
        consegna();
      }
    }, 500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- il conto alla rovescia parte una volta sola
  }, []);

  const svolte = domande.filter((d) => data(risposte[d.id])).length;
  function chiediConsegna() {
    if (inCorso) return;
    const mancano = domande.length - svolte;
    const avviso = mancano > 0 ? `Non hai risposto a ${mancano} ${mancano === 1 ? "domanda" : "domande"}. ` : "";
    if (window.confirm(`${avviso}Consegnare? Dopo non potrai cambiare le risposte.`)) consegna();
  }

  return (
    <>
      <div className="barra-quiz">
        <span>
          {svolte} di {domande.length} risposte
        </span>
        <span aria-live="polite">{salvataggio}</span>
        {rimasti !== null && (
          <strong role="timer" aria-label="Tempo rimasto">
            {Math.floor(rimasti / 60)}:{String(rimasti % 60).padStart(2, "0")}
          </strong>
        )}
        {/* Il conto alla rovescia non si legge a ogni secondo: lo screen reader avvisa solo quando manca poco. */}
        <span className="solo-lettori" aria-live="polite">
          {rimasti === null || rimasti > 300 ? "" : rimasti > 60 ? "Mancano 5 minuti alla consegna." : rimasti > 0 ? "Manca un minuto alla consegna." : "Tempo scaduto: consegno le risposte."}
        </span>
      </div>
      <div className="pila">
        {domande.map((d, i) => (
          <CampoDomanda key={d.id} domanda={d} numero={i + 1} risposta={risposte[d.id] ?? null} cambia={(r) => cambia(d.id, r)} />
        ))}
        {errore && (
          <p className="messaggio errore" role="alert">
            {errore}
          </p>
        )}
        <div>
          <button type="button" aria-disabled={inCorso} onClick={chiediConsegna}>
            {inCorso ? "Consegno…" : "Consegna"}
          </button>
        </div>
      </div>
    </>
  );
}
