// Pagine visibili anche senza accesso: chi è dentro ha già il menu dell'app.
import Link from "next/link";
import type { ReactNode } from "react";

export default function CornicePubblica({ dentro, torna, registrazione, children }: { dentro: boolean; torna: string; registrazione: boolean; children: ReactNode }) {
  if (dentro) return children;
  const dopo = `?torna=${encodeURIComponent(torna)}`;
  return (
    <div className="pubblica">
      <header className="testata-pubblica">
        <Link href="/catalogo" className="marchio">
          <span aria-hidden="true">A</span>Aula
        </Link>
        <div className="azioni">
          <Link className="pulsante secondario piccolo" href={`/accesso${dopo}`}>
            Accedi
          </Link>
          {registrazione && (
            <Link className="pulsante piccolo" href={`/registrazione${dopo}`}>
              Crea un account
            </Link>
          )}
        </div>
      </header>
      {children}
    </div>
  );
}
