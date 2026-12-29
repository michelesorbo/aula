import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Spunta, Titolo } from "@/components/Pagina";
import { getDb, leggiImpostazioni } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";
import { accetta } from "./azioni";

export const metadata: Metadata = { title: "Prima di iniziare" };

export default async function Consensi() {
  if (!(await leggiSessione())) redirect("/accesso");
  const { ente, privacy, condizioni } = await leggiImpostazioni(await getDb());
  return (
    <>
      <Titolo titolo="Prima di iniziare" sotto={`${ente.nome} ti chiede di leggere questi due documenti. Conserviamo la data e la versione che hai accettato.`} />
      <div className="pila">
        <section className="scheda">
          <h2>Informativa sulla privacy</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{privacy.testo}</p>
        </section>
        <section className="scheda">
          <h2>Condizioni d&apos;uso</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{condizioni.testo}</p>
        </section>
        <Modulo azione={accetta} invio="Conferma ed entra">
          <Spunta nome="privacy" testo="Ho letto l'informativa sulla privacy" />
          <Spunta nome="condizioni" testo="Accetto le condizioni d'uso" />
        </Modulo>
      </div>
    </>
  );
}
