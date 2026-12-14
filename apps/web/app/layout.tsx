import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { leggiSessione } from "@/lib/sessione";
import { esci } from "./accesso/azioni";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Aula", template: "%s · Aula" },
  description: "Piattaforma di erogazione corsi (ambiente dimostrativo)",
  applicationName: "Aula",
};

export const viewport: Viewport = { themeColor: "#1d4ed8" };

const ETICHETTE = { allievo: "allievo", docente: "docente", ispettore: "sola visione" } as const;

export default async function Layout({ children }: { children: ReactNode }) {
  const sessione = await leggiSessione();
  return (
    <html lang="it">
      <body>
        <header className="testata">
          <Link href="/" className="marchio">
            Aula
          </Link>
          <nav>
            {sessione?.ruolo === "allievo" && <Link href="/corsi">I miei corsi</Link>}
            {(sessione?.ruolo === "docente" || sessione?.ruolo === "ispettore") && <Link href="/edizioni">Edizioni</Link>}
          </nav>
          {sessione ? (
            <form action={esci}>
              <span>
                {sessione.nome} · {ETICHETTE[sessione.ruolo]}
              </span>
              <button className="secondario" type="submit">
                Esci
              </button>
            </form>
          ) : (
            <Link href="/accesso">Accedi</Link>
          )}
        </header>
        <div className="avviso-demo">Ambiente dimostrativo: tutti i dati sono inventati.</div>
        <main>{children}</main>
      </body>
    </html>
  );
}
