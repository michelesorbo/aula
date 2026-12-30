import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PulsanteStampa from "@/components/PulsanteStampa";
import SchedaCorso from "@/components/SchedaCorso";
import { getDb, schedaCorso } from "@/lib/dominio";
import { richiediEdizione } from "@/lib/permessi";
import Intestazione from "../Intestazione";

export async function generateMetadata({ params }: { params: Promise<{ edizioneId: string }> }): Promise<Metadata> {
  return { title: `Scheda del corso ${(await params).edizioneId}` };
}

// La scheda come la legge l'allievo: per controllarla prima di avviare la classe e
// stamparla per il fascicolo del corso.
export default async function SchedaEdizione({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione } = await richiediEdizione((await params).edizioneId);
  const scheda = await schedaCorso(edizione.id, await getDb());
  if (!scheda) notFound();
  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo}>
        <PulsanteStampa />
      </Intestazione>
      <div className="pila">
        <SchedaCorso scheda={scheda} />
      </div>
    </>
  );
}
