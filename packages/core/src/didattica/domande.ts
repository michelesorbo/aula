// Domande degli esercizi: forma, controlli, correzione, inserimento da testo.
// Questo file gira anche nel browser (editor): niente import da Node.
import { nuovoId } from "./blocchi.ts";

type Voce = { id: string; testo: string };
export type DatiDomanda =
  | { tipo: "scelta_singola" | "scelta_multipla"; dati: { opzioni: Voce[]; corrette: string[] } }
  | { tipo: "vero_falso"; dati: { corretta: boolean } }
  | { tipo: "completamento"; dati: { accettate: string[] } }
  | { tipo: "abbinamento"; dati: { coppie: Array<{ id: string; idDestra: string; sinistra: string; destra: string }> } }
  | { tipo: "ordinamento"; dati: { elementi: Voce[] } }
  | { tipo: "numerica"; dati: { valore: number; tolleranza: number } }
  | { tipo: "aperta"; dati: { traccia: string } };
export type TipoDomanda = DatiDomanda["tipo"];
export type Domanda = { id: string; testo: string; spiegazione: string; punti: number } & DatiDomanda;

export const TIPI_DOMANDA: Record<TipoDomanda, { nome: string; aiuto: string }> = {
  scelta_singola: { nome: "Scelta singola", aiuto: "Una sola risposta corretta" },
  scelta_multipla: { nome: "Scelta multipla", aiuto: "Più risposte corrette" },
  vero_falso: { nome: "Vero o falso", aiuto: "Un'affermazione da valutare" },
  completamento: { nome: "Completamento", aiuto: "L'allievo scrive la parola mancante" },
  abbinamento: { nome: "Abbinamento", aiuto: "Collegare gli elementi di due colonne" },
  ordinamento: { nome: "Ordinamento", aiuto: "Mettere i passaggi in ordine" },
  numerica: { nome: "Numerica", aiuto: "Un numero, con tolleranza" },
  aperta: { nome: "Risposta aperta", aiuto: "La corregge il docente" },
};

/** Domanda senza soluzioni: l'unica forma che può arrivare al browser prima dell'invio. */
export type DomandaPubblica = {
  id: string;
  tipo: TipoDomanda;
  testo: string;
  punti: number;
  opzioni?: Voce[];
  sinistra?: Voce[];
  destra?: Voce[];
};

export function domandaVuota(tipo: TipoDomanda): Domanda {
  const base = { id: globalThis.crypto.randomUUID(), testo: "", spiegazione: "", punti: 1 };
  const voce = (): Voce => ({ id: nuovoId(), testo: "" });
  switch (tipo) {
    case "scelta_singola":
    case "scelta_multipla": {
      const opzioni = [voce(), voce(), voce()];
      return { ...base, tipo, dati: { opzioni, corrette: [opzioni[0]!.id] } };
    }
    case "vero_falso":
      return { ...base, tipo, dati: { corretta: true } };
    case "completamento":
      return { ...base, tipo, dati: { accettate: [""] } };
    case "abbinamento":
      return { ...base, tipo, dati: { coppie: [0, 1, 2].map(() => ({ id: nuovoId(), idDestra: nuovoId(), sinistra: "", destra: "" })) } };
    case "ordinamento":
      return { ...base, tipo, dati: { elementi: [voce(), voce(), voce()] } };
    case "numerica":
      return { ...base, tipo, dati: { valore: 0, tolleranza: 0 } };
    case "aperta":
      return { ...base, tipo, dati: { traccia: "" } };
  }
}

// --- Validazione -----------------------------------------------------------------

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const testo = (v: unknown, massimo = 2000) => (typeof v === "string" ? v.trim().slice(0, massimo) : "");
const id = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,40}$/i.test(v) ? v : nuovoId());
const lista = (v: unknown, massimo = 20) => (Array.isArray(v) ? v.slice(0, massimo) : []) as Array<Record<string, unknown>>;

/** Controlla una domanda ricevuta dal browser. Lancia con un messaggio per il docente. */
export function validaDomanda(valore: unknown, numero = 1): Domanda {
  const v = (valore ?? {}) as Record<string, unknown>;
  const d = (v["dati"] ?? {}) as Record<string, unknown>;
  const errore = (messaggio: string) => new Error(`Domanda ${numero}: ${messaggio}`);
  const punti = Number(v["punti"]);
  const base = {
    id: typeof v["id"] === "string" && FORMATO_UUID.test(v["id"]) ? v["id"] : globalThis.crypto.randomUUID(),
    testo: testo(v["testo"]),
    spiegazione: testo(v["spiegazione"]),
    punti: Number.isFinite(punti) && punti > 0 && punti <= 100 ? punti : 1,
  };
  if (!base.testo) throw errore("manca il testo.");
  switch (v["tipo"]) {
    case "scelta_singola":
    case "scelta_multipla": {
      const opzioni = lista(d["opzioni"]).map((o) => ({ id: id(o?.["id"]), testo: testo(o?.["testo"], 500) })).filter((o) => o.testo);
      const corrette = (Array.isArray(d["corrette"]) ? d["corrette"] : []).filter((c): c is string => opzioni.some((o) => o.id === c));
      if (opzioni.length < 2) throw errore("servono almeno due risposte.");
      if (corrette.length === 0) throw errore("indica la risposta corretta.");
      if (v["tipo"] === "scelta_singola" && corrette.length > 1) throw errore("una sola risposta può essere corretta.");
      return { ...base, tipo: v["tipo"], dati: { opzioni, corrette } };
    }
    case "vero_falso":
      return { ...base, tipo: "vero_falso", dati: { corretta: d["corretta"] === true } };
    case "completamento": {
      const accettate = (Array.isArray(d["accettate"]) ? d["accettate"] : []).map((a) => testo(a, 200)).filter(Boolean).slice(0, 20);
      if (accettate.length === 0) throw errore("scrivi almeno una risposta accettata.");
      return { ...base, tipo: "completamento", dati: { accettate } };
    }
    case "abbinamento": {
      const coppie = lista(d["coppie"])
        .map((c) => ({ id: id(c?.["id"]), idDestra: id(c?.["idDestra"]), sinistra: testo(c?.["sinistra"], 300), destra: testo(c?.["destra"], 300) }))
        .filter((c) => c.sinistra && c.destra);
      if (coppie.length < 2) throw errore("servono almeno due coppie complete.");
      return { ...base, tipo: "abbinamento", dati: { coppie } };
    }
    case "ordinamento": {
      const elementi = lista(d["elementi"]).map((e) => ({ id: id(e?.["id"]), testo: testo(e?.["testo"], 300) })).filter((e) => e.testo);
      if (elementi.length < 2) throw errore("servono almeno due elementi.");
      return { ...base, tipo: "ordinamento", dati: { elementi } };
    }
    case "numerica": {
      const valoreNumerico = Number(d["valore"]);
      const tolleranza = Number(d["tolleranza"]);
      if (!Number.isFinite(valoreNumerico)) throw errore("scrivi il numero corretto.");
      return { ...base, tipo: "numerica", dati: { valore: valoreNumerico, tolleranza: Number.isFinite(tolleranza) ? Math.abs(tolleranza) : 0 } };
    }
    case "aperta":
      return { ...base, tipo: "aperta", dati: { traccia: testo(d["traccia"]) } };
    default:
      throw errore("tipo non riconosciuto.");
  }
}

// --- Presentazione e correzione ---------------------------------------------------

export function mescola<T>(voci: readonly T[]): T[] {
  const copia = [...voci];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = globalThis.crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
    [copia[i], copia[j]] = [copia[j]!, copia[i]!];
  }
  return copia;
}

export function domandaPubblica(d: Domanda): DomandaPubblica {
  const base = { id: d.id, tipo: d.tipo, testo: d.testo, punti: d.punti };
  switch (d.tipo) {
    case "scelta_singola":
    case "scelta_multipla":
      return { ...base, opzioni: d.dati.opzioni };
    case "ordinamento": {
      // Ordine stabile tra una lettura e l'altra, ma diverso da quello corretto.
      const opzioni = [...d.dati.elementi].sort((a, b) => a.id.localeCompare(b.id));
      return { ...base, opzioni: opzioni.every((o, i) => o.id === d.dati.elementi[i]!.id) ? opzioni.reverse() : opzioni };
    }
    case "abbinamento":
      return {
        ...base,
        sinistra: d.dati.coppie.map((c) => ({ id: c.id, testo: c.sinistra })),
        destra: d.dati.coppie.map((c) => ({ id: c.idDestra, testo: c.destra })).sort((a, b) => a.id.localeCompare(b.id)),
      };
    default:
      return base;
  }
}

export type Risposta = string | string[] | boolean | Record<string, string> | null;

const semplice = (v: string) => v.trim().replace(/\s+/g, " ").replace(/[’`]/g, "'").toLocaleLowerCase("it");
const stringhe = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Quota di punti ottenuta, da 0 a 1. `null` se la deve correggere una persona. */
export function correggi(d: Domanda, risposta: unknown): number | null {
  switch (d.tipo) {
    case "scelta_singola":
      return typeof risposta === "string" && d.dati.corrette[0] === risposta ? 1 : 0;
    case "scelta_multipla": {
      const date = new Set(stringhe(risposta));
      const giuste = d.dati.corrette.filter((c) => date.has(c)).length;
      // Ogni scelta sbagliata toglie quanto vale una giusta: selezionare tutto non paga.
      return Math.max(0, (giuste - (date.size - giuste)) / d.dati.corrette.length);
    }
    case "vero_falso":
      return risposta === d.dati.corretta ? 1 : 0;
    case "completamento":
      return typeof risposta === "string" && d.dati.accettate.some((a) => semplice(a) === semplice(risposta)) ? 1 : 0;
    case "abbinamento": {
      const date = (risposta !== null && typeof risposta === "object" && !Array.isArray(risposta) ? risposta : {}) as Record<string, unknown>;
      return d.dati.coppie.filter((c) => date[c.id] === c.idDestra).length / d.dati.coppie.length;
    }
    case "ordinamento": {
      const date = stringhe(risposta);
      return d.dati.elementi.filter((e, i) => date[i] === e.id).length / d.dati.elementi.length;
    }
    case "numerica": {
      const numero = typeof risposta === "string" && risposta.trim() !== "" ? Number(risposta.trim().replace(",", ".")) : NaN;
      return Number.isFinite(numero) && Math.abs(numero - d.dati.valore) <= d.dati.tolleranza + 1e-9 ? 1 : 0;
    }
    case "aperta":
      return typeof risposta === "string" && risposta.trim() ? null : 0;
  }
}

/** Soluzione in parole, da mostrare dopo l'invio. */
export function soluzione(d: Domanda): string {
  switch (d.tipo) {
    case "scelta_singola":
    case "scelta_multipla":
      return d.dati.opzioni.filter((o) => d.dati.corrette.includes(o.id)).map((o) => o.testo).join("; ");
    case "vero_falso":
      return d.dati.corretta ? "Vero" : "Falso";
    case "completamento":
      return d.dati.accettate.join(" oppure ");
    case "abbinamento":
      return d.dati.coppie.map((c) => `${c.sinistra} → ${c.destra}`).join("; ");
    case "ordinamento":
      return d.dati.elementi.map((e, i) => `${i + 1}. ${e.testo}`).join("  ");
    case "numerica":
      return `${d.dati.valore}${d.dati.tolleranza ? ` (± ${d.dati.tolleranza})` : ""}`;
    case "aperta":
      return d.dati.traccia;
  }
}

/** Risposta dell'allievo in parole, per la revisione e la correzione. */
export function rispostaInTesto(d: Domanda, risposta: unknown): string {
  const nomi = new Map<string, string>();
  if (d.tipo === "scelta_singola" || d.tipo === "scelta_multipla") for (const o of d.dati.opzioni) nomi.set(o.id, o.testo);
  if (d.tipo === "ordinamento") for (const e of d.dati.elementi) nomi.set(e.id, e.testo);
  if (d.tipo === "abbinamento") for (const c of d.dati.coppie) nomi.set(c.idDestra, c.destra);
  if (d.tipo === "abbinamento") {
    const date = (risposta ?? {}) as Record<string, string>;
    return d.dati.coppie.map((c) => `${c.sinistra} → ${nomi.get(date[c.id] ?? "") ?? "—"}`).join("; ");
  }
  if (Array.isArray(risposta)) return stringhe(risposta).map((r) => nomi.get(r) ?? "").filter(Boolean).join("; ") || "—";
  if (typeof risposta === "boolean") return risposta ? "Vero" : "Falso";
  return typeof risposta === "string" && risposta !== "" ? (nomi.get(risposta) ?? risposta) : "—";
}

/** Controlli consigliati per una verifica finale (ASR-04). Avvisi, non blocchi. */
export function avvisiVerificaFinale(quiz: { soglia: number; domande_estratte: number | null }, domande: readonly Domanda[]): string[] {
  const avvisi: string[] = [];
  const proposte = Math.min(quiz.domande_estratte ?? domande.length, domande.length);
  if (proposte < 30) avvisi.push(`${proposte} domande proposte: per i corsi sulla sicurezza ne servono almeno 30 (10 negli aggiornamenti).`);
  if (domande.some((d) => (d.tipo === "scelta_singola" || d.tipo === "scelta_multipla") && d.dati.opzioni.length < 3)) {
    avvisi.push("Alcune domande hanno meno di tre alternative.");
  }
  if (quiz.soglia < 70) avvisi.push("Soglia sotto il 70%.");
  if (new Set(domande.map((d) => d.punti)).size > 1) avvisi.push("Le domande valgono punti diversi: per i corsi sulla sicurezza il 70% si conta sulle domande, non sui punti.");
  return avvisi;
}

// --- Inserimento rapido da testo ----------------------------------------------------

export const ESEMPIO_TESTO_DOMANDE = `Dove conviene conservare le password?
* In un gestore di password
- In un file sul desktop
- Su un post-it

Quali sono fattori di autenticazione?
* Una password
* Un codice sul telefono
- Il nome utente
> Il nome utente identifica, non autentica.

Una banca chiede la password per email.
= falso

La truffa via email si chiama ____.
= phishing`;

/**
 * Trasforma un testo in domande. Una domanda per paragrafo:
 *   `*` risposta corretta, `-` risposta sbagliata, `>` spiegazione,
 *   `=` risposta scritta (vero/falso, un numero o una parola; alternative con `|`).
 * Senza risposte la domanda è aperta.
 */
export function domandeDaTesto(sorgente: string): { domande: Domanda[]; errori: string[] } {
  const domande: Domanda[] = [];
  const errori: string[] = [];
  const paragrafi = sorgente.replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).slice(0, 200);
  for (const [indice, paragrafo] of paragrafi.entries()) {
    const righe = paragrafo.split("\n").map((r) => r.trim()).filter(Boolean);
    const righeTesto: string[] = [];
    const opzioni: Array<Voce & { corretta: boolean }> = [];
    const spiegazione: string[] = [];
    let scritta: string | null = null;
    for (const riga of righe) {
      const segno = /^([*\-=>])\s*(.+)$/.exec(riga);
      if (!segno) righeTesto.push(riga);
      else if (segno[1] === ">") spiegazione.push(segno[2]!);
      else if (segno[1] === "=") scritta = segno[2]!.trim();
      else opzioni.push({ id: nuovoId(), testo: segno[2]!, corretta: segno[1] === "*" });
    }
    const base = {
      id: globalThis.crypto.randomUUID(),
      testo: righeTesto.join("\n").replace(/^\d+[.)]\s+/, ""),
      spiegazione: spiegazione.join("\n"),
      punti: 1,
    };
    let candidata: unknown;
    if (opzioni.length > 0) {
      const corrette = opzioni.filter((o) => o.corretta).map((o) => o.id);
      candidata = {
        ...base,
        tipo: corrette.length > 1 ? "scelta_multipla" : "scelta_singola",
        dati: { opzioni: opzioni.map(({ id: idOpzione, testo: t }) => ({ id: idOpzione, testo: t })), corrette },
      };
    } else if (scritta === null) candidata = { ...base, tipo: "aperta", dati: { traccia: "" } };
    else if (/^(vero|falso|v|f)$/i.test(scritta)) candidata = { ...base, tipo: "vero_falso", dati: { corretta: /^v/i.test(scritta) } };
    else if (/^-?\d+([.,]\d+)?$/.test(scritta)) candidata = { ...base, tipo: "numerica", dati: { valore: Number(scritta.replace(",", ".")), tolleranza: 0 } };
    else candidata = { ...base, tipo: "completamento", dati: { accettate: scritta.split("|") } };
    try {
      domande.push(validaDomanda(candidata, indice + 1));
    } catch (e) {
      errori.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { domande, errori };
}
