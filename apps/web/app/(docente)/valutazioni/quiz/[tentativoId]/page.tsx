import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo, Stato, Titolo } from "@/components/Pagina";
import Revisione from "@/components/Revisione";
import { getDb, leggiTentativo } from "@/lib/dominio";
import { dataOra, STATI_TENTATIVO } from "@/lib/formato";
import { FORMATO_UUID, richiediEdizione } from "@/lib/permessi";
import { correggi } from "../../azioni";

export const metadata: Metadata = { title: "Correzione" };

export default async function Correzione({ params }: { params: Promise<{ tentativoId: string }> }) {
  const { tentativoId } = await params;
  const db = await getDb();
  const tentativo = FORMATO_UUID.test(tentativoId) ? await leggiTentativo(tentativoId, db) : null;
  if (!tentativo) notFound();
  const { edizione, gestisce } = await richiediEdizione(tentativo.edizione_id);
  if (tentativo.stato === "in_corso") notFound();
  const [info] = await db.query<{ titolo: string; allievo: string }>(
    "SELECT l.titolo, a.nome AS allievo FROM lezioni l, allievi a WHERE l.quiz_id = $1 AND a.id = $2",
    [tentativo.quiz_id, tentativo.allievo_id],
  );
  const aperte = tentativo.domande.some((d) => d.tipo === "aperta");
  return (
    <>
      <Titolo
        titolo={info?.titolo ?? "Esercizio"}
        sotto={
          <>
            {info?.allievo} · tentativo {tentativo.numero}, consegnato il {dataOra(tentativo.inviato_il!)} · <Stato stato={tentativo.stato} testo={gestisce && tentativo.stato === "da_correggere" ? "Da correggere" : STATI_TENTATIVO[tentativo.stato]!} />
            {tentativo.punteggio !== null && ` ${tentativo.punteggio.toLocaleString("it-IT")} su 100 (soglia ${tentativo.soglia})`}
          </>
        }
        briciole={[
          ...(gestisce ? [["Valutazioni", "/valutazioni"] as [string, string]] : []),
          [`${edizione.corso} (${edizione.id})`, `/edizioni/${edizione.id}`],
          [info?.allievo ?? tentativo.allievo_id, `/edizioni/${edizione.id}/allievi/${tentativo.allievo_id}`],
        ]}
      />
      {gestisce && aperte ? (
        <Modulo azione={correggi} invio="Salva la correzione" valori={{ tentativoId: tentativo.id }}>
          <Revisione
            tentativo={tentativo}
            soluzioni
            campi={(id) => {
              const correzione = tentativo.correzioni[id];
              return (
                <div className="campi" style={{ marginTop: ".9rem" }}>
                  <Campo nome="Voto da 0 a 100">
                    <input type="number" name={`voto-${id}`} min={0} max={100} step={1} defaultValue={typeof correzione?.quota === "number" ? Math.round(correzione.quota * 100) : undefined} required />
                  </Campo>
                  <Campo nome="Commento per l'allievo" largo>
                    <textarea name={`commento-${id}`} maxLength={2000} rows={3} defaultValue={correzione?.commento ?? ""} />
                  </Campo>
                </div>
              );
            }}
          />
        </Modulo>
      ) : (
        <Revisione tentativo={tentativo} soluzioni />
      )}
    </>
  );
}
