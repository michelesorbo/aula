import type { Metadata } from "next";
import Link from "next/link";
import { togliLayout, usaLayout } from "@/app/attestati/azioni";
import Modulo from "@/components/Modulo";
import { Stato } from "@/components/Pagina";
import { NuovoLayout, SchedaLayout } from "@/components/SchedaLayout";
import { contenutiMancanti, MODELLI_LAYOUT } from "@/lib/didattica";
import { getDb, layoutDelCorso, layoutPerCorso } from "@/lib/dominio";
import { richiediCorsoModificabile } from "@/lib/permessi";
import Intestazione from "../Intestazione";

export const metadata: Metadata = { title: "Attestato del corso" };

export default async function AttestatoCorso({ params }: { params: Promise<{ corsoId: string }> }) {
  const { corso } = await richiediCorsoModificabile((await params).corsoId);
  const db = await getDb();
  const [disponibili, inUso] = await Promise.all([layoutPerCorso(corso.id, db), layoutDelCorso(corso.id, db)]);
  const propri = disponibili.filter((l) => l.corso_id !== null);
  const piattaforma = disponibili.filter((l) => l.corso_id === null);
  const usa = (layoutId: string, testo = "Usa questo") => <Modulo azione={usaLayout} compatto stile="piccolo" invio={testo} valori={{ corsoId: corso.id, layoutId }} />;

  return (
    <>
      <Intestazione corso={corso} />
      <p className="messaggio info">
        {inUso === null
          ? "Il corso usa l'aspetto classico di Aula: l'amministratore non ha indicato un layout principale."
          : inUso.scelto
            ? `Gli attestati di questo corso usano "${inUso.nome}".`
            : `Il corso non ha scelto un layout: usa quello principale della piattaforma, "${inUso.nome}".`}{" "}
        Un cambio vale per gli attestati emessi da quel momento.
      </p>

      <h2>Layout di default</h2>
      <p className="nota">Li prepara l&apos;amministratore della piattaforma. Per adattarne uno, creane una copia qui sotto.</p>
      <ul className="griglia griglia-layout">
        {!piattaforma.some((l) => l.principale) && (
          <SchedaLayout
            nome="Classico di Aula"
            disegno={MODELLI_LAYOUT[0]!.disegno}
            scelta={inUso === null}
            etichette={inUso === null && <Stato stato="attiva" testo="In uso" />}
            nota="Si usa quando nessun layout è scelto. L'anteprima è indicativa."
          >
            {inUso !== null && usa("")}
          </SchedaLayout>
        )}
        {piattaforma.map((l) => {
          const attuale = inUso?.id === l.id;
          return (
            <SchedaLayout
              key={l.id}
              nome={l.nome}
              disegno={l.disegno}
              scelta={attuale}
              etichette={
                <>
                  {attuale && <Stato stato="attiva" testo="In uso" />}
                  {l.principale && <Stato stato="in_corso" testo="Principale" />}
                  {!l.predefinito && <Stato stato="archiviato" testo="Non più di default" />}
                </>
              }
              nota={l.principale && !inUso?.scelto ? "Se l'amministratore cambia il principale, cambia anche qui." : undefined}
            >
              {!attuale && usa(l.id)}
              {attuale && l.principale && !inUso.scelto && usa(l.id, "Fissa per questo corso")}
              {attuale && l.principale && inUso.scelto && usa("", "Segui sempre il principale")}
            </SchedaLayout>
          );
        })}
      </ul>

      <h2>Layout personalizzati di questo corso</h2>
      {propri.length === 0 ? (
        <p className="nota">Ancora nessuno.</p>
      ) : (
        <ul className="griglia griglia-layout">
          {propri.map((l) => {
            const attuale = inUso?.id === l.id;
            const mancanti = contenutiMancanti(l.disegno);
            return (
              <SchedaLayout
                key={l.id}
                nome={l.nome}
                disegno={l.disegno}
                scelta={attuale}
                etichette={attuale && <Stato stato="attiva" testo="In uso" />}
                nota={mancanti.length > 0 && `Per usarlo aggiungi: ${mancanti.join(", ")}.`}
              >
                {!attuale && mancanti.length === 0 && usa(l.id)}
                <Link className="pulsante secondario piccolo" href={`/progettazione/${corso.id}/attestato/${l.id}`}>
                  Modifica
                </Link>
                {!attuale && <Modulo azione={togliLayout} compatto stile="sottile piccolo" invio="Elimina" valori={{ layoutId: l.id }} conferma={`Eliminare il layout "${l.nome}"?`} />}
              </SchedaLayout>
            );
          })}
        </ul>
      )}
      <br />
      <NuovoLayout corsoId={corso.id} esistenti={disponibili} />
    </>
  );
}
