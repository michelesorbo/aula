"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import CaricaFile from "@/components/CaricaFile";

export default function CaricaPacchetto({ corsoId }: { corsoId: string }) {
  const router = useRouter();
  const [caricato, setCaricato] = useState("");
  return (
    <>
      <CaricaFile<unknown>
        indirizzo={`/api/scorm/importa?corso=${encodeURIComponent(corsoId)}`}
        nome="File zip del pacchetto"
        accetta=".zip,application/zip"
        aiuto="SCORM 1.2 o 2004, fino a 200 MB."
        fatto={(_dati, file) => {
          setCaricato(file.name);
          router.refresh();
        }}
      />
      {caricato && <p className="messaggio ok">{caricato} è pronto: lo trovi nell&apos;elenco dei pacchetti.</p>}
    </>
  );
}
