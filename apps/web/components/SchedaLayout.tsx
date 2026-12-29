import type { ReactNode } from "react";
import FoglioAttestato from "@/components/FoglioAttestato";
import Modulo from "@/components/Modulo";
import { Campo } from "@/components/Pagina";
import { MODELLI_LAYOUT, valoriEsempio, type Disegno } from "@/lib/didattica";
import type { Layout } from "@/lib/dominio";
import { nuovoLayout } from "@/app/attestati/azioni";

/** Miniatura di un layout con nome, etichette e comandi. Senza `disegno` è l'aspetto classico di Aula. */
export function SchedaLayout({ nome, disegno, etichette, nota, scelta, children }: { nome: string; disegno: Disegno; etichette?: ReactNode; nota?: ReactNode; scelta?: boolean; children?: ReactNode }) {
  return (
    <li className={`scheda scheda-layout ${scelta ? "scelta" : ""}`}>
      <div className="miniatura">
        <FoglioAttestato disegno={disegno} valori={valoriEsempio(disegno)} miniatura />
      </div>
      <h3>{nome}</h3>
      {etichette && <p className="azioni">{etichette}</p>}
      {nota && <p className="nota">{nota}</p>}
      {children && <div className="azioni">{children}</div>}
    </li>
  );
}

/** Crea un layout partendo da un modello di Aula o dalla copia di uno esistente. */
export function NuovoLayout({ corsoId, esistenti }: { corsoId?: string; esistenti: Layout[] }) {
  return (
    <section className="scheda">
      <h2>Nuovo layout</h2>
      <Modulo azione={nuovoLayout} invio="Crea e apri l'editor" valori={corsoId ? { corsoId } : {}}>
        <div className="campi">
          <Campo nome="Nome" aiuto="Serve a riconoscerlo: non si stampa.">
            <input name="nome" maxLength={120} required />
          </Campo>
          <Campo nome="Parti da" aiuto="Poi cambi testi, loghi, colori e posizioni.">
            <select name="base">
              {esistenti.length > 0 && (
                <optgroup label="Copia di un layout">
                  {esistenti.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Modelli di Aula">
                {MODELLI_LAYOUT.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}
                  </option>
                ))}
              </optgroup>
            </select>
          </Campo>
        </div>
      </Modulo>
    </section>
  );
}
