import type { Metadata } from "next";
import Modulo from "@/components/Modulo";
import { Campo, Stato, Titolo } from "@/components/Pagina";
import { getDb } from "@/lib/dominio";
import { dataOra, iniziali } from "@/lib/formato";
import { richiediDiscussione } from "@/lib/letture";
import { richiediRuolo } from "@/lib/sessione";
import { cambiaChiusura, rispondi } from "../azioni";

export async function generateMetadata({ params }: { params: Promise<{ discussioneId: string }> }): Promise<Metadata> {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
  return { title: (await richiediDiscussione(sessione, (await params).discussioneId)).titolo };
}

export default async function PaginaDiscussione({ params }: { params: Promise<{ discussioneId: string }> }) {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
  const d = await richiediDiscussione(sessione, (await params).discussioneId);
  const db = await getDb();
  const messaggi = await db.query<{ id: string; autore: string; staff: boolean; testo: string; inviato_il: Date }>(
    `SELECT m.id::text, u.nome AS autore, u.ruolo <> 'allievo' AS staff, m.testo, m.inviato_il
       FROM messaggi m JOIN utenti u ON u.id = m.autore_id WHERE m.discussione_id = $1 ORDER BY m.id`,
    [d.id],
  );
  const briciole: Array<[string, string]> =
    d.tipo === "assistenza" ? [["Assistenza", "/assistenza"]] : sessione.ruolo === "allievo" ? [[d.corso, `/corsi/${d.corso_id}`]] : [[d.corso, `/edizioni/${d.edizione_id}/comunicazioni`]];
  const puoChiudere = sessione.ruolo !== "ispettore" && (sessione.ruolo !== "allievo" || d.autore_id === sessione.id);

  return (
    <>
      <Titolo titolo={d.titolo} sotto={`${d.tipo === "forum" ? "Discussione della classe" : "Richiesta di assistenza"} · ${d.corso}`} briciole={briciole}>
        {d.chiusa && <Stato stato="conclusa" testo="Chiusa" />}
        {puoChiudere && <Modulo azione={cambiaChiusura} invio={d.chiusa ? "Riapri" : "Chiudi"} valori={{ discussioneId: d.id }} stile="secondario piccolo" compatto />}
      </Titolo>
      <ul className="messaggi">
        {messaggi.map((m) => (
          <li key={m.id}>
            <span className="faccia" aria-hidden="true">
              {iniziali(m.autore)}
            </span>
            <article className={`bolla ${m.staff ? "staff" : ""}`}>
              <header>
                <strong>{m.autore}</strong> · {dataOra(m.inviato_il)}
              </header>
              {m.testo}
            </article>
          </li>
        ))}
      </ul>
      {!d.chiusa && sessione.ruolo !== "ispettore" && (
        <div className="scheda">
          <Modulo azione={rispondi} invio="Invia risposta" valori={{ discussioneId: d.id }} svuota>
            <Campo nome="La tua risposta">
              <textarea name="testo" maxLength={5000} required />
            </Campo>
          </Modulo>
        </div>
      )}
    </>
  );
}
