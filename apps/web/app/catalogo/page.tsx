import type { Metadata } from "next";
import Link from "next/link";
import { copertina } from "@/components/Copertina";
import CornicePubblica from "@/components/CornicePubblica";
import { Campo, Titolo, Vuoto } from "@/components/Pagina";
import { catalogo, getDb, leggiImpostazioni, type Offerta } from "@/lib/dominio";
import { data, MODALITA_CORSO, prezzo } from "@/lib/formato";
import { leggiSessione } from "@/lib/sessione";

export const metadata: Metadata = { title: "Catalogo dei corsi" };

function riepilogo(offerte: Offerta[]): { costo: string; quando: string } {
  const prezzi = [...new Set(offerte.map((o) => o.prezzo_centesimi))].sort((a, b) => a - b);
  const prima = offerte[0]!;
  return {
    costo: `${prezzi.length > 1 && prezzi[0]! > 0 ? "da " : ""}${prezzo(prezzi[0]!)}${prezzi.length > 1 && prezzi[0] === 0 ? " o a pagamento" : ""}`,
    quando: offerte.every((o) => o.posti_liberi === 0)
      ? "Posti esauriti"
      : offerte.some((o) => o.stato === "attiva" && o.aperta && o.posti_liberi !== 0)
        ? "Inizi subito"
        : `Dal ${data(prima.data_inizio)}`,
  };
}

export default async function Catalogo({ searchParams }: { searchParams: Promise<{ cerca?: string }> }) {
  const { cerca } = await searchParams;
  const testo = typeof cerca === "string" ? cerca.trim().slice(0, 100) : "";
  const db = await getDb();
  const [sessione, tutti, { ente, vendite }] = await Promise.all([leggiSessione(), catalogo(db), leggiImpostazioni(db)]);
  const corsi = tutti.filter((c) => `${c.titolo} ${c.descrizione} ${c.regione}`.toLocaleLowerCase("it").includes(testo.toLocaleLowerCase("it")));
  return (
    <CornicePubblica dentro={sessione !== null} torna="/catalogo" registrazione={vendite.registrazioneAperta}>
      <Titolo titolo="Catalogo dei corsi" sotto={`I corsi di ${ente.nome} a cui puoi iscriverti in autonomia.`} />
      {tutti.length > 3 && (
        <form className="filtri" role="search">
          <div className="cerca">
            <Campo nome="Cerca">
              <input type="search" name="cerca" defaultValue={testo} placeholder="Titolo o argomento" />
            </Campo>
          </div>
          <button type="submit" className="secondario">
            Cerca
          </button>
        </form>
      )}
      {corsi.length === 0 && <Vuoto titolo={testo ? "Nessun corso trovato" : "Nessun corso con iscrizioni aperte"}>{testo ? "Prova con un'altra parola." : "Torna a trovarci, o chiedi alla segreteria."}</Vuoto>}
      <div className="griglia">
        {corsi.map((c) => {
          const { costo, quando } = riepilogo(c.offerte);
          return (
            <article key={c.id} className={`scheda-corso tema-${c.tema}`}>
              <div {...copertina(c.copertina_id)}>
                <h3>
                  <Link href={`/catalogo/${c.id}`}>{c.titolo}</Link>
                </h3>
              </div>
              <div className="corpo">
                {c.descrizione && <p>{c.descrizione}</p>}
                <p className="nota">
                  {c.ore_totali} ore · {MODALITA_CORSO[c.modalita]}
                </p>
                <p className="riga-prezzo">
                  <strong className="prezzo">{costo}</strong>
                  <span className="etichetta neutra">{quando}</span>
                </p>
              </div>
            </article>
          );
        })}
      </div>
      {vendite.notaPrezzi && corsi.some((c) => c.offerte.some((o) => o.prezzo_centesimi > 0)) && <p className="nota">{vendite.notaPrezzi}</p>}
    </CornicePubblica>
  );
}
