import type { Metadata } from "next";
import { copertina } from "@/components/Copertina";
import Modulo from "@/components/Modulo";
import { richiediCorsoModificabile } from "@/lib/permessi";
import { modificaCorso, togliCopertina } from "../../azioni";
import CampiCorso from "../../CampiCorso";
import Intestazione from "../Intestazione";
import CaricaCopertina from "./CaricaCopertina";

export const metadata: Metadata = { title: "Impostazioni del corso" };

export default async function ImpostazioniCorso({ params }: { params: Promise<{ corsoId: string }> }) {
  const { corso } = await richiediCorsoModificabile((await params).corsoId);
  return (
    <>
      <Intestazione corso={corso} />
      <section className="scheda">
        <h2>Immagine di copertina</h2>
        <div className={`modifica-copertina tema-${corso.tema}`}>
          <div {...copertina(corso.copertina_id)}>
            <strong>{corso.titolo}</strong>
          </div>
          <div className="pila">
            <CaricaCopertina corsoId={corso.id} presente={corso.copertina_id !== null} />
            {corso.copertina_id && <Modulo azione={togliCopertina} compatto stile="secondario piccolo" invio="Togli immagine" valori={{ corsoId: corso.id }} conferma="Togliere l'immagine? Si vedrà il colore del corso." />}
          </div>
        </div>
      </section>
      <br />
      <div className="scheda">
        <Modulo azione={modificaCorso} invio="Salva corso" valori={{ corsoId: corso.id }}>
          <CampiCorso corso={corso} />
        </Modulo>
      </div>
    </>
  );
}
