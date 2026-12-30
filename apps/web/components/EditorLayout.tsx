"use client";

// Editor del layout di un attestato: si trascinano gli elementi sul foglio e si
// cambiano le proprietà nel pannello. I dati mostrati sono inventati.
import { useEffect, useRef, useState, useTransition, type KeyboardEvent, type PointerEvent } from "react";
import { salvaDisegno } from "@/app/attestati/azioni";
import CaricaFile from "@/components/CaricaFile";
import { ContenutoElemento, Foglio, posizione } from "@/components/FoglioAttestato";
import Icona from "@/components/Icona";
import { useFuocoPerso } from "@/components/useFuoco";
import {
  ALLINEAMENTI, BORDI, CAMPI_ATTESTATO, CARATTERI, chiaveCampo, contenutiMancanti, nuovoId, segnaposto, valoriEsempio,
  type Allineamento, type Bordo, type CampoLayout, type Carattere, type Disegno, type Elemento, type TipoElemento,
} from "@/lib/didattica";
import type { Esito } from "@/lib/modulo";

/** Proprietà modificabili di un elemento, di qualunque tipo sia. */
type Modifica = Partial<Omit<Extract<Elemento, { tipo: "testo" }>, "id" | "tipo">> &
  Partial<Omit<Extract<Elemento, { tipo: "immagine" }>, "id" | "tipo">> &
  Partial<Omit<Extract<Elemento, { tipo: "linea" }>, "id" | "tipo">>;
type Trascinamento = { elemento: Elemento; daX: number; daY: number; larghezza: number; altezza: number; ridimensiona: boolean; iniziato: boolean };

const NOMI_CARATTERE: Record<Carattere, string> = { testo: "Lineare (Inter)", titoli: "Titoli (Space Grotesk)", graziato: "Con grazie (Georgia)" };
const NOMI_BORDO: Record<Bordo, string> = { nessuno: "Nessuno", semplice: "Cornice semplice", doppio: "Cornice doppia", fasce: "Fasce in alto e in basso" };
const NOMI_ALLINEAMENTO: Record<Allineamento, string> = { sinistra: "A sinistra", centro: "Al centro", destra: "A destra" };
const LATO_MASSIMO = 2400;

const limita = (n: number, minimo: number, massimo: number) => Math.round(Math.min(massimo, Math.max(minimo, n)) * 10) / 10;
const altezzaMassima = (e: Elemento) => (e.tipo === "immagine" ? 100 - e.altezza : 98);

/** Ridisegna l'immagine nel browser: toglie i dati nascosti e la riduce, conservando la trasparenza dei PNG. */
async function preparaImmagine(file: File): Promise<File> {
  const immagine = await createImageBitmap(file).catch(() => null);
  if (!immagine) throw new Error("Questa immagine non si apre: usa un file JPG, PNG o WebP.");
  const scala = Math.min(1, LATO_MASSIMO / Math.max(immagine.width, immagine.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(immagine.width * scala));
  tela.height = Math.max(1, Math.round(immagine.height * scala));
  tela.getContext("2d")!.drawImage(immagine, 0, 0, tela.width, tela.height);
  immagine.close();
  const jpeg = file.type === "image/jpeg";
  const pronta = await new Promise<Blob | null>((fatto) => tela.toBlob(fatto, jpeg ? "image/jpeg" : "image/png", 0.92));
  if (!pronta) throw new Error("Non riesco a preparare l'immagine: provane un'altra.");
  return new File([pronta], `${file.name.replace(/\.[^.]*$/, "") || "logo"}.${jpeg ? "jpg" : "png"}`, { type: pronta.type });
}

function descrivi(e: Elemento, campi: readonly CampoLayout[]): string {
  if (e.tipo === "linea") return "Linea";
  if (e.tipo === "immagine") return e.descrizione || "Immagine";
  const etichette = new Map([...CAMPI_ATTESTATO, ...campi].map((c) => [c.chiave, c.etichetta]));
  return e.testo.replace(/\{\{\s*(.*?)\s*\}\}/g, (_, c: string) => `[${etichette.get(c) ?? c}]`).replaceAll("\n", " / ").slice(0, 70) || "Testo vuoto";
}

type Props = { layoutId: string; corsoId: string | null; nomeIniziale: string; iniziale: Disegno; inUso: boolean };

export default function EditorLayout({ layoutId, corsoId, nomeIniziale, iniziale, inUso }: Props) {
  const [nome, setNome] = useState(nomeIniziale);
  const [disegno, setDisegno] = useState(iniziale);
  const [selezionato, setSelezionato] = useState<string | null>(null);
  const [lunghi, setLunghi] = useState(false);
  const [guida, setGuida] = useState(false);
  const [daSalvare, setDaSalvare] = useState(false);
  const [esito, setEsito] = useState<Esito>(null);
  const [inCorso, avvia] = useTransition();
  const trascinamento = useRef<Trascinamento | null>(null);

  const elemento = disegno.elementi.find((e) => e.id === selezionato) ?? null;
  const valori = valoriEsempio(disegno, lunghi);
  const mancanti = contenutiMancanti(disegno);

  /** Ogni modifica passa da qui: segna che c'è qualcosa da salvare. */
  function segna() {
    setDaSalvare(true);
    setEsito(null);
  }
  function cambia(parte: Partial<Disegno>) {
    setDisegno((attuale) => ({ ...attuale, ...parte }));
    segna();
  }
  // Dal valore corrente, non da quello di quando è partita l'azione: un caricamento
  // lento non deve annullare le modifiche fatte nel frattempo.
  function cambiaElemento(id: string, parte: Modifica) {
    setDisegno((attuale) => ({ ...attuale, elementi: attuale.elementi.map((e) => (e.id === id ? ({ ...e, ...parte } as Elemento) : e)) }));
    segna();
  }

  /** Il nuovo elemento nasce sopra le firme, dove i modelli lasciano spazio. */
  function aggiungi(tipo: TipoElemento, testo = "Nuovo testo") {
    const id = nuovoId();
    const nuovo: Elemento =
      tipo === "testo"
        ? { id, tipo, x: 10, y: 75.5, larghezza: 80, testo, carattere: "testo", dimensione: 12, grassetto: false, corsivo: false, colore: "#12302c", allineamento: "centro" }
        : tipo === "immagine"
          ? { id, tipo, x: 42, y: 78, larghezza: 16, altezza: 12, fileId: null, descrizione: "" }
          : { id, tipo, x: 30, y: 77, larghezza: 40, spessore: 1, colore: "#12302c" };
    cambia({ elementi: [...disegno.elementi, nuovo] });
    setSelezionato(id);
  }
  function togli(id: string) {
    cambia({ elementi: disegno.elementi.filter((e) => e.id !== id) });
    setSelezionato(null);
  }
  function duplica(e: Elemento) {
    const id = nuovoId();
    cambia({ elementi: [...disegno.elementi, { ...e, id, y: limita(e.y + 3, 0, altezzaMassima(e)) }] });
    setSelezionato(id);
  }
  /** L'ultimo elemento sta davanti a tutti. */
  function ordina(e: Elemento, dove: "davanti" | "dietro", parte: Modifica = {}) {
    const altri = disegno.elementi.filter((a) => a.id !== e.id);
    const mosso = { ...e, ...parte } as Elemento;
    cambia({ elementi: dove === "davanti" ? [...altri, mosso] : [mosso, ...altri] });
  }

  // --- Mouse, dito e tastiera ---

  function inizia(evento: PointerEvent<HTMLElement>, e: Elemento, ridimensiona: boolean) {
    if (evento.button !== 0) return;
    evento.stopPropagation();
    setSelezionato(e.id);
    const foglio = evento.currentTarget.closest(".foglio-attestato")!.getBoundingClientRect();
    trascinamento.current = { elemento: e, daX: evento.clientX, daY: evento.clientY, larghezza: foglio.width, altezza: foglio.height, ridimensiona, iniziato: false };
    evento.currentTarget.setPointerCapture(evento.pointerId);
  }
  function trascina(evento: PointerEvent<HTMLElement>) {
    const t = trascinamento.current;
    if (!t) return;
    evento.stopPropagation();
    // Un clic con la mano poco ferma non deve spostare niente.
    if (!t.iniziato && Math.abs(evento.clientX - t.daX) + Math.abs(evento.clientY - t.daY) < 4) return;
    t.iniziato = true;
    const e = t.elemento;
    const dx = ((evento.clientX - t.daX) / t.larghezza) * 100;
    const dy = ((evento.clientY - t.daY) / t.altezza) * 100;
    if (t.ridimensiona) {
      cambiaElemento(e.id, { larghezza: limita(e.larghezza + dx, 2, 100 - e.x), ...(e.tipo === "immagine" ? { altezza: limita(e.altezza + dy, 2, 100 - e.y) } : {}) });
      return;
    }
    const x = limita(e.x + dx, 0, 100 - e.larghezza);
    const centro = 50 - e.larghezza / 2;
    const vicino = Math.abs(x - centro) < 0.8;
    setGuida(vicino);
    cambiaElemento(e.id, { x: vicino ? centro : x, y: limita(e.y + dy, 0, altezzaMassima(e)) });
  }
  function finisci() {
    trascinamento.current = null;
    setGuida(false);
  }
  function tasti(evento: KeyboardEvent<HTMLElement>, e: Elemento) {
    const passo = evento.shiftKey ? 2 : 0.5;
    const spostamenti: Record<string, [number, number]> = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] };
    const spostamento = spostamenti[evento.key];
    if (spostamento) {
      evento.preventDefault();
      cambiaElemento(e.id, { x: limita(e.x + spostamento[0], 0, 100 - e.larghezza), y: limita(e.y + spostamento[1], 0, altezzaMassima(e)) });
    } else if (evento.key === "Delete" || evento.key === "Backspace") {
      evento.preventDefault();
      togli(e.id);
    }
  }

  // --- Salvataggio ---

  function salva() {
    setDaSalvare(false);
    avvia(async () => {
      let risultato: Esito;
      try {
        risultato = await salvaDisegno(layoutId, { nome, disegno });
      } catch {
        risultato = { errore: "Salvataggio non riuscito: controlla la connessione e riprova." };
      }
      setEsito(risultato);
      if (risultato?.errore) setDaSalvare(true);
    });
  }
  // Ctrl+S (o Cmd+S) salva. Il riferimento evita di registrare il tasto a ogni modifica.
  const salvaCorrente = useRef(salva);
  useEffect(() => {
    salvaCorrente.current = salva;
  });
  useEffect(() => {
    const scorciatoia = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        salvaCorrente.current();
      }
    };
    window.addEventListener("keydown", scorciatoia);
    return () => window.removeEventListener("keydown", scorciatoia);
  }, []);
  useEffect(() => {
    if (!daSalvare) return;
    const avvisa = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avvisa);
    return () => window.removeEventListener("beforeunload", avvisa);
  }, [daSalvare]);

  // Eliminando un elemento il fuoco passa ai pulsanti sopra il foglio.
  const foglio = useFuocoPerso<HTMLDivElement>(disegno.elementi.length);
  const stato = inCorso ? "Salvo…" : daSalvare ? "Ci sono modifiche da salvare." : (esito?.ok ?? "Tutto salvato.");

  return (
    <>
      {mancanti.length > 0 && (
        <p className="messaggio avviso" style={{ marginBottom: "1rem" }}>
          {inUso ? "Il layout è in uso: per salvarlo servono ancora questi contenuti obbligatori: " : "Prima di poterlo usare aggiungi i contenuti obbligatori: "}
          {mancanti.join(", ")}.
        </p>
      )}
      <div className="editor">
        <div className="pila" ref={foglio}>
          <div className="barra-layout">
            <button type="button" className="secondario piccolo" onClick={() => aggiungi("testo")}>
              <Icona nome="testo" /> Testo
            </button>
            <button type="button" className="secondario piccolo" onClick={() => aggiungi("immagine")}>
              <Icona nome="immagine" /> Logo o immagine
            </button>
            <button type="button" className="secondario piccolo" onClick={() => aggiungi("linea")}>
              <Icona nome="piu" /> Linea
            </button>
            <ScegliCampo nome="Aggiungi un dato…" campi={disegno.campi} scegli={(c) => aggiungi("testo", segnaposto(c))} />
            <label className="spunta">
              <input type="checkbox" checked={lunghi} onChange={(e) => setLunghi(e.target.checked)} />
              <span>Prova con testi lunghi</span>
            </label>
          </div>
          <Foglio disegno={disegno} data-editor="" onPointerDown={() => setSelezionato(null)}>
            {disegno.elementi.map((e) => (
              <div
                key={e.id}
                role="button"
                tabIndex={0}
                aria-pressed={e.id === selezionato}
                aria-label={`${descrivi(e, disegno.campi)}: frecce per spostare, Canc per eliminare`}
                className={`elemento ${e.tipo} ${e.tipo === "immagine" && !e.fileId ? "vuota" : ""}`}
                style={posizione(e, disegno.orientamento)}
                onFocus={() => setSelezionato(e.id)}
                onPointerDown={(p) => inizia(p, e, false)}
                onPointerMove={trascina}
                onPointerUp={finisci}
                onPointerCancel={finisci}
                onKeyDown={(k) => tasti(k, e)}
              >
                {/* I dati inventati si vedono e basta: il nome dell'elemento è quello scritto sopra e nell'elenco a lato. */}
                <span aria-hidden="true" style={{ display: "contents" }}>
                  <ContenutoElemento elemento={e} valori={valori} />
                  {e.tipo === "immagine" && !e.fileId && "Logo"}
                </span>
                {e.id === selezionato && <span className="maniglia" onPointerDown={(p) => inizia(p, e, true)} onPointerMove={trascina} onPointerUp={finisci} onPointerCancel={finisci} />}
              </div>
            ))}
            {guida && <div className="guida" />}
          </Foglio>
          <p className="nota">Trascina gli elementi o spostali con le frecce della tastiera. I dati sono inventati; una riga fatta solo di dati mancanti non si stampa.</p>
          <CampiPersonalizzati disegno={disegno} cambia={cambia} metti={(c) => aggiungi("testo", `${c.etichetta}: ${segnaposto(c.chiave)}`)} />
        </div>

        <aside className="pila">
          {elemento ? (
            <PannelloElemento
              key={elemento.id}
              elemento={elemento}
              campi={disegno.campi}
              indirizzoLogo={`/api/file?logo=${encodeURIComponent(corsoId ?? "piattaforma")}`}
              cambia={(parte) => cambiaElemento(elemento.id, parte)}
              sfondo={() => ordina(elemento, "dietro", { x: 0, y: 0, larghezza: 100, altezza: 100 })}
              ordina={(dove) => ordina(elemento, dove)}
              duplica={() => duplica(elemento)}
              togli={() => togli(elemento.id)}
              chiudi={() => setSelezionato(null)}
            />
          ) : (
            <section className="scheda pila">
              <h2 style={{ margin: 0 }}>Foglio</h2>
              <label className="campo">
                <span>Nome del layout</span>
                <input
                  value={nome}
                  maxLength={120}
                  onChange={(e) => {
                    setNome(e.target.value);
                    segna();
                  }}
                />
              </label>
              <Scelta nome="Orientamento" valore={disegno.orientamento} voci={[["orizzontale", "A4 orizzontale"], ["verticale", "A4 verticale"]]} cambia={(orientamento) => cambia({ orientamento })} />
              <Scelta nome="Bordo" valore={disegno.bordo} voci={BORDI.map((b) => [b, NOMI_BORDO[b]] as const)} cambia={(bordo) => cambia({ bordo })} />
              {disegno.bordo !== "nessuno" && <Colore nome="Colore del bordo" valore={disegno.coloreBordo} cambia={(coloreBordo) => cambia({ coloreBordo })} />}
              <Colore nome="Colore del foglio" valore={disegno.sfondo} cambia={(sfondo) => cambia({ sfondo })} />
            </section>
          )}
          <section className="scheda pila">
            <h2 style={{ margin: 0 }}>Elementi</h2>
            <ul className="livelli">
              {[...disegno.elementi].reverse().map((e) => (
                <li key={e.id}>
                  <button type="button" className="sottile piccolo" aria-pressed={e.id === selezionato} onClick={() => setSelezionato(e.id)}>
                    {descrivi(e, disegno.campi)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
      <div className="barra-salva">
        <div className="stato" aria-live="polite">
          {esito?.errore && !inCorso ? <span className="errore">{esito.errore}</span> : stato}
        </div>
        <button type="button" aria-disabled={inCorso || !daSalvare} onClick={() => !inCorso && daSalvare && salva()}>
          Salva
        </button>
      </div>
    </>
  );
}

// --- Pannelli ---------------------------------------------------------------------

type PropsPannello = {
  elemento: Elemento;
  campi: CampoLayout[];
  indirizzoLogo: string;
  cambia: (parte: Modifica) => void;
  sfondo: () => void;
  ordina: (dove: "davanti" | "dietro") => void;
  duplica: () => void;
  togli: () => void;
  chiudi: () => void;
};

function PannelloElemento({ elemento: e, campi, indirizzoLogo, cambia, sfondo, ordina, duplica, togli, chiudi }: PropsPannello) {
  const area = useRef<HTMLTextAreaElement>(null);
  /** Inserisce il campo dove si trova il cursore. */
  function inserisci(chiave: string, testo: string) {
    const da = area.current?.selectionStart ?? testo.length;
    const a = area.current?.selectionEnd ?? testo.length;
    cambia({ testo: testo.slice(0, da) + segnaposto(chiave) + testo.slice(a) });
  }
  return (
    <section className="scheda pila">
      <div className="riga-voce">
        <h2 style={{ margin: 0, flex: 1 }}>{{ testo: "Testo", immagine: "Logo o immagine", linea: "Linea" }[e.tipo]}</h2>
        <button type="button" className="sottile solo-icona" aria-label="Torna alle impostazioni del foglio" onClick={chiudi}>
          <Icona nome="chiudi" />
        </button>
      </div>
      {e.tipo === "testo" && (
        <>
          <label className="campo">
            <span>Testo</span>
            <textarea ref={area} rows={4} maxLength={2000} value={e.testo} onChange={(v) => cambia({ testo: v.target.value })} />
          </label>
          <ScegliCampo nome="Inserisci un dato…" campi={campi} scegli={(c) => inserisci(c, e.testo)} />
          <div className="coppia">
            <Misura nome="Grandezza (pt)" valore={e.dimensione} minimo={6} massimo={96} cambia={(dimensione) => cambia({ dimensione })} />
            <Colore nome="Colore" valore={e.colore} cambia={(colore) => cambia({ colore })} />
          </div>
          <Scelta nome="Carattere" valore={e.carattere} voci={CARATTERI.map((c) => [c, NOMI_CARATTERE[c]] as const)} cambia={(carattere) => cambia({ carattere })} />
          <Scelta nome="Allineamento" valore={e.allineamento} voci={ALLINEAMENTI.map((a) => [a, NOMI_ALLINEAMENTO[a]] as const)} cambia={(allineamento) => cambia({ allineamento })} />
          <div className="coppia">
            <label className="spunta">
              <input type="checkbox" checked={e.grassetto} onChange={(v) => cambia({ grassetto: v.target.checked })} />
              <span>Grassetto</span>
            </label>
            <label className="spunta">
              <input type="checkbox" checked={e.corsivo} onChange={(v) => cambia({ corsivo: v.target.checked })} />
              <span>Corsivo</span>
            </label>
          </div>
        </>
      )}
      {e.tipo === "immagine" && (
        <>
          <CaricaFile<{ id: string }>
            indirizzo={indirizzoLogo}
            nome={e.fileId ? "Cambia immagine" : "Scegli un'immagine"}
            accetta="image/png,image/jpeg,image/webp"
            aiuto="PNG con sfondo trasparente per i loghi; anche JPG o WebP. Senza immagine il riquadro non si stampa."
            prepara={preparaImmagine}
            fatto={({ id }) => cambia({ fileId: id })}
          />
          <label className="campo">
            <span>Descrizione</span>
            <input value={e.descrizione} maxLength={200} placeholder="Logo dell'ente" onChange={(v) => cambia({ descrizione: v.target.value })} />
            <small>La ascolta chi usa un lettore di schermo.</small>
          </label>
          <button type="button" className="secondario piccolo" onClick={sfondo}>
            Usa come sfondo del foglio
          </button>
        </>
      )}
      {e.tipo === "linea" && (
        <div className="coppia">
          <Misura nome="Spessore (pt)" valore={e.spessore} minimo={0.25} massimo={12} cambia={(spessore) => cambia({ spessore })} />
          <Colore nome="Colore" valore={e.colore} cambia={(colore) => cambia({ colore })} />
        </div>
      )}
      <div className="coppia">
        <Misura nome="Da sinistra (%)" valore={e.x} minimo={0} massimo={100 - e.larghezza} cambia={(x) => cambia({ x })} />
        <Misura nome="Dall'alto (%)" valore={e.y} minimo={0} massimo={altezzaMassima(e)} cambia={(y) => cambia({ y })} />
        <Misura nome="Larghezza (%)" valore={e.larghezza} minimo={2} massimo={100 - e.x} cambia={(larghezza) => cambia({ larghezza })} />
        {e.tipo === "immagine" && <Misura nome="Altezza (%)" valore={e.altezza} minimo={2} massimo={100 - e.y} cambia={(altezza) => cambia({ altezza })} />}
      </div>
      <div className="azioni">
        <button type="button" className="secondario piccolo" onClick={() => cambia({ x: limita(50 - e.larghezza / 2, 0, 98) })}>
          Centra
        </button>
        <button type="button" className="secondario piccolo" onClick={() => ordina("davanti")}>
          Porta davanti
        </button>
        <button type="button" className="secondario piccolo" onClick={() => ordina("dietro")}>
          Porta dietro
        </button>
        <button type="button" className="secondario piccolo" onClick={duplica}>
          Duplica
        </button>
        <button type="button" className="pericolo piccolo" onClick={togli}>
          Elimina
        </button>
      </div>
    </section>
  );
}

function CampiPersonalizzati({ disegno, cambia, metti }: { disegno: Disegno; cambia: (parte: Partial<Disegno>) => void; metti: (campo: CampoLayout) => void }) {
  const [etichetta, setEtichetta] = useState("");
  const cambiaCampo = (chiave: string, parte: Partial<CampoLayout>) => cambia({ campi: disegno.campi.map((c) => (c.chiave === chiave ? { ...c, ...parte } : c)) });

  function aggiungi() {
    const nome = etichetta.trim();
    if (!nome) return;
    cambia({ campi: [...disegno.campi, { chiave: chiaveCampo(nome, disegno.campi.map((c) => c.chiave)), etichetta: nome, valore: "", compilazione: "fisso", obbligatorio: false }] });
    setEtichetta("");
  }
  /** Toglie il campo e anche il suo segnaposto dai testi. */
  function togli(chiave: string) {
    cambia({
      campi: disegno.campi.filter((c) => c.chiave !== chiave),
      elementi: disegno.elementi.map((e) => (e.tipo === "testo" ? { ...e, testo: e.testo.replaceAll(segnaposto(chiave), "") } : e)),
    });
  }

  return (
    <section className="scheda pila">
      <h2 style={{ margin: 0 }}>Campi personalizzati</h2>
      <p className="nota">Dati che Aula non ha, ad esempio il settore ATECO, il numero di protocollo o il voto finale.</p>
      {disegno.campi.map((c) => (
        <fieldset key={c.chiave} className="pila">
          <legend>{c.etichetta || "Campo senza nome"}</legend>
          <div className="campi">
            <label className="campo">
              <span>Nome</span>
              <input value={c.etichetta} maxLength={80} onChange={(e) => cambiaCampo(c.chiave, { etichetta: e.target.value })} />
            </label>
            <Scelta
              nome="Quando si scrive"
              valore={c.compilazione}
              voci={[["fisso", "Ora: uguale su tutti"], ["emissione", "All'emissione: diverso per ognuno"]]}
              cambia={(compilazione) => cambiaCampo(c.chiave, { compilazione })}
            />
            <label className="campo">
              <span>{c.compilazione === "fisso" ? "Valore" : "Valore proposto (facoltativo)"}</span>
              <input value={c.valore} maxLength={300} onChange={(e) => cambiaCampo(c.chiave, { valore: e.target.value })} />
            </label>
          </div>
          {c.compilazione === "emissione" && (
            <label className="spunta">
              <input type="checkbox" checked={c.obbligatorio} onChange={(e) => cambiaCampo(c.chiave, { obbligatorio: e.target.checked })} />
              <span>
                Obbligatorio<small>Se manca, la segreteria non può emettere l&apos;attestato.</small>
              </span>
            </label>
          )}
          <div className="azioni">
            <button type="button" className="secondario piccolo" onClick={() => metti(c)}>
              Metti sul foglio
            </button>
            <button type="button" className="sottile piccolo" onClick={() => togli(c.chiave)}>
              Elimina campo
            </button>
          </div>
        </fieldset>
      ))}
      <div className="riga-voce">
        <input
          aria-label="Nome del nuovo campo"
          placeholder="Nome del nuovo campo"
          value={etichetta}
          maxLength={80}
          onChange={(e) => setEtichetta(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") aggiungi();
          }}
        />
        <button type="button" className="secondario" disabled={!etichetta.trim()} onClick={aggiungi}>
          Aggiungi campo
        </button>
      </div>
    </section>
  );
}

// --- Comandi --------------------------------------------------------------------------

function ScegliCampo({ nome, campi, scegli }: { nome: string; campi: CampoLayout[]; scegli: (chiave: string) => void }) {
  return (
    <select aria-label={nome.replace("…", "")} value="" onChange={(e) => scegli(e.target.value)}>
      <option value="" disabled>
        {nome}
      </option>
      {campi.length > 0 && (
        <optgroup label="Campi personalizzati">
          {campi.map((c) => (
            <option key={c.chiave} value={c.chiave}>
              {c.etichetta}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="Dati di Aula">
        {CAMPI_ATTESTATO.map((c) => (
          <option key={c.chiave} value={c.chiave}>
            {c.etichetta}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

function Scelta<T extends string>({ nome, valore, voci, cambia }: { nome: string; valore: T; voci: ReadonlyArray<readonly [T, string]>; cambia: (valore: T) => void }) {
  return (
    <label className="campo">
      <span>{nome}</span>
      <select value={valore} onChange={(e) => cambia(e.target.value as T)}>
        {voci.map(([v, testo]) => (
          <option key={v} value={v}>
            {testo}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Numero che si può scrivere una cifra alla volta: vale solo quando rientra nei limiti. */
function Misura({ nome, valore, minimo, massimo, cambia }: { nome: string; valore: number; minimo: number; massimo: number; cambia: (valore: number) => void }) {
  const [testo, setTesto] = useState<string | null>(null);
  return (
    <label className="campo">
      <span>{nome}</span>
      <input
        type="number"
        step="any"
        min={minimo}
        max={massimo}
        value={testo ?? String(Math.round(valore * 100) / 100)}
        onChange={(e) => {
          setTesto(e.target.value);
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n) && n >= minimo && n <= massimo) cambia(n);
        }}
        onBlur={() => setTesto(null)}
      />
    </label>
  );
}

function Colore({ nome, valore, cambia }: { nome: string; valore: string; cambia: (valore: string) => void }) {
  return (
    <label className="campo">
      <span>{nome}</span>
      <input type="color" value={valore} onChange={(e) => cambia(e.target.value)} />
    </label>
  );
}
