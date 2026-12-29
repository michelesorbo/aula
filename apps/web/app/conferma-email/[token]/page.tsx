import type { Metadata } from "next";
import Link from "next/link";
import Modulo from "@/components/Modulo";
import { conferma } from "./azioni";

// Il token è nell'indirizzo: non deve uscire verso altri siti né finire nei motori di ricerca.
export const metadata: Metadata = { title: "Conferma l'indirizzo", referrer: "no-referrer", robots: { index: false } };

/**
 * La conferma avviene premendo il pulsante, non aprendo la pagina: molti servizi
 * di posta aprono da soli i link per controllarli.
 */
export default async function ConfermaIndirizzo({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="pubblica">
      <p className="marchio">
        <span aria-hidden="true">A</span>Aula
      </p>
      <div className="scheda stretta">
        <h1>Conferma il tuo indirizzo</h1>
        <p className="sottotitolo">Premi il pulsante per confermare che l&apos;indirizzo email del tuo account è tuo.</p>
        <br />
        <Modulo azione={conferma} invio="Conferma l'indirizzo" valori={{ token }} />
        <p>
          <Link href="/pannello">Vai ad Aula</Link>
        </p>
      </div>
    </div>
  );
}
