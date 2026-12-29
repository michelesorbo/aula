import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EditorLayout from "@/components/EditorLayout";
import { Titolo } from "@/components/Pagina";
import { richiediCorsoModificabile, richiediLayoutModificabile } from "@/lib/permessi";

export const metadata: Metadata = { title: "Layout dell'attestato" };

export default async function LayoutCorso({ params }: { params: Promise<{ corsoId: string; layoutId: string }> }) {
  const { corsoId, layoutId } = await params;
  const { corso } = await richiediCorsoModificabile(corsoId);
  const { layout } = await richiediLayoutModificabile(layoutId);
  if (layout.corso_id !== corso.id) notFound();
  return (
    <>
      <Titolo titolo={layout.nome} sotto={`Layout personalizzato di ${corso.titolo}`} briciole={[["Corsi", "/progettazione"], [corso.titolo, `/progettazione/${corso.id}`], ["Attestato", `/progettazione/${corso.id}/attestato`]]} />
      <EditorLayout layoutId={layout.id} corsoId={corso.id} nomeIniziale={layout.nome} iniziale={layout.disegno} inUso={layout.corsi > 0} />
    </>
  );
}
