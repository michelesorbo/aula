"use client";

// Finestra "ci sei ancora?" (CAL-03), comune alle lezioni di Aula e agli SCORM.
// Blocca il resto della pagina finché l'allievo non conferma: Esc non la chiude,
// e se il browser la chiude comunque si riapre.
import { useEffect, useRef, type ReactNode } from "react";

type Props = { titolo: string; pulsante: string; conferma: () => void; attesa?: boolean; errore?: string | null; children: ReactNode };

export default function ConfermaPresenza({ titolo, pulsante, conferma, attesa = false, errore = null, children }: Props) {
  const finestra = useRef<HTMLDialogElement>(null);
  const apri = () => {
    if (finestra.current && !finestra.current.open) finestra.current.showModal();
  };
  useEffect(apri, []);
  return (
    <dialog ref={finestra} aria-labelledby="titolo-presenza" onCancel={(e) => e.preventDefault()} onClose={apri}>
      <h2 id="titolo-presenza">{titolo}</h2>
      {children}
      <button type="button" autoFocus onClick={conferma} disabled={attesa}>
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
