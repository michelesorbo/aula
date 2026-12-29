"use client";

import { useRouter } from "next/navigation";
import CaricaFile from "@/components/CaricaFile";

const LATO_MASSIMO = 1600;

/**
 * Rimpicciolisce la foto nel browser: il catalogo resta veloce e i dati nascosti
 * nel file, come la posizione in cui è stata scattata, non vengono pubblicati.
 */
async function prepara(file: File): Promise<File> {
  const immagine = await createImageBitmap(file).catch(() => null);
  if (!immagine) throw new Error("Questa immagine non si apre: usa un file JPG, PNG o WebP.");
  const scala = Math.min(1, LATO_MASSIMO / Math.max(immagine.width, immagine.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(immagine.width * scala));
  tela.height = Math.max(1, Math.round(immagine.height * scala));
  const disegno = tela.getContext("2d")!;
  disegno.fillStyle = "#fff";
  disegno.fillRect(0, 0, tela.width, tela.height);
  disegno.drawImage(immagine, 0, 0, tela.width, tela.height);
  immagine.close();
  const jpeg = await new Promise<Blob | null>((fatto) => tela.toBlob(fatto, "image/jpeg", 0.85));
  if (!jpeg) throw new Error("Non riesco a preparare l'immagine: provane un'altra.");
  return new File([jpeg], `${file.name.replace(/\.[^.]*$/, "") || "copertina"}.jpg`, { type: "image/jpeg" });
}

export default function CaricaCopertina({ corsoId, presente }: { corsoId: string; presente: boolean }) {
  const router = useRouter();
  return (
    <CaricaFile<{ id: string }>
      indirizzo={`/api/file?copertina=${encodeURIComponent(corsoId)}`}
      nome={presente ? "Cambia immagine" : "Scegli un'immagine"}
      accetta="image/jpeg,image/png,image/webp"
      aiuto="JPG, PNG o WebP, meglio se orizzontale e larga almeno 1200 pixel. È visibile a tutti nel catalogo: usa immagini di cui hai i diritti."
      prepara={prepara}
      fatto={() => router.refresh()}
    />
  );
}
