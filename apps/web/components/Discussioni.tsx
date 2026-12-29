import Link from "next/link";
import Icona from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Campo, Stato } from "@/components/Pagina";
import { apriDiscussione } from "@/app/discussioni/azioni";
import { dataOra } from "@/lib/formato";
import type { Discussione } from "@/lib/letture";

export function ElencoDiscussioni({ discussioni, conCorso }: { discussioni: Discussione[]; conCorso?: boolean }) {
  return (
    <ul className="elenco">
      {discussioni.map((d) => (
        <li key={d.id}>
          <span className={`tipo ${d.chiusa ? "bloccata" : ""}`}>
            <Icona nome="messaggio" />
          </span>
          <span className="principale">
            <Link href={`/discussioni/${d.id}`}>{d.titolo}</Link>
            <small>
              {d.autore} · {d.messaggi} {d.messaggi === 1 ? "messaggio" : "messaggi"} · {dataOra(d.aggiornata_il)}
              {conCorso && ` · ${d.corso}`}
            </small>
          </span>
          {d.chiusa ? (
            <Stato stato="conclusa" testo="Chiusa" />
          ) : (
            d.tipo === "assistenza" && (d.ultimo_da_staff ? <Stato stato="attiva" testo="Risposta ricevuta" /> : <Stato stato="da_valutare" testo="In attesa di risposta" />)
          )}
        </li>
      ))}
    </ul>
  );
}

export function NuovaDiscussione({ tipo, edizioni }: { tipo: "forum" | "assistenza"; edizioni: Array<{ id: string; corso: string }> }) {
  return (
    <details className="apribile">
      <summary>{tipo === "forum" ? "Apri una discussione" : "Scrivi una richiesta"}</summary>
      <div>
        <Modulo azione={apriDiscussione} invio="Invia" valori={edizioni.length === 1 ? { tipo, edizioneId: edizioni[0]!.id } : { tipo }}>
          {edizioni.length > 1 && (
            <Campo nome="Corso">
              <select name="edizioneId" required>
                {edizioni.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.corso} ({e.id})
                  </option>
                ))}
              </select>
            </Campo>
          )}
          <Campo nome="Argomento">
            <input name="titolo" maxLength={200} required />
          </Campo>
          <Campo nome="Messaggio" aiuto={tipo === "assistenza" ? "Lo leggono solo il docente e la segreteria." : "Lo legge tutta la classe."}>
            <textarea name="testo" maxLength={5000} required />
          </Campo>
        </Modulo>
      </div>
    </details>
  );
}
