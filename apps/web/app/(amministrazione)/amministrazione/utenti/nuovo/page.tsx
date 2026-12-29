import type { Metadata } from "next";
import Link from "next/link";
import Modulo from "@/components/Modulo";
import { Titolo } from "@/components/Pagina";
import { RUOLI } from "@/lib/dominio";
import { NOMI_RUOLO } from "@/lib/formato";
import { richiediRuolo, type Ruolo } from "@/lib/sessione";
import { nuovoUtente } from "../../azioni";
import CampiUtente from "../../CampiUtente";

export const metadata: Metadata = { title: "Nuovo utente" };

const COSA_FA: Record<Ruolo, string> = {
  allievo: "Segue i corsi a cui è iscritto.",
  docente: "Progetta corsi, gestisce le proprie edizioni, valuta.",
  amministratore: "Vede e gestisce tutto, utenti compresi.",
  ispettore: "Vede registri, fascicoli e attestati. Non modifica nulla.",
};

export default async function NuovoUtente({ searchParams }: { searchParams: Promise<{ ruolo?: string }> }) {
  await richiediRuolo("amministratore");
  const richiesto = (await searchParams).ruolo as Ruolo;
  const ruolo = RUOLI.includes(richiesto) ? richiesto : "allievo";
  return (
    <>
      <Titolo titolo="Nuovo utente" sotto={COSA_FA[ruolo]} briciole={[["Utenti", "/amministrazione/utenti"]]} />
      <nav className="linguette" aria-label="Ruolo">
        {RUOLI.map((r) => (
          <Link key={r} href={`/amministrazione/utenti/nuovo?ruolo=${r}`} aria-current={r === ruolo ? "page" : undefined}>
            {NOMI_RUOLO[r]}
          </Link>
        ))}
      </nav>
      <div className="scheda">
        <Modulo key={ruolo} azione={nuovoUtente} invio="Crea utente" valori={{ ruolo }}>
          <CampiUtente ruolo={ruolo} />
        </Modulo>
      </div>
    </>
  );
}
