import type { Metadata } from "next";
import Icona from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { Titolo, Vuoto } from "@/components/Pagina";
import { getDb } from "@/lib/dominio";
import { dataOra } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";
import { apriNotifica, segnaLette } from "./azioni";

export const metadata: Metadata = { title: "Notifiche" };

export default async function Notifiche() {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
  const db = await getDb();
  const notifiche = await db.query<{ id: string; titolo: string; testo: string; link: string | null; creata_il: Date; letta_il: Date | null }>(
    "SELECT id::text, titolo, testo, link, creata_il, letta_il FROM notifiche WHERE utente_id = $1 ORDER BY creata_il DESC, id DESC LIMIT 100",
    [sessione.id],
  );
  return (
    <>
      <Titolo titolo="Notifiche">
        {notifiche.some((n) => !n.letta_il) && <Modulo azione={segnaLette} invio="Segna tutte come lette" stile="secondario" compatto />}
      </Titolo>
      {notifiche.length === 0 ? (
        <Vuoto titolo="Nessuna notifica">Qui arrivano avvisi, correzioni e risposte.</Vuoto>
      ) : (
        <ul className="elenco">
          {notifiche.map((n) => (
            <li key={n.id}>
              <span className={`tipo ${n.letta_il ? "bloccata" : ""}`}>
                <Icona nome="campana" />
              </span>
              <span className="principale">
                <strong>{n.titolo}</strong>
                <small>
                  {n.testo && `${n.testo} · `}
                  {dataOra(n.creata_il)}
                </small>
              </span>
              {!n.letta_il && <span className="etichetta">Nuova</span>}
              {n.link && (
                <form action={apriNotifica}>
                  <button type="submit" name="id" value={n.id} className="secondario piccolo">
                    Apri
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
