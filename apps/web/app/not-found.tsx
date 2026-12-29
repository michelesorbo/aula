import Link from "next/link";
import { Vuoto } from "@/components/Pagina";

export default function NonTrovato() {
  return (
    <div className="pubblica">
      <Vuoto
        titolo="Pagina non trovata"
        azione={
          <Link className="pulsante" href="/pannello">
            Torna al pannello
          </Link>
        }
      >
        L&apos;indirizzo non esiste o non hai i permessi per vederlo.
      </Vuoto>
    </div>
  );
}
