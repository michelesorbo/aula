import type { Avviso, OrePreviste } from "@/lib/dominio";
import { minuti } from "@/lib/formato";

/** Ore previste in presenza e a distanza, con gli avvisi sulle quote della regione. */
export default function QuoteFad({ previste, avvisi }: { previste: OrePreviste; avvisi: readonly Avviso[] }) {
  return (
    <>
      <p className="nota">
        Previste: in presenza {minuti(previste.presenza)} · in videoconferenza {minuti(previste.sincrona)} · online asincrone {minuti(previste.asincrona)}.
      </p>
      {avvisi.length > 0 && (
        <ul className="avvisi">
          {avvisi.map((v, i) => (
            <li key={i}>
              <strong>{v.requisito}</strong> {v.messaggio}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
