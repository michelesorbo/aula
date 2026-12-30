"use client";

// Modulo collegato a una Server Action: mostra l'esito, blocca il doppio invio
// e, in caso di errore, conserva quello che è stato scritto.
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Esito } from "@/lib/modulo";

type Props = {
  azione: (precedente: Esito, dati: FormData) => Promise<Esito>;
  invio: ReactNode;
  children?: ReactNode;
  /** Campi nascosti. */
  valori?: Record<string, string>;
  /** Chiede conferma prima dell'invio. */
  conferma?: string;
  stile?: string;
  /** Un solo pulsante, senza riquadro: il messaggio compare sotto. */
  compatto?: boolean;
  /** Svuota i campi dopo un invio riuscito. */
  svuota?: boolean;
};

export default function Modulo({ azione, invio, children, valori = {}, conferma, stile = "", compatto, svuota }: Props) {
  const [esito, invia, inCorso] = useActionState(azione, null);
  const modulo = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (svuota && esito?.ok) modulo.current?.reset();
  }, [svuota, esito]);

  function gestisci(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (inCorso) return;
    if (conferma && !window.confirm(conferma)) return;
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  return (
    <form ref={modulo} action={invia} onSubmit={gestisci} className={compatto ? "" : "modulo"}>
      {Object.entries(valori).map(([nome, valore]) => (
        <input key={nome} type="hidden" name={nome} value={valore} />
      ))}
      {children}
      <div>
        <button type="submit" className={stile} aria-disabled={inCorso}>
          {inCorso ? "Attendi…" : invio}
        </button>
      </div>
      <div aria-live="polite">
        {esito?.ok && <p className="messaggio ok">{esito.ok}</p>}
        {esito?.errore && <p className="messaggio errore">{esito.errore}</p>}
        {esito?.link && <Copia testo={esito.link} />}
      </div>
    </form>
  );
}

export function Copia({ testo }: { testo: string }) {
  const [copiato, setCopiato] = useState(false);
  return (
    <div className="copia">
      <input readOnly value={testo} aria-label="Link da copiare" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="secondario" onClick={() => void navigator.clipboard.writeText(testo).then(() => setCopiato(true))}>
        {copiato ? "Copiato" : "Copia"}
      </button>
    </div>
  );
}
