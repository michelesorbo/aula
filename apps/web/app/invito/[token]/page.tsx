import type { Metadata } from "next";
import Link from "next/link";
import Modulo from "@/components/Modulo";
import { Campo } from "@/components/Pagina";
import { getDb, leggiInvito } from "@/lib/dominio";
import { impostaPassword } from "./azioni";

// Il token è nell'indirizzo: non deve uscire verso altri siti né finire nei motori di ricerca.
export const metadata: Metadata = { title: "Scegli la password", referrer: "no-referrer", robots: { index: false } };

export default async function Invito({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const utente = await leggiInvito(token, await getDb());
  return (
    <div className="pubblica">
      <p className="marchio">
        <span aria-hidden="true">A</span>Aula
      </p>
      <div className="scheda stretta">
        {utente ? (
          <>
            <h1>Ciao {utente.nome}</h1>
            <p className="sottotitolo">Scegli la password per entrare in Aula. Questo link funziona una volta sola.</p>
            <br />
            <Modulo azione={impostaPassword} invio="Salva ed entra" valori={{ token }}>
              <Campo nome="Nuova password" aiuto="Almeno 12 caratteri. Una frase che ricordi va benissimo.">
                <input type="password" name="password" autoComplete="new-password" minLength={12} required />
              </Campo>
              <Campo nome="Ripeti la password">
                <input type="password" name="ripetuta" autoComplete="new-password" required />
              </Campo>
            </Modulo>
          </>
        ) : (
          <>
            <h1>Link non valido</h1>
            <p>Il link è scaduto o è già stato usato. Chiedine uno nuovo alla segreteria.</p>
            <p>
              <Link href="/accesso">Vai all&apos;accesso</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
