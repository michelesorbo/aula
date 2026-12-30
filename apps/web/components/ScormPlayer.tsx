"use client";

// Lettore SCORM. Due modi, scelti dal server (lib/origine-scorm.ts):
// - origine separata: il contenuto e l'API girano su un altro indirizzo, senza
//   sessione. Qui c'è solo la cornice. È il modo giusto per i pacchetti di terzi.
// - stessa origine: l'API (SCORM 1.2: window.API, 2004: window.API_1484_11) sta in
//   questa pagina e i commit vanno a /api/scorm/[tentativoId]/commit. Il codice
//   del pacchetto potrebbe chiamare le API di Aula con la sessione dell'allievo:
//   va bene solo per pacchetti fidati.
// Se la Regione lo prevede (CAL-03), ogni tanto si chiede all'allievo di
// confermare la presenza: la richiesta sta sempre in Aula, fuori dal contenuto.
import { useEffect, useRef, useState } from "react";
import VerificaPresenza, { type RichiestaAperta } from "@/components/VerificaPresenza";
import type { ImpostazioniVerifica, VersioneScorm } from "@/lib/dominio";

type Contenuto = {
  tentativoId: string;
  versione: VersioneScorm;
  urlAvvio: string;
  /** Dati con cui parte lo SCO, preparati dal server (cmiPerAvvio). */
  cmi: Record<string, unknown>;
};
type Props = {
  tentativoId: string;
  contenuto: Contenuto | { esterno: string };
  /** Conferma della presenza (CAL-03); null se la Regione non la prevede. */
  verifica: { impostazioni: ImpostazioniVerifica; aperta: RichiestaAperta | null; trascorsi: number } | null;
};

export default function ScormPlayer({ tentativoId, contenuto, verifica }: Props) {
  const [avviato, setAvviato] = useState(false);
  // Il primo resta: se la pagina si aggiorna, il contenuto aperto non deve ripartire.
  const [aperto] = useState(contenuto);
  return (
    <>
      {"esterno" in aperto ? <Esterno url={aperto.esterno} suAvvio={setAvviato} /> : <Interno {...aperto} suAvvio={setAvviato} />}
      {verifica && <VerificaPresenza tentativoId={tentativoId} impostazioni={verifica.impostazioni} aperta={verifica.aperta} trascorsi={verifica.trascorsi} attiva={avviato} />}
    </>
  );
}

type SuAvvio = { suAvvio: (avviato: boolean) => void };

/** Oltre questo tempo l'altro indirizzo si considera irraggiungibile: il browser non lo dice. */
const ATTESA_APERTURA_MS = 20_000;

function Esterno({ url, suAvvio }: { url: string } & SuAvvio) {
  const cornice = useRef<HTMLIFrameElement>(null);
  const [muto, setMuto] = useState(false);
  useEffect(() => {
    const origine = new URL(url).origin;
    const ascolta = (evento: MessageEvent<unknown>) => {
      if (evento.origin !== origine || evento.source !== cornice.current?.contentWindow) return;
      const tipo = (evento.data as { tipo?: unknown } | null)?.tipo;
      if (tipo === "aula:pronto") {
        clearTimeout(attesa);
        setMuto(false);
      }
      if (tipo === "aula:avviato") suAvvio(true);
    };
    const attesa = setTimeout(() => setMuto(true), ATTESA_APERTURA_MS);
    window.addEventListener("message", ascolta);
    // Il contenuto parte solo quando c'è chi ascolta: il messaggio di avvio non va perso.
    if (cornice.current) cornice.current.src = url;
    return () => {
      clearTimeout(attesa);
      window.removeEventListener("message", ascolta);
    };
  }, [url, suAvvio]);
  return (
    <>
      {muto && (
        <p className="messaggio avviso" role="alert">
          Il contenuto non si apre. Ricarica la pagina; se non basta avvisa la segreteria: l&apos;indirizzo {new URL(url).host} non risponde.
        </p>
      )}
      <iframe
        ref={cornice}
        title="Contenuto del corso"
        className="lettore-scorm"
        // allow-same-origin è l'origine dei contenuti, non quella di Aula. Senza
        // allow-top-navigation il contenuto non può portare via la pagina.
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
        referrerPolicy="no-referrer"
      />
    </>
  );
}

type FinestraScorm = Window & { API?: unknown; API_1484_11?: unknown };

function Interno({ tentativoId, versione, urlAvvio, cmi, suAvvio }: Contenuto & SuAvvio) {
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
    // La conferma della presenza conta il tempo da quando il server ha registrato l'avvio.
    const registraAvvio = () =>
      void fetch(`/api/scorm/${tentativoId}/avvio`, { method: "POST" })
        .catch(() => undefined)
        .finally(() => {
          if (attivo) suAvvio(true);
        });

    (async () => {
      if (versione === "1.2") {
        const { Scorm12API } = await import("scorm-again/scorm12");
        if (!attivo) return;
        const api = new Scorm12API(impostazioni);
        api.loadFromJSON(cmi);
        api.on("LMSInitialize", registraAvvio);
        finestra.API = api;
      } else {
        const { Scorm2004API } = await import("scorm-again/scorm2004");
        if (!attivo) return;
        const api = new Scorm2004API(impostazioni);
        api.loadFromJSON(cmi);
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
  }, [tentativoId, versione, cmi, suAvvio]);

  if (errore) return <p className="errore">Impossibile avviare il contenuto: {errore}</p>;
  if (!pronto) return <p>Caricamento del contenuto...</p>;
  return <iframe src={urlAvvio} title="Contenuto del corso" className="lettore-scorm" />;
}
