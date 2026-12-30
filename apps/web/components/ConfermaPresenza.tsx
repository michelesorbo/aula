"use client";

// Finestra "ci sei ancora?" (CAL-03), comune alle lezioni di Aula e agli SCORM.
// Blocca il resto della pagina finché l'allievo non conferma: Esc non la chiude,
// e se il browser la chiude comunque si riapre. Alla fine il fuoco torna dov'era:
// chi legge con la tastiera o uno screen reader non deve ricominciare dall'inizio.
import { useEffect, useRef, type ReactNode } from "react";

type Props = { titolo: string; pulsante: string; conferma: () => void; attesa?: boolean; errore?: string | null; children: ReactNode };

export default function ConfermaPresenza({ titolo, pulsante, conferma, attesa = false, errore = null, children }: Props) {
  const finestra = useRef<HTMLDialogElement>(null);
  const apri = () => {
    if (finestra.current && !finestra.current.open) finestra.current.showModal();
  };
  const prima = useRef<Element | null>(null);
  useEffect(() => {
    prima.current ??= document.activeElement;
    apri();
    return () => {
      if (prima.current instanceof HTMLElement && prima.current.isConnected) prima.current.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={finestra} aria-labelledby="titolo-presenza" aria-describedby="testo-presenza" onCancel={(e) => e.preventDefault()} onClose={apri}>
      <h2 id="titolo-presenza">{titolo}</h2>
      <div id="testo-presenza">{children}</div>
      <button type="button" autoFocus onClick={() => !attesa && conferma()} aria-disabled={attesa}>
        {pulsante}
      </button>
      {errore && (
        <p className="messaggio errore" role="status">
          {errore}
        </p>
      )}
    </dialog>
  );
}
