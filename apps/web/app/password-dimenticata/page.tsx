import type { Metadata } from "next";
import Link from "next/link";
import Modulo from "@/components/Modulo";
import { Campo } from "@/components/Pagina";
import { getDb, leggiImpostazioni, postaAttiva } from "@/lib/dominio";
import { chiediLink } from "./azioni";

export const metadata: Metadata = { title: "Password dimenticata" };

export default async function PasswordDimenticata() {
  const { ente } = await leggiImpostazioni(await getDb());
  return (
    <div className="pubblica">
      <p className="marchio">
        <span aria-hidden="true">A</span>Aula
      </p>
      <div className="scheda stretta">
        <h1>Password dimenticata</h1>
        {postaAttiva() ? (
          <>
            <p className="sottotitolo">Scrivi l&apos;email del tuo account: ti mandiamo un link per scegliere una nuova password. Vale anche per il primo accesso.</p>
            <br />
            <Modulo azione={chiediLink} invio="Mandami il link">
              <Campo nome="Email">
                <input type="email" name="email" autoComplete="username" maxLength={200} required />
              </Campo>
            </Modulo>
          </>
        ) : (
          <p>Chiedi un link alla segreteria{ente.email && `: ${ente.email}`}.</p>
        )}
        <p>
          <Link href="/accesso">Torna all&apos;accesso</Link>
        </p>
      </div>
    </div>
  );
}
