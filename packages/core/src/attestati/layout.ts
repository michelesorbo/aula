// Layout degli attestati: un foglio A4 con testi, immagini e linee in posizioni
// libere. Nei testi si scrivono i campi tra doppie graffe, ad esempio {{nome_allievo}}.
// Nessun HTML scritto dall'utente: il testo resta testo.
// Questo file gira anche nel browser: niente import da Node.
import { nuovoId } from "../didattica/blocchi.ts";

export const CARATTERI = ["testo", "titoli", "graziato"] as const;
export const BORDI = ["nessuno", "semplice", "doppio", "fasce"] as const;
export const ALLINEAMENTI = ["sinistra", "centro", "destra"] as const;
export type Carattere = (typeof CARATTERI)[number];
export type Bordo = (typeof BORDI)[number];
export type Allineamento = (typeof ALLINEAMENTI)[number];

/** Posizioni e misure in percentuale del foglio; `y` e `altezza` sull'altezza, il resto sulla larghezza. */
export type Elemento = { id: string; x: number; y: number; larghezza: number } & (
  | { tipo: "testo"; testo: string; carattere: Carattere; dimensione: number; grassetto: boolean; corsivo: boolean; colore: string; allineamento: Allineamento }
  | { tipo: "immagine"; fileId: string | null; descrizione: string; altezza: number }
  | { tipo: "linea"; spessore: number; colore: string }
);
export type TipoElemento = Elemento["tipo"];

/** Campo aggiunto da chi disegna il layout. `emissione`: lo scrive la segreteria per ogni attestato. */
export type CampoLayout = { chiave: string; etichetta: string; valore: string; compilazione: "fisso" | "emissione"; obbligatorio: boolean };

export type Disegno = {
  orientamento: "orizzontale" | "verticale";
  sfondo: string;
  bordo: Bordo;
  coloreBordo: string;
  elementi: Elemento[];
  campi: CampoLayout[];
};

// --- Campi disponibili ----------------------------------------------------------

/** Campi che Aula compila da sola. L'esempio serve all'anteprima. */
export const CAMPI_ATTESTATO: ReadonlyArray<{ chiave: string; etichetta: string; esempio: string; lungo?: string }> = [
  { chiave: "nome_allievo", etichetta: "Nome dell'allievo", esempio: "Ada Finta", lungo: "Maria Antonietta Guglielmina Della Finta Montesperduto" },
  { chiave: "codice_fiscale", etichetta: "Codice fiscale dell'allievo", esempio: "FNTDAA00A00Z000X" },
  { chiave: "nascita", etichetta: "Data e luogo di nascita", esempio: "data di nascita 1 gen 1990, luogo di nascita Città Inventata" },
  { chiave: "data_nascita", etichetta: "Data di nascita", esempio: "1 gen 1990" },
  { chiave: "luogo_nascita", etichetta: "Luogo di nascita", esempio: "Città Inventata" },
  {
    chiave: "titolo_corso", etichetta: "Titolo del corso", esempio: "Sicurezza informatica di base",
    lungo: "Aggiornamento per preposti alla sicurezza nei luoghi di lavoro, con esercitazioni pratiche e simulazioni di emergenza",
  },
  { chiave: "ore", etichetta: "Durata in ore", esempio: "24" },
  { chiave: "modalita", etichetta: "Modalità di svolgimento", esempio: "in modalità mista" },
  { chiave: "data_inizio", etichetta: "Inizio del corso", esempio: "2 nov 2026" },
  { chiave: "data_fine", etichetta: "Fine del corso", esempio: "4 dic 2026" },
  {
    chiave: "riferimento_normativo", etichetta: "Riferimento normativo", esempio: "Accordo Stato-Regioni 59/CSR del 17 aprile 2025",
    lungo: "D.Lgs. 81/2008, articolo 37, e Accordo Stato-Regioni 59/CSR del 17 aprile 2025, parte II, punto 3",
  },
  { chiave: "nome_ente", etichetta: "Nome dell'ente", esempio: "Ente di formazione Esempio" },
  { chiave: "dati_ente", etichetta: "Sede e codice fiscale dell'ente", esempio: "Città Inventata · C.F. / P. IVA 00000000000" },
  { chiave: "legale_rappresentante", etichetta: "Legale rappresentante (firma)", esempio: "Gino Inventato" },
  { chiave: "luogo_data", etichetta: "Luogo e data di rilascio", esempio: "Città Inventata, 9 dic 2026" },
  { chiave: "luogo", etichetta: "Luogo di rilascio", esempio: "Città Inventata" },
  { chiave: "data_rilascio", etichetta: "Data di rilascio", esempio: "9 dic 2026" },
  { chiave: "numero_attestato", etichetta: "Numero dell'attestato", esempio: "ATT-2026-000001" },
  { chiave: "codice_verifica", etichetta: "Codice di verifica", esempio: "ABCD-EFGH-JKLM" },
  { chiave: "indirizzo_verifica", etichetta: "Indirizzo della pagina di verifica", esempio: "https://aula.example.test/verifica" },
];
const STANDARD = new Set(CAMPI_ATTESTATO.map((c) => c.chiave));

/**
 * Contenuti che ogni attestato deve avere: quelli dell'Accordo 59/CSR, parte I
 * punto 6 (ASR-05), più numero e codice, senza i quali non si può verificare.
 */
const CONTENUTI_MINIMI: ReadonlyArray<[nome: string, chiavi: readonly string[]]> = [
  ["nome dell'ente", ["nome_ente"]],
  ["nome dell'allievo", ["nome_allievo"]],
  ["codice fiscale dell'allievo", ["codice_fiscale"]],
  ["titolo del corso", ["titolo_corso"]],
  ["riferimento normativo", ["riferimento_normativo"]],
  ["durata in ore", ["ore"]],
  ["modalità di svolgimento", ["modalita"]],
  ["luogo di rilascio", ["luogo", "luogo_data"]],
  ["data di rilascio", ["data_rilascio", "luogo_data"]],
  ["legale rappresentante", ["legale_rappresentante"]],
  ["numero dell'attestato", ["numero_attestato"]],
  ["codice di verifica", ["codice_verifica"]],
];

// Gli spazi si tolgono dopo: cercarli qui renderebbe lentissimo un testo fatto apposta.
const SEGNAPOSTO = /\{\{([^{}]*)\}\}/g;
export const segnaposto = (chiave: string) => `{{${chiave}}}`;
const chiaviNelTesto = (testo: string) => [...testo.matchAll(SEGNAPOSTO)].map((m) => m[1]!.trim());

export function chiaviUsate(disegno: Disegno): Set<string> {
  return new Set(disegno.elementi.flatMap((e) => (e.tipo === "testo" ? chiaviNelTesto(e.testo) : [])));
}

/** Contenuti obbligatori che il layout non mostra. Vuoto = si può usare. */
export function contenutiMancanti(disegno: Disegno): string[] {
  const usate = chiaviUsate(disegno);
  return CONTENUTI_MINIMI.filter(([, chiavi]) => !chiavi.some((c) => usate.has(c))).map(([nome]) => nome);
}

/** Righe del testo con i campi compilati. Una riga fatta di soli campi vuoti scompare. */
export function componiTesto(testo: string, valori: Readonly<Record<string, string>>): string[] {
  return testo.split("\n").flatMap((riga) => {
    const chiavi = chiaviNelTesto(riga);
    if (chiavi.length > 0 && chiavi.every((c) => !valori[c])) return [];
    return [riga.replace(SEGNAPOSTO, (_, c: string) => valori[c.trim()] ?? "")];
  });
}

/** Valori dei campi aggiunti al layout, da unire a quelli compilati da Aula. */
export const valoriCampi = (disegno: Disegno): Record<string, string> => Object.fromEntries(disegno.campi.map((c) => [c.chiave, c.valore]));

/** Dati inventati per l'anteprima. `lunghi`: testi lunghi, per vedere se il layout regge. */
export function valoriEsempio(disegno: Disegno, lunghi = false): Record<string, string> {
  return {
    ...Object.fromEntries(CAMPI_ATTESTATO.map((c) => [c.chiave, (lunghi && c.lungo) || c.esempio])),
    ...Object.fromEntries(disegno.campi.map((c) => [c.chiave, c.valore || `[${c.etichetta}]`])),
  };
}

/** Nome interno di un campo nuovo, ricavato dall'etichetta e diverso da quelli già usati. */
export function chiaveCampo(etichetta: string, usate: readonly string[]): string {
  const base =
    etichetta.normalize("NFD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^[_0-9]+|_+$/g, "").slice(0, 30) || "campo";
  for (let n = 1; ; n++) {
    const chiave = n === 1 ? base : `${base}_${n}`;
    if (!STANDARD.has(chiave) && !usate.includes(chiave)) return chiave;
  }
}

// --- Validazione ----------------------------------------------------------------

const MASSIMO_ELEMENTI = 60;
const MASSIMO_CAMPI = 20;
const FORMATO_ID_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const stringa = (v: unknown, massimo: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").slice(0, massimo) : "");
const numero = (v: unknown, minimo: number, massimo: number, predefinito: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : predefinito;
  return Math.round(Math.min(massimo, Math.max(minimo, n)) * 100) / 100;
};
const colore = (v: unknown, predefinito: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : predefinito);
const traQuesti = <T extends string>(v: unknown, ammessi: readonly T[], predefinito: T): T => (ammessi.includes(v as T) ? (v as T) : predefinito);

/** Valida il disegno ricevuto dal browser: tiene solo i campi previsti. Lancia un errore leggibile se non si può usare. */
export function validaDisegno(valore: unknown): Disegno {
  const d = (typeof valore === "object" && valore !== null ? valore : {}) as Record<string, unknown>;
  if (!Array.isArray(d["elementi"]) || !Array.isArray(d["campi"])) throw new Error("Layout non valido.");
  if (d["elementi"].length > MASSIMO_ELEMENTI) throw new Error(`Al massimo ${MASSIMO_ELEMENTI} elementi per layout.`);
  if (d["campi"].length > MASSIMO_CAMPI) throw new Error(`Al massimo ${MASSIMO_CAMPI} campi personalizzati per layout.`);

  const chiavi = new Set<string>();
  const campi = d["campi"].map((grezzo): CampoLayout => {
    const c = (grezzo ?? {}) as Record<string, unknown>;
    const chiave = stringa(c["chiave"], 40);
    const etichetta = stringa(c["etichetta"], 80).trim();
    if (!etichetta) throw new Error("Dai un nome a ogni campo personalizzato.");
    if (!/^[a-z][a-z0-9_]*$/.test(chiave) || STANDARD.has(chiave) || chiavi.has(chiave)) throw new Error(`Campo personalizzato non valido: "${etichetta}".`);
    chiavi.add(chiave);
    const compilazione = traQuesti(c["compilazione"], ["fisso", "emissione"] as const, "fisso");
    return { chiave, etichetta, valore: stringa(c["valore"], 300).trim(), compilazione, obbligatorio: compilazione === "emissione" && c["obbligatorio"] === true };
  });

  const id = new Set<string>();
  const elementi = d["elementi"].flatMap((grezzo): Elemento[] => {
    const e = (grezzo ?? {}) as Record<string, unknown>;
    const x = numero(e["x"], 0, 98, 10);
    let codice = typeof e["id"] === "string" && /^[a-z0-9-]{1,40}$/i.test(e["id"]) ? e["id"] : nuovoId();
    if (id.has(codice)) codice = nuovoId();
    id.add(codice);
    const base = { id: codice, x, y: numero(e["y"], 0, 98, 10), larghezza: numero(e["larghezza"], 2, 100 - x, 30) };
    switch (e["tipo"]) {
      case "testo": {
        const testo = stringa(e["testo"], 2000);
        const ignoto = chiaviNelTesto(testo).find((c) => !STANDARD.has(c) && !chiavi.has(c));
        if (ignoto !== undefined) throw new Error(`Il campo ${segnaposto(ignoto)} non esiste: sceglilo dall'elenco dei campi.`);
        return [{
          ...base, tipo: "testo", testo, carattere: traQuesti(e["carattere"], CARATTERI, "testo"), dimensione: numero(e["dimensione"], 6, 96, 12),
          grassetto: e["grassetto"] === true, corsivo: e["corsivo"] === true, colore: colore(e["colore"], "#12302c"),
          allineamento: traQuesti(e["allineamento"], ALLINEAMENTI, "centro"),
        }];
      }
      case "immagine": {
        const file = e["fileId"];
        return [{
          ...base, tipo: "immagine", fileId: typeof file === "string" && FORMATO_ID_FILE.test(file) ? file : null,
          descrizione: stringa(e["descrizione"], 200).trim(), altezza: numero(e["altezza"], 2, 100 - base.y, 10),
        }];
      }
      case "linea":
        return [{ ...base, tipo: "linea", spessore: numero(e["spessore"], 0.25, 12, 1), colore: colore(e["colore"], "#12302c") }];
      default:
        return [];
    }
  });

  return {
    orientamento: traQuesti(d["orientamento"], ["orizzontale", "verticale"] as const, "orizzontale"),
    sfondo: colore(d["sfondo"], "#ffffff"),
    bordo: traQuesti(d["bordo"], BORDI, "nessuno"),
    coloreBordo: colore(d["coloreBordo"], "#0e3b36"),
    elementi,
    campi,
  };
}

/** File usati dal layout: loghi, firme, sfondi. */
export const immaginiUsate = (disegno: Disegno): string[] => [...new Set(disegno.elementi.flatMap((e) => (e.tipo === "immagine" && e.fileId ? [e.fileId] : [])))];

// --- Modelli di partenza ----------------------------------------------------------

type StileTesto = Partial<Omit<Extract<Elemento, { tipo: "testo" }>, "id" | "tipo" | "x" | "y" | "larghezza" | "testo">>;
const testo = (id: string, x: number, y: number, larghezza: number, contenuto: string, stile: StileTesto = {}): Elemento => ({
  id, tipo: "testo", x, y, larghezza, testo: contenuto, carattere: "testo", dimensione: 12, grassetto: false, corsivo: false, colore: "#12302c", allineamento: "centro", ...stile,
});
const logo = (id: string, x: number, y: number, larghezza: number, altezza: number): Elemento => ({ id, tipo: "immagine", x, y, larghezza, altezza, fileId: null, descrizione: "Logo dell'ente" });
const linea = (id: string, x: number, y: number, larghezza: number, tinta: string, spessore = 1): Elemento => ({ id, tipo: "linea", x, y, larghezza, spessore, colore: tinta });

const VERIFICA = "Numero {{numero_attestato}}\nCodice di verifica {{codice_verifica}}\n{{indirizzo_verifica}}";
const FIRMA = "{{legale_rappresentante}}\nLegale rappresentante";
const DURATA = "{{ore}} ore, {{modalita}}, dal {{data_inizio}} al {{data_fine}}\n{{riferimento_normativo}}";

export const MODELLI_LAYOUT: ReadonlyArray<{ id: string; nome: string; disegno: Disegno }> = [
  {
    id: "classico",
    nome: "Classico",
    disegno: {
      orientamento: "orizzontale", sfondo: "#ffffff", bordo: "doppio", coloreBordo: "#0e3b36", campi: [],
      elementi: [
        logo("logo", 42, 6, 16, 10),
        testo("ente", 10, 17, 80, "{{nome_ente}}", { dimensione: 14, grassetto: true }),
        testo("dati-ente", 10, 21, 80, "{{dati_ente}}", { dimensione: 10 }),
        testo("titolo", 10, 26, 80, "Attestato di formazione", { carattere: "titoli", dimensione: 32, grassetto: true, colore: "#0e3b36" }),
        testo("premessa", 10, 36, 80, "Si attesta che"),
        testo("nome", 7, 40, 86, "{{nome_allievo}}", { carattere: "titoli", dimensione: 24, grassetto: true }),
        testo("anagrafica", 10, 47, 80, "codice fiscale {{codice_fiscale}}\n{{nascita}}", { dimensione: 11 }),
        testo("motivo", 10, 54, 80, "ha frequentato il corso e superato le verifiche previste"),
        testo("corso", 10, 58, 80, "{{titolo_corso}}", { carattere: "titoli", dimensione: 20, grassetto: true }),
        testo("durata", 10, 68.5, 80, DURATA),
        testo("rilascio", 8, 80, 45, "{{luogo_data}}", { dimensione: 11, allineamento: "sinistra" }),
        testo("verifica", 8, 84, 45, VERIFICA, { dimensione: 9, colore: "#4d635d", allineamento: "sinistra" }),
        linea("riga-firma", 60, 85, 32, "#12302c"),
        testo("firma", 60, 86, 32, FIRMA, { dimensione: 11 }),
      ],
    },
  },
  {
    id: "moderno",
    nome: "Moderno",
    disegno: {
      orientamento: "orizzontale", sfondo: "#ffffff", bordo: "fasce", coloreBordo: "#1e3a8a", campi: [],
      elementi: [
        logo("logo", 76, 9, 17, 13),
        testo("ente", 7, 10, 60, "{{nome_ente}}", { dimensione: 15, grassetto: true, colore: "#1e3a8a", allineamento: "sinistra" }),
        testo("dati-ente", 7, 14.5, 60, "{{dati_ente}}", { dimensione: 10, colore: "#4d635d", allineamento: "sinistra" }),
        testo("titolo", 7, 24, 86, "Attestato di formazione", { carattere: "titoli", dimensione: 36, grassetto: true, colore: "#1e3a8a", allineamento: "sinistra" }),
        linea("riga-titolo", 7, 34, 14, "#1e3a8a", 3),
        testo("nome", 7, 38, 86, "{{nome_allievo}}", { carattere: "titoli", dimensione: 24, grassetto: true, allineamento: "sinistra" }),
        testo("anagrafica", 7, 46, 86, "codice fiscale {{codice_fiscale}}\n{{nascita}}", { dimensione: 11, allineamento: "sinistra" }),
        testo("motivo", 7, 54, 86, "ha frequentato il corso e superato le verifiche previste", { allineamento: "sinistra" }),
        testo("corso", 7, 58, 86, "{{titolo_corso}}", { carattere: "titoli", dimensione: 20, grassetto: true, colore: "#1e3a8a", allineamento: "sinistra" }),
        testo("durata", 7, 68.5, 86, DURATA, { allineamento: "sinistra" }),
        testo("rilascio", 7, 81, 45, "{{luogo_data}}", { dimensione: 11, allineamento: "sinistra" }),
        testo("verifica", 7, 85, 45, VERIFICA, { dimensione: 9, colore: "#4d635d", allineamento: "sinistra" }),
        linea("riga-firma", 63, 86, 30, "#12302c"),
        testo("firma", 63, 87, 30, FIRMA, { dimensione: 11 }),
      ],
    },
  },
  {
    id: "verticale",
    nome: "Verticale",
    disegno: {
      orientamento: "verticale", sfondo: "#ffffff", bordo: "semplice", coloreBordo: "#0f766e", campi: [],
      elementi: [
        logo("logo", 38, 6, 24, 9),
        testo("ente", 10, 17, 80, "{{nome_ente}}", { dimensione: 14, grassetto: true }),
        testo("dati-ente", 10, 20, 80, "{{dati_ente}}", { dimensione: 10 }),
        testo("titolo", 10, 27, 80, "Attestato di formazione", { carattere: "graziato", dimensione: 32, grassetto: true, colore: "#0f766e" }),
        testo("premessa", 10, 36, 80, "Si attesta che"),
        testo("nome", 10, 39, 80, "{{nome_allievo}}", { carattere: "graziato", dimensione: 26, grassetto: true }),
        testo("anagrafica", 10, 48.5, 80, "codice fiscale {{codice_fiscale}}\n{{nascita}}", { dimensione: 11 }),
        testo("motivo", 10, 54, 80, "ha frequentato il corso e superato le verifiche previste"),
        testo("corso", 10, 57.5, 80, "{{titolo_corso}}", { carattere: "graziato", dimensione: 20, grassetto: true }),
        testo("durata", 10, 68, 80, DURATA),
        testo("rilascio", 10, 79, 40, "{{luogo_data}}", { dimensione: 11, allineamento: "sinistra" }),
        linea("riga-firma", 56, 83, 34, "#12302c"),
        testo("firma", 56, 83.5, 34, FIRMA, { dimensione: 11 }),
        testo("verifica", 10, 90, 80, VERIFICA, { dimensione: 9, colore: "#4d635d" }),
      ],
    },
  },
];
