"use client";

// Misura il tempo di studio: un segnale all'apertura e poi uno al minuto, solo
// con la pagina visibile. Dove la Regione lo chiede, ogni 15 minuti la pagina
// chiede conferma della presenza; senza risposta il tempo smette di contare.
import { useEffect, useRef, useState } from "react";

const OGNI_MS = 60_000;
const CONFERMA_OGNI = 15;

export default function SegnaleStudio({ lezioneId, conferma }: { lezioneId: string; conferma: boolean }) {
  const [chiede, setChiede] = useState(false);
  const inAttesa = useRef(false);
  const finestra = useRef<HTMLDialogElement>(null);

  const segnala = (tipo: "avvio" | "attivita" | "presenza") =>
    fetch(`/api/lezioni/${lezioneId}/segnale`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo }), keepalive: true }).catch(() => undefined);

  useEffect(() => {
    let minuti = 0;
    void segnala("avvio");
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible" || inAttesa.current) return;
      void segnala("attivita");
      minuti++;
      if (conferma && minuti % CONFERMA_OGNI === 0) {
        inAttesa.current = true;
        setChiede(true);
      }
    }, OGNI_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `segnala` dipende solo da lezioneId
  }, [lezioneId, conferma]);

  useEffect(() => {
    if (chiede) finestra.current?.showModal();
  }, [chiede]);

  if (!chiede) return null;
  function continua() {
    finestra.current?.close();
    inAttesa.current = false;
    setChiede(false);
    void segnala("presenza");
  }
  return (
    <dialog ref={finestra} aria-labelledby="titolo-presenza" onCancel={(e) => e.preventDefault()}>
      <h2 id="titolo-presenza">Stai ancora studiando?</h2>
      <p>Conferma per continuare a contare il tempo di studio. Lo chiede la Regione per la formazione a distanza.</p>
      <button type="button" autoFocus onClick={continua}>
        Sì, continuo
      </button>
    </dialog>
  );
}
