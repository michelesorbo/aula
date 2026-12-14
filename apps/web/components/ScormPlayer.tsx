"use client";

// Lettore SCORM: espone l'API (SCORM 1.2: window.API, 2004: window.API_1484_11)
// con scorm-again e carica lo SCO in un iframe della stessa origine.
// I commit vanno a /api/scorm/[tentativoId]/commit.
//
// Limite noto: lo SCO gira nella stessa origine della piattaforma, quindi il suo
// codice potrebbe chiamare le API di Aula con la sessione dell'allievo. Per
// pacchetti di fornitori non fidati servirebbe un'origine separata con
// scorm-again/cross-frame-api.
import { useEffect, useState } from "react";

type Props = {
  tentativoId: string;
  versione: "1.2" | "2004";
  urlAvvio: string;
  cmiIniziale: Record<string, unknown>;
  allievo: { id: string; nome: string };
};

type FinestraScorm = Window & { API?: unknown; API_1484_11?: unknown };
type Oggetto = Record<string, unknown>;

const oggetto = (v: unknown): Oggetto => (v !== null && typeof v === "object" && !Array.isArray(v) ? { ...(v as Oggetto) } : {});

export default function ScormPlayer({ tentativoId, versione, urlAvvio, cmiIniziale, allievo }: Props) {
  const [pronto, setPronto] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    let attivo = true;
    const finestra = window as FinestraScorm;
    const impostazioni = {
      lmsCommitUrl: `/api/scorm/${tentativoId}/commit`,
      autocommit: true,
      autocommitSeconds: 30,
      dataCommitFormat: "json" as const,
      logLevel: 4 as const,
    };
    const registraAvvio = () => void fetch(`/api/scorm/${tentativoId}/avvio`, { method: "POST" });
    const cmi = oggetto(cmiIniziale);
    const riprende = typeof cmi.suspend_data === "string" && cmi.suspend_data !== "";

    (async () => {
      if (versione === "1.2") {
        const { Scorm12API } = await import("scorm-again/scorm12");
        if (!attivo) return;
        const api = new Scorm12API(impostazioni);
        const core = oggetto(cmi.core);
        delete core.session_time; // vale per la singola sessione: non si ricarica
        api.loadFromJSON({ ...cmi, core: { ...core, student_id: allievo.id, student_name: allievo.nome, entry: riprende ? "resume" : "ab-initio" } });
        api.on("LMSInitialize", registraAvvio);
        finestra.API = api;
      } else {
        const { Scorm2004API } = await import("scorm-again/scorm2004");
        if (!attivo) return;
        const api = new Scorm2004API(impostazioni);
        delete cmi.session_time;
        api.loadFromJSON({ ...cmi, learner_id: allievo.id, learner_name: allievo.nome, entry: riprende ? "resume" : "ab-initio" });
        api.on("Initialize", registraAvvio);
        finestra.API_1484_11 = api;
      }
      setPronto(true);
    })().catch((e: unknown) => {
      if (attivo) setErrore(e instanceof Error ? e.message : String(e));
    });

    return () => {
      attivo = false;
      delete finestra.API;
      delete finestra.API_1484_11;
    };
  }, [tentativoId, versione, cmiIniziale, allievo.id, allievo.nome]);

  if (errore) return <p className="errore">Impossibile avviare il contenuto: {errore}</p>;
  if (!pronto) return <p>Caricamento del contenuto...</p>;
  return <iframe src={urlAvvio} title="Contenuto del corso" className="lettore-scorm" />;
}
