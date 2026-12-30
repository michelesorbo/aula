import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import Navigazione, { type Voce } from "@/components/Navigazione";
import { DA_FARE_ORDINI, getDb } from "@/lib/dominio";
import { EDIZIONI_VISIBILI, parametriVisibilita } from "@/lib/permessi";
import { leggiSessione, type Ruolo, type Sessione } from "@/lib/sessione";
import { esci } from "./accesso/azioni";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Aula", template: "%s · Aula" },
  description: "Piattaforma di erogazione corsi",
  applicationName: "Aula",
};

export const viewport: Viewport = { themeColor: "#0e3b36" };

// Scaricati quando si compila e serviti dall'app: il browser non chiama Google.
// globals.css li usa attraverso le due variabili.
const carattereTesto = Inter({ subsets: ["latin"], variable: "--carattere-testo" });
const carattereTitoli = Space_Grotesk({ subsets: ["latin"], variable: "--carattere-titoli" });

// Le voci con `dock` stanno anche nella barra in basso dei telefoni: tre per ruolo.
const OGGI: Voce = { testo: "Oggi", indirizzo: "/pannello", icona: "sole", dock: true };
const AGENDA: Voce = { testo: "Agenda", indirizzo: "/agenda", icona: "calendario" };
const EDIZIONI: Voce = { testo: "Edizioni", indirizzo: "/edizioni", icona: "persone", dock: true };
const NOTIFICHE: Voce = { testo: "Notifiche", indirizzo: "/notifiche", icona: "campana" };
const MENU: Record<Ruolo, Voce[]> = {
  allievo: [
    OGGI,
    { testo: "I miei corsi", breve: "Corsi", indirizzo: "/corsi", icona: "libro", dock: true },
    { testo: "Catalogo", indirizzo: "/catalogo", icona: "catalogo" },
    { testo: "I miei ordini", indirizzo: "/ordini", icona: "ricevuta" },
    { ...AGENDA, dock: true },
    { testo: "Attestati", indirizzo: "/attestati", icona: "attestato" },
    { testo: "Assistenza", indirizzo: "/assistenza", icona: "messaggio" },
    NOTIFICHE,
  ],
  docente: [
    OGGI,
    { testo: "Progettazione", indirizzo: "/progettazione", icona: "matita" },
    EDIZIONI,
    { testo: "Valutazioni", indirizzo: "/valutazioni", icona: "cerchioSpunta", dock: true },
    AGENDA,
    { testo: "Assistenza", indirizzo: "/assistenza", icona: "messaggio" },
    NOTIFICHE,
  ],
  amministratore: [
    OGGI,
    { testo: "Utenti", indirizzo: "/amministrazione/utenti", icona: "persona", dock: true },
    { testo: "Corsi", indirizzo: "/progettazione", icona: "matita" },
    EDIZIONI,
    { testo: "Ordini", indirizzo: "/ordini", icona: "ricevuta" },
    { testo: "Valutazioni", indirizzo: "/valutazioni", icona: "cerchioSpunta" },
    AGENDA,
    { testo: "Assistenza", indirizzo: "/assistenza", icona: "messaggio" },
    { testo: "Report", indirizzo: "/report", icona: "grafico" },
    { testo: "Registro attività", indirizzo: "/attivita", icona: "elenco" },
    { testo: "Layout attestati", indirizzo: "/amministrazione/layout-attestati", icona: "attestato" },
    { testo: "Impostazioni", indirizzo: "/amministrazione/impostazioni", icona: "ingranaggio" },
    NOTIFICHE,
  ],
  ispettore: [
    { testo: "Pannello", indirizzo: "/pannello", icona: "casa", dock: true },
    EDIZIONI,
    AGENDA,
    { testo: "Report", indirizzo: "/report", icona: "grafico", dock: true },
    { testo: "Registro attività", indirizzo: "/attivita", icona: "elenco" },
  ],
};

async function menu(sessione: Sessione): Promise<Voce[]> {
  const db = await getDb();
  const [c] = await db.query<{ notifiche: number; valutazioni: number; ordini: number; da_pagare: number }>(
    `SELECT (SELECT count(*)::int FROM notifiche WHERE utente_id = $2 AND letta_il IS NULL) AS notifiche,
            (SELECT count(*)::int FROM edizioni e JOIN corsi c ON c.id = e.corso_id
               JOIN (SELECT edizione_id FROM consegne WHERE esito = 'da_valutare'
                     UNION ALL SELECT edizione_id FROM tentativi_quiz WHERE stato = 'da_correggere') x ON x.edizione_id = e.id
              WHERE ${EDIZIONI_VISIBILI}) AS valutazioni,
            (SELECT count(*)::int FROM ordini WHERE allievo_id = $2) AS ordini,
            (SELECT count(*)::int FROM ordini o WHERE (o.stato = 'in_attesa' AND o.scade_il > now()
                AND (o.allievo_id = $2 OR ($1 = 'amministratore' AND o.metodo = 'bonifico'))) OR ($1 = 'amministratore' AND ${DA_FARE_ORDINI.recesso})) AS da_pagare`,
    parametriVisibilita(sessione),
  );
  const contatori: Record<string, number> = { "/notifiche": c!.notifiche, "/valutazioni": c!.valutazioni, "/ordini": c!.da_pagare };
  // Chi non ha mai fatto un ordine non vede la voce.
  return MENU[sessione.ruolo]
    .filter((v) => v.indirizzo !== "/ordini" || sessione.ruolo === "amministratore" || c!.ordini > 0)
    .map((v) => (v.indirizzo in contatori ? { ...v, contatore: contatori[v.indirizzo]! } : v));
}

export default async function Layout({ children }: { children: ReactNode }) {
  const sessione = await leggiSessione();
  const demo = !process.env.DATABASE_URL && (
    <aside className="avviso-demo" aria-label="Ambiente di prova">
      Ambiente dimostrativo: dati inventati, azzerati a ogni riavvio.
    </aside>
  );
  return (
    <html lang="it" className={`${carattereTesto.variable} ${carattereTitoli.variable}`}>
      <body>
        <a className="salta" href="#contenuto">
          Vai al contenuto
        </a>
        {sessione ? (
          <div className="app">
            {demo}
            <Navigazione
              voci={await menu(sessione)}
              nome={sessione.nome}
              ruolo={sessione.ruolo}
              uscita={
                <form action={esci}>
                  <button type="submit" className="secondario piccolo">
                    Esci
                  </button>
                </form>
              }
            />
            <main id="contenuto" tabIndex={-1}>
              {children}
            </main>
          </div>
        ) : (
          <>
            {demo}
            <main id="contenuto" className="esterno" tabIndex={-1}>
              {children}
            </main>
          </>
        )}
      </body>
    </html>
  );
}
