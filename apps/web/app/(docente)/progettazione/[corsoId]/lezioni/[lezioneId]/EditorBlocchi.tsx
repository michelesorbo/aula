"use client";

import { useRef } from "react";
import CaricaFile from "@/components/CaricaFile";
import Icona, { type NomeIcona } from "@/components/Icona";
import { useFuoco, useFuocoPerso } from "@/components/useFuoco";
import { haAlternativa, nuovoId, sottotitoliInVtt, urlAmmesso, type Blocco, type TipoBlocco } from "@/lib/didattica";

const BLOCCHI: Array<[TipoBlocco, string, NomeIcona]> = [
  ["testo", "Testo", "testo"],
  ["titolo", "Titolo", "titolo"],
  ["immagine", "Immagine", "immagine"],
  ["video", "Video", "video"],
  ["audio", "Audio", "audio"],
  ["file", "File", "file"],
  ["riquadro", "Riquadro", "lampadina"],
  ["espandibile", "Apri e leggi", "giu"],
  ["domanda", "Domanda", "domanda"],
];
const NOMI = Object.fromEntries(BLOCCHI.map(([tipo, nome, icona]) => [tipo, { nome, icona }])) as Record<TipoBlocco, { nome: string; icona: NomeIcona }>;

function vuoto(tipo: TipoBlocco): Blocco {
  const id = nuovoId();
  switch (tipo) {
    case "titolo":
    case "testo":
      return { id, tipo, testo: "" };
    case "immagine":
      return { id, tipo, url: "", descrizione: "", didascalia: "" };
    case "video":
    case "audio":
    case "file":
      return { id, tipo, url: "", titolo: "" };
    case "riquadro":
      return { id, tipo, stile: "info", testo: "" };
    case "espandibile":
      return { id, tipo, titolo: "", testo: "" };
    case "domanda":
      return { id, tipo, testo: "", opzioni: [0, 1, 2].map((i) => ({ id: nuovoId(), testo: "", corretta: i === 0 })), spiegazione: "" };
  }
}

type Props = { corsoId: string; blocchi: Blocco[]; cambia: (blocchi: Blocco[]) => void };

export default function EditorBlocchi({ corsoId, blocchi, cambia }: Props) {
  const portaFuoco = useFuoco(blocchi);
  const aggiorna = (nuovo: Blocco) => cambia(blocchi.map((b) => (b.id === nuovo.id ? nuovo : b)));
  const sposta = (da: number, a: number) => {
    if (!blocchi[a]) return;
    const copia = [...blocchi];
    [copia[da], copia[a]] = [copia[a]!, copia[da]!];
    cambia(copia);
  };
  function aggiungi(nuovo: Blocco, posto = blocchi.length) {
    portaFuoco(nuovo.id, true);
    cambia(blocchi.toSpliced(posto, 0, nuovo));
  }
  function togli(i: number) {
    portaFuoco((blocchi[i + 1] ?? blocchi[i - 1])?.id);
    cambia(blocchi.toSpliced(i, 1));
  }
  return (
    <>
      {blocchi.map((b, i) => {
        const { nome, icona } = NOMI[b.tipo];
        return (
          <section key={b.id} id={`blocco-${b.id}`} tabIndex={-1} className="blocco" aria-label={`Blocco ${i + 1}: ${nome}`}>
            <header>
              <Icona nome={icona} />
              <span>{nome}</span>
              <button type="button" className="sottile solo-icona" aria-disabled={i === 0} onClick={() => sposta(i, i - 1)}>
                <Icona nome="su" />
                <span className="solo-lettori">Sposta su il blocco {i + 1}</span>
              </button>
              <button type="button" className="sottile solo-icona" aria-disabled={i === blocchi.length - 1} onClick={() => sposta(i, i + 1)}>
                <Icona nome="giu" />
                <span className="solo-lettori">Sposta giù il blocco {i + 1}</span>
              </button>
              <button type="button" className="sottile solo-icona" onClick={() => aggiungi({ ...structuredClone(b), id: nuovoId() }, i + 1)}>
                <Icona nome="copia" />
                <span className="solo-lettori">Duplica il blocco {i + 1}</span>
              </button>
              <button type="button" className="sottile solo-icona" onClick={() => togli(i)}>
                <Icona nome="cestino" />
                <span className="solo-lettori">Elimina il blocco {i + 1}</span>
              </button>
            </header>
            <div>
              <CampiBlocco blocco={b} cambia={aggiorna} corsoId={corsoId} />
            </div>
          </section>
        );
      })}
      <section className="scheda" style={{ marginTop: blocchi.length > 0 ? "1rem" : 0 }}>
        <h2 id="aggiungi-blocco" tabIndex={-1}>
          {blocchi.length === 0 ? "Comincia con un blocco" : "Aggiungi un blocco"}
        </h2>
        <div className="aggiungi">
          {BLOCCHI.map(([tipo, nome, icona]) => (
            <button key={tipo} type="button" onClick={() => aggiungi(vuoto(tipo))}>
              <Icona nome={icona} /> {nome}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

function CampiBlocco({ blocco: b, cambia, corsoId }: { blocco: Blocco; cambia: (b: Blocco) => void; corsoId: string }) {
  switch (b.tipo) {
    case "titolo":
      return <input aria-label="Titolo" value={b.testo} maxLength={300} placeholder="Titolo della sezione" onChange={(e) => cambia({ ...b, testo: e.target.value })} />;
    case "testo":
      return <AreaTesto nome="Testo" valore={b.testo} cambia={(testo) => cambia({ ...b, testo })} righe={7} />;
    case "immagine":
      return (
        <>
          <Sorgente url={b.url} cambia={(url) => cambia({ ...b, url })} corsoId={corsoId} accetta="image/png,image/jpeg,image/gif,image/webp" />
          {b.url && urlAmmesso(b.url) && (
            // eslint-disable-next-line @next/next/no-img-element -- file privato, servito dopo il controllo dei permessi
            <img src={b.url} alt="" style={{ maxHeight: "14rem", borderRadius: ".5rem", justifySelf: "start" }} />
          )}
          <label className="campo">
            <span>Descrizione per chi non vede l&apos;immagine</span>
            <input value={b.descrizione} maxLength={500} onChange={(e) => cambia({ ...b, descrizione: e.target.value })} />
            <small>Di&apos; cosa si vede e perché serve alla lezione. Lasciala vuota solo se l&apos;immagine è decorativa.</small>
          </label>
          <label className="campo">
            <span>Didascalia</span>
            <input value={b.didascalia} maxLength={500} onChange={(e) => cambia({ ...b, didascalia: e.target.value })} />
          </label>
        </>
      );
    case "video":
    case "audio":
    case "file":
      return (
        <>
          <Sorgente
            url={b.url}
            cambia={(url, nome) => cambia({ ...b, url, titolo: b.titolo || (nome ?? "") })}
            corsoId={corsoId}
            accetta={b.tipo === "video" ? "video/mp4,video/webm" : b.tipo === "audio" ? ".mp3,.m4a,.ogg,.wav" : ".pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.zip,.txt,.csv,.png,.jpg"}
            {...(b.tipo === "video" ? { aiuto: "Va bene anche un indirizzo di YouTube o Vimeo." } : {})}
          />
          <label className="campo">
            <span>{b.tipo === "file" ? "Nome mostrato" : "Titolo"}</span>
            <input value={b.titolo} maxLength={300} onChange={(e) => cambia({ ...b, titolo: e.target.value })} />
          </label>
          {b.tipo === "video" && b.url.startsWith("/file/") && <Sottotitoli url={b.sottotitoli ?? ""} cambia={(sottotitoli) => cambia({ ...b, sottotitoli })} corsoId={corsoId} />}
          {b.tipo !== "file" && b.url !== "" && (
            <label className="campo">
              <span>Trascrizione</span>
              <textarea rows={3} style={{ minHeight: "4.5rem" }} value={b.trascrizione ?? ""} maxLength={20_000} onChange={(e) => cambia({ ...b, trascrizione: e.target.value })} />
              <small>Quello che si dice{b.tipo === "video" && ", e ciò che si vede se conta"}. L&apos;allievo la apre sotto {b.tipo === "video" ? "il video" : "l'audio"}.</small>
            </label>
          )}
          {!haAlternativa(b) && (
            <p className="messaggio avviso">
              Chi non sente non può seguire {b.tipo === "video" ? "questo video: aggiungi i sottotitoli o la trascrizione" : "questo audio: aggiungi la trascrizione"}.
            </p>
          )}
          {b.tipo === "video" && b.url !== "" && !b.url.startsWith("/file/") && <p className="nota">Controlla che il video abbia i sottotitoli in italiano: si aggiungono sul sito dove è pubblicato.</p>}
        </>
      );
    case "riquadro":
      return (
        <>
          <label className="campo">
            <span>Tipo di riquadro</span>
            <select value={b.stile} onChange={(e) => cambia({ ...b, stile: e.target.value as typeof b.stile })}>
              <option value="info">Da sapere</option>
              <option value="attenzione">Attenzione</option>
              <option value="esempio">Esempio</option>
            </select>
          </label>
          <AreaTesto nome="Testo" valore={b.testo} cambia={(testo) => cambia({ ...b, testo })} righe={4} />
        </>
      );
    case "espandibile":
      return (
        <>
          <label className="campo">
            <span>Titolo da cliccare</span>
            <input value={b.titolo} maxLength={300} onChange={(e) => cambia({ ...b, titolo: e.target.value })} />
          </label>
          <AreaTesto nome="Testo nascosto" valore={b.testo} cambia={(testo) => cambia({ ...b, testo })} righe={4} />
        </>
      );
    case "domanda":
      return (
        <>
          <p className="nota">Serve all&apos;allievo per controllare se ha capito. Non dà voto: per quello usa un esercizio.</p>
          <label className="campo">
            <span>Domanda</span>
            <input value={b.testo} maxLength={1000} onChange={(e) => cambia({ ...b, testo: e.target.value })} />
          </label>
          <fieldset className="piano pila" style={{ gap: ".5rem" }}>
            <legend>Risposte (spunta quelle giuste)</legend>
            {b.opzioni.map((o, i) => (
              <div key={o.id} className="riga-voce">
                <input
                  type="checkbox"
                  aria-label={`Risposta ${i + 1} giusta`}
                  checked={o.corretta}
                  onChange={(e) => cambia({ ...b, opzioni: b.opzioni.map((x) => (x.id === o.id ? { ...x, corretta: e.target.checked } : x)) })}
                />
                <input
                  aria-label={`Risposta ${i + 1}`}
                  value={o.testo}
                  maxLength={500}
                  onChange={(e) => cambia({ ...b, opzioni: b.opzioni.map((x) => (x.id === o.id ? { ...x, testo: e.target.value } : x)) })}
                />
                <button type="button" className="sottile solo-icona" disabled={b.opzioni.length <= 2} onClick={() => cambia({ ...b, opzioni: b.opzioni.filter((x) => x.id !== o.id) })}>
                  <Icona nome="cestino" />
                  <span className="solo-lettori">Togli la risposta {i + 1}</span>
                </button>
              </div>
            ))}
            <div>
              <button type="button" className="secondario piccolo" disabled={b.opzioni.length >= 10} onClick={() => cambia({ ...b, opzioni: [...b.opzioni, { id: nuovoId(), testo: "", corretta: false }] })}>
                <Icona nome="piu" /> Risposta
              </button>
            </div>
          </fieldset>
          <label className="campo">
            <span>Spiegazione dopo la risposta giusta</span>
            <textarea rows={2} style={{ minHeight: "3.5rem" }} value={b.spiegazione} maxLength={2000} onChange={(e) => cambia({ ...b, spiegazione: e.target.value })} />
          </label>
        </>
      );
  }
}

function Sottotitoli({ url, cambia, corsoId }: { url: string; cambia: (url: string) => void; corsoId: string }) {
  const riquadro = useFuocoPerso<HTMLDivElement>(url !== "");
  return (
    <div ref={riquadro}>
      {url ? (
        <p style={{ margin: 0 }}>
          Sottotitoli caricati.{" "}
          <button type="button" className="secondario piccolo" onClick={() => cambia("")}>
            Togli i sottotitoli
          </button>
        </p>
      ) : (
        <CaricaFile<{ url: string }>
          indirizzo={`/api/file?corso=${encodeURIComponent(corsoId)}`}
          nome="Sottotitoli"
          accetta=".vtt,.srt"
          aiuto="File .vtt o .srt: li creano i programmi di montaggio e YouTube Studio. Rileggi quelli automatici."
          prepara={async (file) => new File([sottotitoliInVtt(await file.text())], file.name.replace(/\.\w+$/, "") + ".vtt")}
          fatto={(dati) => cambia(dati.url)}
        />
      )}
    </div>
  );
}

/** File caricato oppure indirizzo https. */
function Sorgente({ url, cambia, corsoId, accetta, aiuto }: { url: string; cambia: (url: string, nome?: string) => void; corsoId: string; accetta: string; aiuto?: string }) {
  const caricato = url.startsWith("/file/");
  const riquadro = useFuocoPerso<HTMLDivElement>(caricato);
  return (
    <div className="zona-file" ref={riquadro}>
      {caricato ? (
        <p style={{ margin: 0 }}>
          File caricato.{" "}
          <a href={url} target="_blank" rel="noreferrer">
            Aprilo
          </a>{" "}
          <button type="button" className="secondario piccolo" onClick={() => cambia("")}>
            Cambia
          </button>
        </p>
      ) : (
        <>
          <CaricaFile<{ url: string; nome: string }>
            indirizzo={`/api/file?corso=${encodeURIComponent(corsoId)}`}
            nome="Carica dal computer"
            accetta={accetta}
            fatto={(dati) => cambia(dati.url, dati.nome)}
          />
          <label className="campo">
            <span>Oppure incolla un indirizzo</span>
            <input type="url" value={url} placeholder="https://" onChange={(e) => cambia(e.target.value.trim())} />
            {url && !urlAmmesso(url) ? <small className="errore">L&apos;indirizzo deve iniziare con https://</small> : aiuto && <small>{aiuto}</small>}
          </label>
        </>
      )}
    </div>
  );
}

/** Testo con i pulsanti per la formattazione minima. */
function AreaTesto({ nome, valore, cambia, righe }: { nome: string; valore: string; cambia: (v: string) => void; righe: number }) {
  const campo = useRef<HTMLTextAreaElement>(null);

  function inserisci(trasforma: (selezione: string) => string) {
    const area = campo.current!;
    const { selectionStart: da, selectionEnd: a } = area;
    const nuovo = trasforma(valore.slice(da, a));
    cambia(valore.slice(0, da) + nuovo + valore.slice(a));
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(da, da + nuovo.length);
    });
  }

  return (
    <div className="campo">
      <div className="formati" role="group" aria-label="Formattazione">
        <button type="button" className="secondario piccolo" onClick={() => inserisci((s) => `**${s || "testo"}**`)}>
          <strong>Grassetto</strong>
        </button>
        <button type="button" className="secondario piccolo" onClick={() => inserisci((s) => `*${s || "testo"}*`)}>
          <em>Corsivo</em>
        </button>
        <button type="button" className="secondario piccolo" onClick={() => inserisci((s) => (s || "voce").split("\n").map((r) => `- ${r}`).join("\n"))}>
          Elenco
        </button>
        <button type="button" className="secondario piccolo" onClick={() => inserisci((s) => `[${s || "testo del link"}](https://)`)}>
          Link
        </button>
      </div>
      <textarea ref={campo} aria-label={nome} rows={righe} maxLength={20_000} value={valore} onChange={(e) => cambia(e.target.value)} />
      <small>Una riga vuota separa i paragrafi.</small>
    </div>
  );
}
