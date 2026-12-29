import type { Metadata } from "next";
import Link from "next/link";
import Calendario from "@/components/Calendario";
import Modulo from "@/components/Modulo";
import { Vuoto } from "@/components/Pagina";
import { sessioniInCalendario } from "@/lib/letture";
import { richiediEdizione } from "@/lib/permessi";
import { nuovaSessione } from "../../azioni";
import Intestazione from "../Intestazione";
import CampiSessione from "./CampiSessione";

export const metadata: Metadata = { title: "Calendario" };

export default async function CalendarioEdizione({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione, gestisce } = await richiediEdizione((await params).edizioneId);
  const sessioni = await sessioniInCalendario(sessione, { edizioneId: edizione.id });
  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo} />
      <div className="pila">
        {sessioni.length === 0 && <Vuoto titolo="Nessuna lezione in calendario" />}
        {sessioni.length > 0 && (
          <Calendario
            sessioni={sessioni}
            azioni={(s) => (
              <Link className="pulsante secondario piccolo" href={`/edizioni/${edizione.id}/calendario/${s.id}`}>
                {gestisce ? "Gestisci" : "Presenze"}
                <span className="solo-lettori">: {s.titolo}</span>
              </Link>
            )}
          />
        )}
        {gestisce && edizione.stato !== "conclusa" && (
          <details className="apribile" open={sessioni.length === 0}>
            <summary>Aggiungi una lezione in calendario</summary>
            <div>
              <Modulo azione={nuovaSessione} invio="Aggiungi lezione" valori={{ edizioneId: edizione.id }} svuota>
                <CampiSessione />
              </Modulo>
            </div>
          </details>
        )}
      </div>
    </>
  );
}
