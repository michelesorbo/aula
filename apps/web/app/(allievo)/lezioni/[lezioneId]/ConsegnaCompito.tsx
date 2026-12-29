"use client";

import { useState } from "react";
import CaricaFile from "@/components/CaricaFile";
import Modulo from "@/components/Modulo";
import { consegna } from "../../azioni";

export default function ConsegnaCompito({ lezioneId }: { lezioneId: string }) {
  const [file, setFile] = useState<{ id: string; nome: string } | null>(null);
  return (
    <Modulo azione={consegna} invio="Consegna il compito" valori={{ lezioneId, fileId: file?.id ?? "" }} conferma="Consegnare il compito? Dopo non potrai cambiarlo, a meno che il docente non lo chieda.">
      <label className="campo">
        <span>La tua risposta</span>
        <textarea name="testo" rows={8} maxLength={20_000} />
      </label>
      {file ? (
        <p className="nota" style={{ margin: 0 }}>
          Allegato: <strong>{file.nome}</strong>{" "}
          <button type="button" className="sottile piccolo" onClick={() => setFile(null)}>
            Togli
          </button>
        </p>
      ) : (
        <CaricaFile<{ id: string; nome: string }>
          indirizzo={`/api/file?lezione=${lezioneId}`}
          nome="Allega un file"
          accetta=".pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.txt,.csv,.zip,.png,.jpg,.jpeg"
          aiuto="Facoltativo, fino a 20 MB."
          fatto={setFile}
        />
      )}
    </Modulo>
  );
}
