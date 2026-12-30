import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { copertina } from "@/components/Copertina";
import CornicePubblica from "@/components/CornicePubblica";
import Icona, { ICONE_LEZIONE } from "@/components/Icona";
import Modulo from "@/components/Modulo";
import { testoInHtml } from "@/lib/didattica";
import { catalogo, getDb, leggiImpostazioni, notaIva, ordineAperto, strutturaCorso, type Offerta } from "@/lib/dominio";
import { data, MODALITA_CORSO, prezzo, TIPI_LEZIONE } from "@/lib/formato";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { leggiSessione } from "@/lib/sessione";
import { iscrivimi } from "../azioni";

export async function generateMetadata({ params }: { params: Promise<{ corsoId: string }> }): Promise<Metadata> {
  const [corso] = await catalogo(await getDb(), (await params).corsoId);
  return { title: corso?.titolo ?? "Corso", description: corso?.descrizione };
}

function Edizione({ offerta, azione }: { offerta: Offerta; azione: ReactNode }) {
  return (
    <li>
      <span className="principale">
        <strong>{offerta.stato === "attiva" ? "Inizi subito" : `Parte il ${data(offerta.data_inizio)}`}</strong>
        <small>
          {offerta.stato === "attiva" ? "Lezioni disponibili" : "In programma"} fino al {data(offerta.data_fine)}
        </small>
        {offerta.iscrizioni_al && offerta.aperta && <small>Iscrizioni entro il {data(offerta.iscrizioni_al)}</small>}
        {offerta.posti_liberi !== null && offerta.posti_liberi > 0 && <small>{offerta.posti_liberi === 1 ? "Ultimo posto" : `${offerta.posti_liberi} posti liberi`}</small>}
      </span>
      <span className="principale" style={{ flex: "none" }}>
        <strong className="prezzo">{prezzo(offerta.prezzo_centesimi)}</strong>
        {offerta.prezzo_centesimi > 0 && notaIva(offerta.iva) && <small>{notaIva(offerta.iva)}</small>}
      </span>
      <div style={{ flexBasis: "100%" }}>{azione}</div>
    </li>
  );
}

export default async function CorsoInCatalogo({ params }: { params: Promise<{ corsoId: string }> }) {
  const { corsoId } = await params;
  const db = await getDb();
  const [corso] = await catalogo(db, corsoId);
  if (!corso) notFound();
  const [sessione, moduli, { vendite }] = await Promise.all([leggiSessione(), strutturaCorso(corsoId, db, { soloPubblicate: true }), leggiImpostazioni(db)]);
  const allievo = sessione?.ruolo === "allievo" ? sessione : null;
  const [iscrizione, aperto] = allievo ? await Promise.all([iscrizioneAlCorso(allievo.id, corsoId), ordineAperto(allievo.id, corsoId, db)]) : [null, null];
  const segue = iscrizione !== null && iscrizione.stato !== "conclusa";
  const programma = moduli.filter((m) => m.lezioni.length > 0);
  const qui = `/catalogo/${corsoId}`;

  const azione = (o: Offerta) => {
    if (!o.aperta) return <p className="nota">Iscrizioni dal {data(o.iscrizioni_dal!)}</p>;
    if (o.posti_liberi === 0) return <p className="nota">Posti esauriti</p>;
    if (sessione && !allievo) return <p className="nota">Anteprima: qui gli allievi trovano il pulsante per iscriversi.</p>;
    if (!allievo) {
      return (
        <Link className="pulsante" href={`/${vendite.registrazioneAperta ? "registrazione" : "accesso"}?torna=${encodeURIComponent(o.prezzo_centesimi > 0 ? `/iscrizione/${o.id}` : qui)}`}>
          Iscriviti
        </Link>
      );
    }
    return o.prezzo_centesimi === 0 ? (
      <Modulo azione={iscrivimi} compatto invio="Iscriviti gratis" valori={{ edizioneId: o.id }} />
    ) : (
      <Link className="pulsante" href={`/iscrizione/${o.id}`}>
        Iscriviti a {prezzo(o.prezzo_centesimi)}
      </Link>
    );
  };

  return (
    <CornicePubblica dentro={sessione !== null} torna={qui} registrazione={vendite.registrazioneAperta}>
      <div className={`tema-${corso.tema}`}>
        <nav className="briciole" aria-label="Percorso">
          <Link href="/catalogo">Catalogo</Link>
        </nav>
        <header {...copertina(corso.copertina_id, "testata-corso")}>
          <h1>{corso.titolo}</h1>
          {corso.descrizione && <p className="sottotitolo">{corso.descrizione}</p>}
        </header>
        <div className="colonne">
          <div className="pila">
            {corso.obiettivi && (
              <section className="scheda">
                <h2>Cosa imparerai</h2>
                <div dangerouslySetInnerHTML={{ __html: testoInHtml(corso.obiettivi) }} />
              </section>
            )}
            {programma.length > 0 && (
              <section>
                <h2 style={{ marginTop: 0 }}>Programma</h2>
                {programma.map((m) => (
                  <div key={m.id} style={{ marginBottom: "1.25rem" }}>
                    <h3 style={{ marginBottom: ".5rem" }}>{m.titolo}</h3>
                    <ul className="elenco">
                      {m.lezioni.map((l) => (
                        <li key={l.id}>
                          <span className="tipo">
                            <Icona nome={ICONE_LEZIONE[l.tipo]!} />
                          </span>
                          <span className="principale">
                            <strong>{l.titolo}</strong>
                            <small>
                              {TIPI_LEZIONE[l.tipo]} · {l.durata_minuti} min
                            </small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            )}
          </div>
          <aside className="pila">
            <section>
              <h2 style={{ marginTop: 0 }}>Iscriviti</h2>
              {segue ? (
                <div className="scheda">
                  <p className="messaggio ok">Sei iscritto a questo corso.</p>
                  <br />
                  <Link className="pulsante" href={`/corsi/${corsoId}`}>
                    Vai al corso
                  </Link>
                </div>
              ) : aperto ? (
                <div className="scheda">
                  <p className="messaggio avviso">Hai un ordine da pagare: il posto è riservato.</p>
                  <br />
                  <Link className="pulsante" href={`/ordini/${aperto.id}`}>
                    Completa il pagamento
                  </Link>
                </div>
              ) : (
                <ul className="elenco">
                  {corso.offerte.map((o) => (
                    <Edizione key={o.id} offerta={o} azione={azione(o)} />
                  ))}
                </ul>
              )}
              {vendite.notaPrezzi && corso.offerte.some((o) => o.prezzo_centesimi > 0) && <p className="nota">{vendite.notaPrezzi}</p>}
            </section>
            <section className="scheda">
              <h2>In breve</h2>
              <dl>
                <dt>Durata</dt>
                <dd>{corso.ore_totali} ore</dd>
                <dt>Modalità</dt>
                <dd>{MODALITA_CORSO[corso.modalita]}</dd>
                <dt>Regione</dt>
                <dd>{corso.regione}</dd>
                {corso.riferimento_normativo && (
                  <>
                    <dt>Riferimento</dt>
                    <dd>{corso.riferimento_normativo}</dd>
                  </>
                )}
                <dt>Alla fine</dt>
                <dd>Attestato, se raggiungi i requisiti del corso</dd>
              </dl>
            </section>
          </aside>
        </div>
      </div>
    </CornicePubblica>
  );
}
