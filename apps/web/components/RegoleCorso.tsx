"use client";

// Regole del corso legate alla sicurezza sul lavoro. Con la prima spunta accesa le
// altre due si vedono accese e ferme: le decide il server (`regoleSicurezza`).
import { useEffect, useRef, useState } from "react";
import { Spunta } from "@/components/Pagina";
import type { DatiCorso } from "@/lib/dominio";

type Regole = Pick<DatiCorso, "sicurezza_lavoro" | "verifica_con_frequenza" | "presa_visione" | "modalita">;

export default function RegoleCorso({ iniziali }: { iniziali: Regole }) {
  const [regole, setRegole] = useState({ sicurezza: iniziali.sicurezza_lavoro, modalita: iniziali.modalita as string });
  const riquadro = useRef<HTMLDivElement>(null);

  // La modalità si sceglie in un altro punto dello stesso modulo.
  useEffect(() => {
    const modulo = riquadro.current?.closest("form");
    if (!modulo) return;
    const leggi = () => {
      const dati = new FormData(modulo);
      setRegole({ sicurezza: dati.has("sicurezza_lavoro"), modalita: String(dati.get("modalita")) });
    };
    modulo.addEventListener("change", leggi);
    return () => modulo.removeEventListener("change", leggi);
  }, []);

  const conScheda = regole.sicurezza && (regole.modalita === "e-learning" || regole.modalita === "mista");
  return (
    <div ref={riquadro} className="pila">
      <Spunta
        nome="sicurezza_lavoro"
        attiva={iniziali.sicurezza_lavoro}
        testo="Corso sulla sicurezza sul lavoro"
        aiuto="Segue l'Accordo Stato-Regioni 59/CSR: frequenza minima di almeno il 90% e regole qui sotto sempre attive."
      />
      <Spunta
        key={`frequenza-${regole.sicurezza}`}
        nome="verifica_con_frequenza"
        attiva={iniziali.verifica_con_frequenza}
        fissa={regole.sicurezza}
        testo="Verifica finale solo con la frequenza minima"
        aiuto="Senza la frequenza richiesta l'allievo non può iniziarla. Nei corsi sulla sicurezza è sempre attiva."
      />
      <Spunta
        key={`scheda-${conScheda}`}
        nome="presa_visione"
        attiva={iniziali.presa_visione}
        fissa={conScheda}
        testo="Chiedi la presa visione della scheda del corso"
        aiuto="L'allievo conferma di aver letto e di accettare la scheda. Nei corsi sulla sicurezza con una parte online è sempre attiva, e le lezioni si aprono dopo la conferma."
      />
    </div>
  );
}
