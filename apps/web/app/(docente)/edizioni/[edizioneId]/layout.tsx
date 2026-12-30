import type { Metadata } from "next";
import type { ReactNode } from "react";
import { trovaEdizione } from "@/lib/permessi";
import { leggiSessione } from "@/lib/sessione";

/** Aggiunge corso e codice dell'edizione al titolo delle sue pagine: con più schede aperte si distinguono anche solo ascoltandole. */
export async function generateMetadata({ params }: { params: Promise<{ edizioneId: string }> }): Promise<Metadata> {
  const sessione = await leggiSessione();
  const edizione = sessione && (await trovaEdizione(sessione, (await params).edizioneId));
  return edizione ? { title: { template: `%s · ${edizione.corso} ${edizione.id} · Aula`, default: `${edizione.corso} ${edizione.id}` } } : {};
}

export default function LayoutEdizione({ children }: { children: ReactNode }) {
  return children;
}
