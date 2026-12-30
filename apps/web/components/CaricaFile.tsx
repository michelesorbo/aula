"use client";

import { useState } from "react";

/** Invia un file come corpo della richiesta e restituisce la risposta JSON. */
export async function inviaFile<T>(indirizzo: string, file: File): Promise<T> {
  const risposta = await fetch(indirizzo, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-Nome-File": encodeURIComponent(file.name) },
    body: file,
  });
  const dati = (await risposta.json().catch(() => ({}))) as T & { errore?: string };
  if (!risposta.ok) throw new Error(dati.errore ?? "Caricamento non riuscito. Riprova.");
  return dati;
}

type Props<T> = {
  indirizzo: string;
  nome: string;
  accetta: string;
  aiuto?: string;
  /** Trasforma il file prima dell'invio, ad esempio rimpicciolisce un'immagine. */
  prepara?: (file: File) => Promise<File>;
  fatto: (dati: T, file: File) => void;
};

export default function CaricaFile<T>({ indirizzo, nome, accetta, aiuto, prepara, fatto }: Props<T>) {
  const [stato, setStato] = useState<"fermo" | "invio" | string>("fermo");
  return (
    <label className="campo">
      <span>{nome}</span>
      <input
        type="file"
        accept={accetta}
        aria-disabled={stato === "invio"}
        onClick={(e) => stato === "invio" && e.preventDefault()}
        onChange={async (e) => {
          const campo = e.currentTarget;
          const file = campo.files?.[0];
          if (!file) return;
          setStato("invio");
          try {
            fatto(await inviaFile<T>(indirizzo, prepara ? await prepara(file) : file), file);
            setStato("fermo");
          } catch (errore) {
            setStato(errore instanceof Error ? errore.message : "Caricamento non riuscito.");
          }
          campo.value = "";
        }}
      />
      {aiuto && <small>{aiuto}</small>}
      <span aria-live="polite">
        {stato === "invio" && <span className="nota">Carico il file…</span>}
        {stato !== "fermo" && stato !== "invio" && <span className="messaggio errore">{stato}</span>}
      </span>
    </label>
  );
}
