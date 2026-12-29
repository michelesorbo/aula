import Link from "next/link";
import Icona from "@/components/Icona";
import { Stato } from "@/components/Pagina";
import { dataIso, giornoEsteso, ora } from "@/lib/formato";
import { ingressoAperto, type SessioneLive } from "@/lib/letture";

/** Elenco delle lezioni in calendario, con piattaforma e accesso indicati per ciascuna (PIE-06). */
export default function Calendario({ sessioni, azioni }: { sessioni: SessioneLive[]; azioni?: (s: SessioneLive) => React.ReactNode }) {
  return (
    <ul className="elenco">
      {sessioni.map((s) => {
        const aperto = ingressoAperto(s);
        return (
          <li key={s.id}>
            <span className={`tipo tema-${s.tema}`}>
              <Icona nome={s.modalita === "presenza" ? "aula" : "video"} />
            </span>
            <span className="principale">
              <strong>{s.titolo}</strong>
              <small>
                {giornoEsteso(s.inizio_previsto)}
                {dataIso(s.inizio_previsto).slice(0, 4) !== dataIso(new Date()).slice(0, 4) && ` ${dataIso(s.inizio_previsto).slice(0, 4)}`}, {ora(s.inizio_previsto)}–{ora(s.fine_prevista)} · {s.corso}
              </small>
              <small>
                {s.modalita === "presenza" ? `In presenza${s.luogo ? `: ${s.luogo}` : ""}` : `Videoconferenza su ${s.piattaforma || "piattaforma da indicare"}`}
                {s.modalita === "videoconferenza" && s.link_accesso && !s.chiusa_il && (
                  <>
                    {" · "}
                    <a href={s.link_accesso} target="_blank" rel="noopener noreferrer">
                      link di accesso
                    </a>
                  </>
                )}
              </small>
            </span>
            {s.chiusa_il ? (
              <Stato stato="conclusa" testo="Conclusa" />
            ) : aperto ? (
              <Link className="pulsante piccolo" href={`/live/${s.id}`} prefetch={false} target="_blank">
                Entra in aula
              </Link>
            ) : s.fine_prevista < new Date() ? (
              <Stato stato="da_valutare" testo="Da chiudere" />
            ) : (
              <Stato stato="pianificata" testo="In programma" />
            )}
            {azioni?.(s)}
          </li>
        );
      })}
    </ul>
  );
}
