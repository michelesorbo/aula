"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import Icona, { type NomeIcona } from "@/components/Icona";
import { iniziali, NOMI_RUOLO } from "@/lib/formato";

/** `dock`: la voce sta anche nella barra dei telefoni, con il nome `breve` se c'è. */
export type Voce = { testo: string; indirizzo: string; icona: NomeIcona; contatore?: number; breve?: string; dock?: boolean };

// Oltre queste voci la testata non basta: le altre vanno sotto "Altro".
const VOCI_IN_TESTATA = 7;
const VOCI_NEL_DOCK = 3;

function Contatore({ quanti }: { quanti?: number }) {
  if (!quanti) return null;
  return (
    <span className="contatore">
      {quanti}
      <span className="solo-lettori"> da vedere</span>
    </span>
  );
}

/**
 * Menu dell'app. Schermi larghi: testata in alto. Telefoni: tre voci in un dock
 * in basso e tutte le altre in un pannello che si apre da "Menu".
 */
export default function Navigazione({ voci, nome, ruolo, uscita }: { voci: Voce[]; nome: string; ruolo: string; uscita: ReactNode }) {
  const percorso = usePathname();
  const pannello = useRef<HTMLDialogElement>(null);
  const altro = useRef<HTMLDetailsElement>(null);

  const attiva = voci
    .filter((v) => percorso === v.indirizzo || percorso.startsWith(`${v.indirizzo}/`))
    .sort((a, b) => b.indirizzo.length - a.indirizzo.length)[0];
  const corrente = (v: Voce) => (v === attiva ? "page" : undefined);

  const notifiche = voci.find((v) => v.indirizzo === "/notifiche");
  const menu = voci.filter((v) => v !== notifiche);
  const inTestata = menu.length > VOCI_IN_TESTATA ? menu.slice(0, VOCI_IN_TESTATA - 1) : menu;
  const sottoAltro = menu.slice(inTestata.length);
  const nelDock = menu.filter((v) => v.dock).slice(0, VOCI_NEL_DOCK);

  // Cambiando pagina il pannello dei telefoni si richiude.
  useEffect(() => pannello.current?.close(), [percorso]);

  // "Altro" si richiude con un clic fuori o con Esc, come un menu a tendina.
  useEffect(() => {
    const fuori = (e: PointerEvent) => {
      if (altro.current?.open && !altro.current.contains(e.target as Node)) altro.current.open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && altro.current?.open) altro.current.open = false;
    };
    document.addEventListener("pointerdown", fuori);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fuori);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  // Un clic su una voce (anche quella della pagina aperta) o sullo sfondo chiude il pannello.
  const chiudiPannello = (e: MouseEvent<HTMLDialogElement>) => {
    const bersaglio = e.target as HTMLElement;
    if (bersaglio === e.currentTarget || bersaglio.closest("a")) e.currentTarget.close();
  };

  const voce = (v: Voce) => (
    <li key={v.indirizzo}>
      <Link href={v.indirizzo} aria-current={corrente(v)}>
        <Icona nome={v.icona} />
        {v.testo}
        <Contatore quanti={v.contatore} />
      </Link>
    </li>
  );

  return (
    <>
      <header className="testata non-stampare">
        <div>
          <Link href="/pannello" className="marchio">
            <span aria-hidden="true">A</span>Aula
          </Link>
          <nav className="menu-alto" aria-label="Menu principale">
            <ul>
              {inTestata.map((v) => (
                <li key={v.indirizzo}>
                  <Link href={v.indirizzo} aria-current={corrente(v)}>
                    {v.testo}
                    <Contatore quanti={v.contatore} />
                  </Link>
                </li>
              ))}
              {sottoAltro.length > 0 && (
                <li>
                  <details className="altro" ref={altro} key={percorso}>
                    <summary className={attiva && sottoAltro.includes(attiva) ? "attiva" : undefined}>
                      Altro
                      <Contatore quanti={sottoAltro.reduce((somma, v) => somma + (v.contatore ?? 0), 0)} />
                      <Icona nome="giu" />
                    </summary>
                    <ul>{sottoAltro.map(voce)}</ul>
                  </details>
                </li>
              )}
            </ul>
          </nav>
          <div className="strumenti">
            {notifiche && (
              <Link
                href={notifiche.indirizzo}
                className="tondo"
                aria-current={corrente(notifiche)}
                aria-label={notifiche.contatore ? `Notifiche, ${notifiche.contatore} da leggere` : "Notifiche"}
              >
                <Icona nome="campana" />
                {!!notifiche.contatore && (
                  <span className="contatore" aria-hidden="true">
                    {notifiche.contatore}
                  </span>
                )}
              </Link>
            )}
            <Link href="/profilo" className="profilo">
              <span className="faccia" aria-hidden="true">
                {iniziali(nome)}
              </span>
              {/* Sugli schermi stretti nome e ruolo non si vedono: il link si chiama comunque così. */}
              <span className="solo-lettori">
                Profilo di {nome}, {NOMI_RUOLO[ruolo]}
              </span>
              <span aria-hidden="true">
                {nome}
                <small>{NOMI_RUOLO[ruolo]}</small>
              </span>
            </Link>
            {uscita}
          </div>
        </div>
      </header>

      <nav className="dock non-stampare" aria-label="Menu rapido">
        {nelDock.map((v) => (
          <Link key={v.indirizzo} href={v.indirizzo} aria-current={corrente(v)}>
            <Icona nome={v.icona} />
            {v.breve ?? v.testo}
            <Contatore quanti={v.contatore} />
          </Link>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => pannello.current?.showModal()}>
          <Icona nome="menu" />
          Menu
        </button>
      </nav>

      <dialog ref={pannello} className="menu-completo" aria-labelledby="titolo-menu" onClick={chiudiPannello}>
        <header>
          <h2 id="titolo-menu">Menu</h2>
          <button type="button" className="sottile solo-icona" aria-label="Chiudi il menu" onClick={() => pannello.current?.close()}>
            <Icona nome="chiudi" />
          </button>
        </header>
        <nav aria-label="Tutte le voci">
          <ul>{voci.map(voce)}</ul>
        </nav>
        <div className="persona">
          <Link href="/profilo">
            <span className="faccia" aria-hidden="true">
              {iniziali(nome)}
            </span>
            <span>
              {nome}
              <small>{NOMI_RUOLO[ruolo]}</small>
            </span>
          </Link>
          {uscita}
        </div>
      </dialog>
    </>
  );
}
