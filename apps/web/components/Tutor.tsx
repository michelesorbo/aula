"use client";

import { useState, type FormEvent } from "react";

export default function Tutor({ corsoId }: { corsoId: string }) {
  const [messaggio, setMessaggio] = useState("");
  const [risposta, setRisposta] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [inAttesa, setInAttesa] = useState(false);

  async function invia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (inAttesa || messaggio.trim() === "") return;
    setInAttesa(true);
    setErrore(null);
    try {
      const r = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messaggio, corsoId }),
      });
      const dati = (await r.json().catch(() => ({}))) as { risposta?: string; errore?: string };
      if (!r.ok) throw new Error(dati.errore ?? `Errore ${r.status}`);
      setRisposta(dati.risposta ?? "");
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e));
    } finally {
      setInAttesa(false);
    }
  }

  return (
    <form className="tutor" onSubmit={invia}>
      <label htmlFor="domanda-tutor">Chiedi al tutor (avanzamento, frequenza, test del corso)</label>
      <textarea
        id="domanda-tutor"
        value={messaggio}
        onChange={(e) => setMessaggio(e.target.value)}
        maxLength={2000}
        required
        placeholder="Quante ore di lezione ho seguito finora?"
      />
      <p>
        <button type="submit" aria-disabled={inAttesa || messaggio.trim() === ""}>
          {inAttesa ? "Il tutor sta rispondendo..." : "Invia"}
        </button>
      </p>
      <div aria-live="polite">
        {errore && <p className="errore">{errore}</p>}
        {risposta && <div className="risposta">{risposta}</div>}
      </div>
      <p className="nota">
        Il tutor AI è un supporto: per assenze, giustificazioni e certificati rivolgiti al tutor del corso.
      </p>
    </form>
  );
}
