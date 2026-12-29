"use client";

// Misura il tempo di studio: un segnale all'apertura e poi uno al minuto, solo
// con la pagina visibile. Dove la Regione lo chiede, la pagina domanda ogni
// tanto conferma della presenza; senza risposta il tempo smette di contare.
import { useEffect, useRef, useState } from "react";
import ConfermaPresenza from "@/components/ConfermaPresenza";

const OGNI_SECONDI = 60;

type Props = {
  lezioneId: string;
  /** Secondi di studio tra una richiesta di conferma e l'altra; null se la Regione non la chiede. */
  confermaOgni: number | null;
  /** Secondi già passati sulla lezione dall'ultima conferma, nelle visite precedenti. */
  trascorsi: number;
};

export default function SegnaleStudio({ lezioneId, confermaOgni, trascorsi }: Props) {
  const [chiede, setChiede] = useState(false);
  const inAttesa = useRef(false);
  const secondi = useRef(trascorsi);

  const segnala = (tipo: "avvio" | "attivita" | "presenza") =>
    fetch(`/api/lezioni/${lezioneId}/segnale`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo }), keepalive: true }).catch(() => undefined);

  useEffect(() => {
    void segnala("avvio");
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible" || inAttesa.current) return;
      void segnala("attivita");
      secondi.current += OGNI_SECONDI;
      if (confermaOgni !== null && secondi.current >= confermaOgni) {
        secondi.current = 0;
        inAttesa.current = true;
        setChiede(true);
      }
    }, OGNI_SECONDI * 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `segnala` dipende solo da lezioneId
  }, [lezioneId, confermaOgni]);

  if (!chiede) return null;
  function continua() {
    inAttesa.current = false;
    setChiede(false);
    void segnala("presenza");
  }
  return (
    <ConfermaPresenza titolo="Stai ancora studiando?" pulsante="Sì, continuo" conferma={continua}>
      <p>Conferma per continuare a contare il tempo di studio. Lo chiede la Regione per la formazione a distanza.</p>
    </ConfermaPresenza>
  );
}
