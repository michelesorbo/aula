import type { Metadata } from "next";
import Link from "next/link";
import Icona from "@/components/Icona";
import { Stato, Titolo, Vuoto } from "@/components/Pagina";
import { getDb } from "@/lib/dominio";
import { data } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Attestati" };

export default async function Attestati() {
  const sessione = await richiediRuolo("allievo");
  const db = await getDb();
  const attestati = await db.query<{ id: string; titolo: string; emesso_il: Date; revocato_il: Date | null }>(
    "SELECT id, dati->'corso'->>'titolo' AS titolo, emesso_il, revocato_il FROM attestati WHERE allievo_id = $1 ORDER BY emesso_il DESC",
    [sessione.id],
  );
  return (
    <>
      <Titolo titolo="I miei attestati" sotto="Li puoi stampare o salvare in PDF. Chiunque può verificarli con il codice stampato in fondo." />
      {attestati.length === 0 ? (
        <Vuoto titolo="Ancora nessun attestato">Nella pagina di ogni corso vedi cosa ti manca per ottenerlo.</Vuoto>
      ) : (
        <ul className="elenco">
          {attestati.map((a) => (
            <li key={a.id}>
              <span className="tipo">
                <Icona nome="attestato" />
              </span>
              <span className="principale">
                <Link href={`/attestati/${a.id}`}>{a.titolo}</Link>
                <small>
                  {a.id} · {data(a.emesso_il)}
                </small>
              </span>
              {a.revocato_il && <Stato stato="revocato" testo="Revocato" />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
