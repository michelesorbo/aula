"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type Lezione = { id: string; titolo: string; modulo: string; tipo: string };

export default function GeneraPacchetto({ corsoId, titolo, lezioni }: { corsoId: string; titolo: string; lezioni: Lezione[] }) {
  const router = useRouter();
  const [stato, setStato] = useState<{ inCorso?: boolean; ok?: string; errore?: string }>({});

  async function genera(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (stato.inCorso) return;
    const pulsante = (evento.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const dati = new FormData(evento.currentTarget);
    const destinazione = pulsante?.value === "scarica" ? "scarica" : "corso";
    setStato({ inCorso: true });
    try {
      const risposta = await fetch("/api/scorm/genera", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          corsoId,
          destinazione,
          titolo: dati.get("titolo"),
          versione: dati.get("versione"),
          soglia: Number(dati.get("soglia")),
          lezioni: dati.getAll("lezioni"),
        }),
      });
      if (!risposta.ok) throw new Error(((await risposta.json().catch(() => ({}))) as { errore?: string }).errore ?? "Pacchetto non creato. Riprova.");
      let escluse: number;
      if (destinazione === "scarica") {
        escluse = Number(risposta.headers.get("X-Domande-Escluse"));
        const indirizzo = URL.createObjectURL(await risposta.blob());
        const collegamento = document.createElement("a");
        collegamento.href = indirizzo;
        collegamento.download = /filename="([^"]+)"/.exec(risposta.headers.get("Content-Disposition") ?? "")?.[1] ?? "pacchetto.zip";
        collegamento.click();
        setTimeout(() => URL.revokeObjectURL(indirizzo), 10_000);
      } else {
        escluse = ((await risposta.json()) as { domandeEscluse: number }).domandeEscluse;
        router.refresh();
      }
      const nota = escluse > 0 ? ` Domande aperte lasciate fuori: ${escluse}, perché in SCORM nessuno può correggerle.` : "";
      setStato({ ok: (destinazione === "scarica" ? "Pacchetto scaricato." : "Pacchetto aggiunto al corso.") + nota });
    } catch (errore) {
      setStato({ errore: errore instanceof Error ? errore.message : "Pacchetto non creato. Riprova." });
    }
  }

  return (
    <form className="modulo" onSubmit={(e) => void genera(e)}>
      <label className="campo">
        <span>Titolo del pacchetto</span>
        <input name="titolo" defaultValue={titolo} maxLength={200} required />
      </label>
      <fieldset className="pila" style={{ gap: ".6rem", maxHeight: "20rem", overflowY: "auto" }}>
        <legend>Lezioni ed esercizi da inserire</legend>
        {lezioni.map((l) => (
          <label key={l.id} className="spunta">
            <input type="checkbox" name="lezioni" value={l.id} defaultChecked />
            <span>
              {l.titolo}
              <small>
                {l.modulo} · {l.tipo}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="campi">
        <label className="campo">
          <span>Versione</span>
          <select name="versione" defaultValue="1.2">
            <option value="1.2">SCORM 1.2 (la più compatibile)</option>
            <option value="2004">SCORM 2004</option>
          </select>
        </label>
        <label className="campo">
          <span>Soglia per superarlo (%)</span>
          <input type="number" name="soglia" min={0} max={100} defaultValue={70} required />
        </label>
      </div>
      <div className="azioni">
        <button type="submit" value="corso" aria-disabled={stato.inCorso ?? false}>
          Aggiungi a questo corso
        </button>
        <button type="submit" value="scarica" className="secondario" aria-disabled={stato.inCorso ?? false}>
          Scarica lo zip
        </button>
      </div>
      <div aria-live="polite">
        {stato.inCorso && <p className="nota">Preparo il pacchetto…</p>}
        {stato.ok && <p className="messaggio ok">{stato.ok}</p>}
        {stato.errore && <p className="messaggio errore">{stato.errore}</p>}
      </div>
    </form>
  );
}
