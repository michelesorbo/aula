import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Stato, Titolo } from "@/components/Pagina";
import { getDb, postaAttiva } from "@/lib/dominio";
import { data, dataOra, NOMI_RUOLO, STATI_EDIZIONE } from "@/lib/formato";
import { richiediRuolo, type Ruolo } from "@/lib/sessione";
import { cambiaStato, invita, invitaPerEmail, modificaUtente } from "../../azioni";
import CampiUtente, { type ValoriUtente } from "../../CampiUtente";

// Il codice e non il nome: il titolo resta nella cronologia del browser.
export async function generateMetadata({ params }: { params: Promise<{ utenteId: string }> }): Promise<Metadata> {
  return { title: `Utente ${(await params).utenteId}` };
}

type Riga = ValoriUtente & { id: string; nome: string; ruolo: Ruolo; stato: string; accede: boolean; verificata: boolean; ultimo_accesso: Date | null; creato_il: Date };

export default async function PaginaUtente({ params, searchParams }: { params: Promise<{ utenteId: string }>; searchParams: Promise<{ nuovo?: string }> }) {
  const sessione = await richiediRuolo("amministratore");
  const { utenteId } = await params;
  const { nuovo } = await searchParams;
  const db = await getDb();
  const [utente] = await db.query<Riga>(
    `SELECT u.id, u.nome, u.email, u.ruolo, u.stato, u.password_hash IS NOT NULL AS accede, u.email_verificata_il IS NOT NULL AS verificata, u.ultimo_accesso, u.creato_il, u.ambito_regione,
            u.valido_fino::text, a.codice_fiscale, a.data_nascita::text, a.luogo_nascita, a.telefono
       FROM utenti u LEFT JOIN allievi a ON a.id = u.id WHERE u.id = $1`,
    [utenteId],
  );
  if (!utente) notFound();
  const edizioni = await db.query<{ id: string; corso: string; stato: string; data_inizio: string; data_fine: string }>(
    `SELECT e.id, c.titolo AS corso, e.stato, e.data_inizio::text, e.data_fine::text FROM edizioni e JOIN corsi c ON c.id = e.corso_id
      WHERE e.docente_id = $1 OR EXISTS (SELECT 1 FROM iscrizioni i WHERE i.edizione_id = e.id AND i.allievo_id = $1) ORDER BY e.data_inizio DESC`,
    [utenteId],
  );
  const attivo = utente.stato === "attivo";

  return (
    <>
      <Titolo titolo={utente.nome} sotto={`${NOMI_RUOLO[utente.ruolo]} · ${utente.id} · creato il ${data(utente.creato_il)}`} briciole={[["Utenti", "/amministrazione/utenti"]]}>
        {!attivo && <Stato stato="sospeso" testo="Sospeso" />}
      </Titolo>
      {nuovo && !utente.accede && <p className="messaggio ok">Utente creato. Ora manda il link di primo accesso.</p>}
      <div className="colonne" style={{ marginTop: "1rem" }}>
        <div className="pila">
          <section className="scheda">
            <h2>Dati</h2>
            <Modulo azione={modificaUtente} invio="Salva" valori={{ utenteId }}>
              <CampiUtente ruolo={utente.ruolo} valori={utente} />
            </Modulo>
          </section>
          {edizioni.length > 0 && (
            <section>
              <h2 style={{ marginTop: 0 }}>{utente.ruolo === "docente" ? "Edizioni in cui insegna" : "Iscrizioni"}</h2>
              <ul className="elenco">
                {edizioni.map((e) => (
                  <li key={e.id}>
                    <span className="principale">
                      <Link href={utente.ruolo === "allievo" ? `/edizioni/${e.id}/allievi/${utente.id}` : `/edizioni/${e.id}`}>{e.corso}</Link>
                      <small>
                        {e.id} · {data(e.data_inizio)} – {data(e.data_fine)}
                      </small>
                    </span>
                    <Stato stato={e.stato} testo={STATI_EDIZIONE[e.stato]!} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="pila">
          <section className="scheda">
            <h2>Accesso</h2>
            <p>
              {utente.accede ? "Ha già scelto una password." : "Non ha ancora una password."}{" "}
              {utente.ultimo_accesso ? `Ultimo accesso: ${dataOra(utente.ultimo_accesso)}.` : "Non è mai entrato."}
            </p>
            {postaAttiva() && attivo && (
              <>
                <p className="nota">Indirizzo email {utente.verificata ? "confermato" : "non ancora confermato"}.</p>
                <Modulo azione={invitaPerEmail} invio={utente.accede ? "Manda per email il link per cambiare password" : "Manda per email il link di primo accesso"} valori={{ utenteId }} />
              </>
            )}
            <Modulo azione={invita} invio={utente.accede ? "Link per cambiare password" : "Crea link di primo accesso"} valori={{ utenteId }} stile="secondario" />
          </section>
          {utente.id !== sessione.id && (
            <section className="scheda">
              <h2>{attivo ? "Sospendi" : "Riattiva"}</h2>
              <p>{attivo ? "Chiude subito ogni sessione e impedisce l'accesso. Registri e attestati restano." : "L'utente potrà accedere di nuovo con la sua password."}</p>
              <Modulo
                azione={cambiaStato}
                invio={attivo ? "Sospendi account" : "Riattiva account"}
                valori={{ utenteId }}
                stile={attivo ? "pericolo" : "secondario"}
                {...(attivo ? { conferma: `Sospendere ${utente.nome}?` } : {})}
              />
            </section>
          )}
        </div>
      </div>
    </>
  );
}
