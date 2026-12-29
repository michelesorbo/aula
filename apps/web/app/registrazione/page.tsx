import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo, Spunta } from "@/components/Pagina";
import { getDb, leggiImpostazioni } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";
import { ritornoSicuro } from "@/lib/vendite";
import { registrati } from "./azioni";

export const metadata: Metadata = { title: "Crea un account" };

export default async function Registrazione({ searchParams }: { searchParams: Promise<{ torna?: string }> }) {
  const torna = ritornoSicuro((await searchParams).torna);
  if (await leggiSessione()) redirect(torna || "/pannello");
  const { ente, privacy, condizioni, vendite } = await leggiImpostazioni(await getDb());
  const accesso = `/accesso${torna && `?torna=${encodeURIComponent(torna)}`}`;
  return (
    <div className="pubblica">
      <Link href="/catalogo" className="marchio">
        <span aria-hidden="true">A</span>Aula
      </Link>
      <div className="scheda stretta" style={{ marginTop: "1.75rem" }}>
        {vendite.registrazioneAperta ? (
          <>
            <h1>Crea un account</h1>
            <p className="sottotitolo">
              Ti serve per iscriverti ai corsi di {ente.nome}. Ne hai già uno? <Link href={accesso}>Accedi</Link>
            </p>
            <br />
            <Modulo azione={registrati} invio="Crea account" valori={{ torna }}>
              <Campo nome="Nome e cognome" aiuto="Come deve comparire sull'attestato.">
                <input name="nome" autoComplete="name" maxLength={120} required />
              </Campo>
              <Campo nome="Email">
                <input type="email" name="email" autoComplete="username" maxLength={200} required />
              </Campo>
              <Campo nome="Password" aiuto="Almeno 12 caratteri. Una frase che ricordi va benissimo.">
                <input type="password" name="password" autoComplete="new-password" minLength={12} required />
              </Campo>
              <Campo nome="Ripeti la password">
                <input type="password" name="ripetuta" autoComplete="new-password" required />
              </Campo>
              <details className="apribile">
                <summary>Informativa sulla privacy</summary>
                <p style={{ whiteSpace: "pre-wrap" }}>{privacy.testo}</p>
              </details>
              <details className="apribile">
                <summary>Condizioni d&apos;uso</summary>
                <p style={{ whiteSpace: "pre-wrap" }}>{condizioni.testo}</p>
              </details>
              <Spunta nome="privacy" testo="Ho letto l'informativa sulla privacy" />
              <Spunta nome="condizioni" testo="Accetto le condizioni d'uso" />
            </Modulo>
          </>
        ) : (
          <>
            <h1>Registrazione non attiva</h1>
            <p>Gli account li crea la segreteria{ente.email && `: scrivi a ${ente.email}`}.</p>
            <p>
              <Link href={accesso}>Vai all&apos;accesso</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
