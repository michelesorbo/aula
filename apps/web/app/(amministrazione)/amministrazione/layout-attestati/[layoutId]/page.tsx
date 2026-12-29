import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EditorLayout from "@/components/EditorLayout";
import { Titolo } from "@/components/Pagina";
import { richiediLayoutModificabile } from "@/lib/permessi";

export const metadata: Metadata = { title: "Layout dell'attestato" };

export default async function LayoutPiattaforma({ params }: { params: Promise<{ layoutId: string }> }) {
  const { layout } = await richiediLayoutModificabile((await params).layoutId);
  if (layout.corso_id !== null) notFound();
  return (
    <>
      <Titolo titolo={layout.nome} sotto="Layout della piattaforma" briciole={[["Layout degli attestati", "/amministrazione/layout-attestati"]]} />
      <EditorLayout layoutId={layout.id} corsoId={null} nomeIniziale={layout.nome} iniziale={layout.disegno} inUso={layout.predefinito || layout.corsi > 0} />
    </>
  );
}
