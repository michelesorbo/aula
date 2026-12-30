"use client";

// Conferma periodica della presenza sopra il contenuto SCORM (CAL-03). DGR
// Calabria 133/2022, All. 2, art. 4 c. 2 lett. d: la richiesta blocca il tempo
// finché l'allievo non ci clicca sopra.
//
// Gli eventi vanno a /api/scorm/[tentativoId]/presenza: il server registra con
// il suo orologio e decide scadenze e ritardi. Il conto per la richiesta
// successiva parte quando il server ha registrato l'avvio o la conferma.
import { useEffect, useRef, useState } from "react";
import ConfermaPresenza from "@/components/ConfermaPresenza";
import type { AzioneVerifica, ImpostazioniVerifica } from "@/lib/dominio";

type Risposta = { esito?: string; secondiRimanenti?: number };
const SCADUTA = "La sessione è scaduta: accedi di nuovo e riapri il contenuto. Intanto il tempo non si conta.";
type Fase = { nome: "attesa" } | { nome: "aperta"; rimanentiMs: number; scaduta: boolean; entro: string } | { nome: "spenta" };

/** Richiesta rimasta senza conferma, per esempio prima di ricaricare la pagina. */
export type RichiestaAperta = { secondiRimanenti: number; mancataRegistrata: boolean };

type Props = {
  tentativoId: string;
  impostazioni: ImpostazioniVerifica;
  aperta: RichiestaAperta | null;
  /** Secondi già passati sul contenuto dall'ultima conferma, nelle visite precedenti. */
  trascorsi: number;
  /** Vero quando il server ha registrato l'avvio del contenuto. */
  attiva: boolean;
};

async function invia(tentativoId: string, azione: AzioneVerifica): Promise<Risposta | null> {
  try {
    const risposta = await fetch(`/api/scorm/${tentativoId}/presenza`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ azione }),
    });
    return (await risposta.json()) as Risposta;
  } catch {
    return null;
  }
}

function durata(secondi: number): string {
  const s = Math.max(0, Math.ceil(secondi));
  if (s >= 60 && s % 60 === 0) return s === 60 ? "1 minuto" : `${s / 60} minuti`;
  return s === 1 ? "1 secondo" : `${s} secondi`;
}

const apri = (secondiRimanenti: number, scaduta = false): Fase => ({
  nome: "aperta",
  rimanentiMs: Math.max(0, secondiRimanenti * 1000),
  scaduta,
  entro: durata(secondiRimanenti),
});

export default function VerificaPresenza({ tentativoId, impostazioni, aperta, trascorsi, attiva }: Props) {
  const [fase, setFase] = useState<Fase>(() => (aperta ? apri(aperta.secondiRimanenti, aperta.mancataRegistrata) : { nome: "attesa" }));
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const { ogniSecondi, rispostaEntroSecondi } = impostazioni;
  // Il server non sa che la richiesta è comparsa: va detto prima di confermare.
  const daRegistrare = useRef(false);
  // Alla prima richiesta si tolgono i secondi delle visite precedenti.
  const giaPassati = useRef(trascorsi);

  // In attesa: dopo `ogniSecondi` dall'avvio o dall'ultima conferma compare la richiesta.
  useEffect(() => {
    if (!attiva || fase.nome !== "attesa") return;
    let attivo = true;
    const timer = setTimeout(async () => {
      const r = await invia(tentativoId, "mostrata");
      if (!attivo) return;
      if (r?.esito === "non_prevista") return setFase({ nome: "spenta" });
      giaPassati.current = 0;
      // Se il server non risponde la richiesta compare lo stesso: il clic riprova a registrarla.
      daRegistrare.current = r?.esito !== "mostrata";
      if (r?.esito === "non_autenticato") setErrore(SCADUTA);
      setFase(apri(typeof r?.secondiRimanenti === "number" ? r.secondiRimanenti : rispostaEntroSecondi));
    }, Math.max(0, ogniSecondi - giaPassati.current) * 1000);
    return () => {
      attivo = false;
      clearTimeout(timer);
    };
  }, [attiva, fase, tentativoId, ogniSecondi, rispostaEntroSecondi]);

  // Aperta: senza clic in tempo si registra la mancata risposta. La richiesta
  // resta aperta e il tempo resta fermo fino al clic.
  useEffect(() => {
    if (fase.nome !== "aperta" || fase.scaduta) return;
    let attivo = true;
    // Un secondo di margine: il server misura da quando ha registrato la comparsa.
    const timer = setTimeout(async () => {
      const r = await invia(tentativoId, "mancata");
      if (!attivo) return;
      if (r?.esito === "non_scaduta" && typeof r.secondiRimanenti === "number") setFase(apri(r.secondiRimanenti));
      else setFase((f) => (f.nome === "aperta" ? { ...f, scaduta: true } : f));
    }, fase.rimanentiMs + 1000);
    return () => {
      attivo = false;
      clearTimeout(timer);
    };
  }, [fase, tentativoId]);

  if (fase.nome !== "aperta") return null;
  async function conferma() {
    setAttesa(true);
    setErrore(null);
    let r: Risposta | null = null;
    if (daRegistrare.current) {
      r = await invia(tentativoId, "mostrata");
      daRegistrare.current = r?.esito !== "mostrata";
    }
    if (!daRegistrare.current) r = await invia(tentativoId, "confermata");
    setAttesa(false);
    // "nessuna_aperta": confermata da un'altra scheda.
    if (r?.esito === "confermata" || r?.esito === "nessuna_aperta") setFase({ nome: "attesa" });
    else setErrore(r?.esito === "non_autenticato" ? SCADUTA : "Conferma non registrata: controlla la connessione e riprova.");
  }
  return (
    <ConfermaPresenza titolo="Sei ancora qui?" pulsante="Sono presente" conferma={() => void conferma()} attesa={attesa} errore={errore}>
      <p>
        {fase.scaduta || fase.rimanentiMs === 0
          ? "Non hai confermato in tempo. Il tempo di studio è fermo da quando è comparso questo avviso: riparte quando confermi."
          : `Conferma entro ${fase.entro}. Finché non confermi il tempo di studio è fermo.`}
      </p>
      <p className="nota">Lo chiede la Regione per la formazione a distanza.</p>
    </ConfermaPresenza>
  );
}
