// Esercizio consegnato, domanda per domanda. Lo leggono l'allievo e chi valuta.
import type { ReactNode } from "react";
import { rispostaInTesto, soluzione } from "@/lib/didattica";
import type { TentativoQuiz } from "@/lib/dominio";

export default function Revisione({ tentativo, soluzioni, campi }: { tentativo: TentativoQuiz; soluzioni: boolean; campi?: (domandaId: string) => ReactNode }) {
  return (
    <div className="pila">
      {tentativo.domande.map((d, i) => {
        const correzione = tentativo.correzioni[d.id];
        const quota = correzione?.quota ?? null;
        const aperta = d.tipo === "aperta";
        return (
          <section key={d.id} className="domanda-quiz">
            <p className="nota" style={{ margin: 0 }}>
              Domanda {i + 1}
              {(soluzioni || aperta) && (quota === null ? " · da correggere" : ` · ${Math.round(quota * d.punti * 100) / 100} su ${d.punti} ${d.punti === 1 ? "punto" : "punti"}`)}
            </p>
            <p style={{ fontWeight: 600, whiteSpace: "pre-wrap" }}>{d.testo}</p>
            <div className={`opzione ${!soluzioni || quota === null ? "" : quota === 1 ? "giusta" : quota === 0 ? "sbagliata" : ""}`} style={{ cursor: "default", display: "block" }}>
              <span className="nota">Risposta{soluzioni && quota !== null && !aperta && (quota === 1 ? " giusta" : quota === 0 ? " sbagliata" : " giusta in parte")}</span>
              <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{rispostaInTesto(d, tentativo.risposte[d.id])}</div>
            </div>
            {soluzioni && quota !== 1 && soluzione(d) && (
              <p>
                <span className="nota">{aperta ? "Cosa doveva contenere: " : "Risposta giusta: "}</span>
                {soluzione(d)}
              </p>
            )}
            {soluzioni && d.spiegazione && <p className="messaggio info" style={{ marginTop: ".5rem" }}>{d.spiegazione}</p>}
            {correzione?.commento && !campi && (
              <p className="messaggio info" style={{ whiteSpace: "pre-wrap", marginTop: ".5rem" }}>
                <strong>Commento del docente:</strong> {correzione.commento}
              </p>
            )}
            {aperta && campi?.(d.id)}
          </section>
        );
      })}
    </div>
  );
}
