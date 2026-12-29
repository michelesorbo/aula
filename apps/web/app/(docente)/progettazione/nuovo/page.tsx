import type { Metadata } from "next";
import Modulo from "@/components/Modulo";
import { Titolo } from "@/components/Pagina";
import { richiediRuolo } from "@/lib/sessione";
import { nuovoCorso } from "../azioni";
import CampiCorso from "../CampiCorso";

export const metadata: Metadata = { title: "Nuovo corso" };

export default async function NuovoCorso() {
  await richiediRuolo("docente", "amministratore");
  return (
    <>
      <Titolo titolo="Nuovo corso" sotto="Nasce in bozza: lo pubblichi quando è pronto." briciole={[["Corsi", "/progettazione"]]} />
      <div className="scheda">
        <Modulo azione={nuovoCorso} invio="Crea e aggiungi le lezioni">
          <CampiCorso breve />
        </Modulo>
      </div>
    </>
  );
}
