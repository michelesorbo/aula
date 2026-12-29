import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import FoglioAttestato from "@/components/FoglioAttestato";
import { Titolo } from "@/components/Pagina";
import PulsanteStampa from "@/components/PulsanteStampa";
import { MODALITA_ATTESTATO, valoriAttestato } from "@/lib/attestati";
import { getDb, leggiAttestato } from "@/lib/dominio";
import { data } from "@/lib/formato";
import { trovaEdizione } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Attestato" };

export default async function PaginaAttestato({ params }: { params: Promise<{ attestatoId: string }> }) {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
  const a = await leggiAttestato((await params).attestatoId, await getDb());
  if (!a) notFound();
  // L'allievo vede solo il proprio; lo staff quelli delle edizioni di competenza.
  if (sessione.ruolo === "allievo" ? a.allievo_id !== sessione.id : !(await trovaEdizione(sessione, a.edizione_id))) notFound();
  const { ente, allievo, corso, luogo } = a.dati;
  const base = process.env.AULA_URL || `http://${(await headers()).get("host") ?? "localhost:3000"}`;
  const verifica = new URL("/verifica", base).toString();
  const testata = (
    <>
      <Titolo
        titolo={`Attestato ${a.id}`}
        briciole={sessione.ruolo === "allievo" ? [["Attestati", "/attestati"]] : [["Edizione", `/edizioni/${a.edizione_id}/attestati`]]}
      >
        <PulsanteStampa />
      </Titolo>
      {a.revocato_il && (
        <p className="messaggio errore" style={{ marginBottom: "1rem" }}>
          Revocato il {data(a.revocato_il)}: {a.motivo_revoca}
        </p>
      )}
    </>
  );
  if (a.layout) {
    const { disegno } = a.layout;
    return (
      <>
        {/* In stampa resta solo il foglio, a tutta pagina e con l'orientamento del layout. */}
        <style>{`@media print { @page { size: A4 ${disegno.orientamento === "verticale" ? "portrait" : "landscape"}; margin: 0 } }`}</style>
        <div className="non-stampare">{testata}</div>
        <FoglioAttestato disegno={disegno} valori={valoriAttestato(a, verifica)} revocato={a.revocato_il !== null} />
      </>
    );
  }
  return (
    <>
      {testata}
      <article className="attestato">
        {a.revocato_il && <div className="revocato">REVOCATO</div>}
        <p>
          <strong>{ente.nome}</strong>
          <br />
          {[ente.sede, ente.codiceFiscale && `C.F. / P. IVA ${ente.codiceFiscale}`].filter(Boolean).join(" · ")}
        </p>
        <h1>Attestato di formazione</h1>
        <p>Si attesta che</p>
        <p className="nome">{allievo.nome}</p>
        <p>
          codice fiscale {allievo.codiceFiscale}
          {allievo.dataNascita && `, data di nascita ${data(allievo.dataNascita)}`}
          {allievo.luogoNascita && `, luogo di nascita ${allievo.luogoNascita}`}
        </p>
        <p>ha frequentato il corso e superato le verifiche previste</p>
        <h2 style={{ fontSize: "1.45rem", margin: "1rem 0 .4rem" }}>{corso.titolo}</h2>
        <p>
          {corso.ore} ore, {MODALITA_ATTESTATO[corso.modalita]}, dal {data(corso.dal)} al {data(corso.al)}
        </p>
        {corso.riferimentoNormativo && <p>{corso.riferimentoNormativo}</p>}
        <div className="firme">
          <p>
            {[luogo, data(a.emesso_il)].filter(Boolean).join(", ")}
            <br />
            <span className="nota">
              Numero {a.id}
              <br />
              Codice di verifica <strong>{a.codice_verifica}</strong>
              <br />
              {verifica}
            </span>
          </p>
          <p className="firma">
            {ente.legaleRappresentante || "Il legale rappresentante"}
            <br />
            <span className="nota">Legale rappresentante</span>
          </p>
        </div>
      </article>
    </>
  );
}
