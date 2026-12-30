import { Campo, Spunta } from "@/components/Pagina";
import RegoleCorso from "@/components/RegoleCorso";
import type { DatiCorso } from "@/lib/dominio";

const TEMI = ["blu", "verde", "ambra", "corallo", "viola", "ardesia"];

/** Nel modulo breve di creazione le impostazioni meno usate restano chiuse. */
export default function CampiCorso({ corso, breve }: { corso?: DatiCorso; breve?: boolean }) {
  const avanzate = (
    <div className="pila">
      <div className="campi">
        <Campo nome="Modalità">
          <select name="modalita" defaultValue={corso?.modalita ?? "mista"}>
            <option value="mista">Mista</option>
            <option value="presenza">In presenza</option>
            <option value="videoconferenza">Videoconferenza</option>
            <option value="e-learning">E-learning</option>
          </select>
        </Campo>
        <Campo nome="Frequenza minima (%)" aiuto="Serve per l'attestato. I corsi sicurezza chiedono il 90%.">
          <input type="number" name="soglia_frequenza" min={0} max={100} defaultValue={corso?.soglia_frequenza ?? 90} required />
        </Campo>
        <Campo nome="Ore di teoria" aiuto="Servono a controllare la quota di formazione a distanza. Vuoto: controllo non fatto.">
          <input type="number" name="ore_teoria" min={0} max={2000} defaultValue={corso?.ore_teoria ?? ""} />
        </Campo>
        <Campo nome="Test previsti">
          <input type="number" name="test_previsti" min={0} max={100} defaultValue={corso?.test_previsti ?? 1} required />
        </Campo>
        <Campo nome="Riferimento normativo" aiuto="Compare sull'attestato, se lo scrivi." largo>
          <input name="riferimento_normativo" defaultValue={corso?.riferimento_normativo} maxLength={500} />
        </Campo>
        <Campo nome="Obiettivi" aiuto="Uno per riga, con un trattino davanti." largo>
          <textarea name="obiettivi" defaultValue={corso?.obiettivi} />
        </Campo>
      </div>
      <Spunta nome="sequenziale" attiva={corso?.sequenziale ?? false} testo="Lezioni in ordine obbligato" aiuto="L'allievo apre una lezione solo dopo aver completato le precedenti obbligatorie." />
      <RegoleCorso
        iniziali={{
          sicurezza_lavoro: corso?.sicurezza_lavoro ?? false,
          verifica_con_frequenza: corso?.verifica_con_frequenza ?? false,
          presa_visione: corso?.presa_visione ?? false,
          modalita: corso?.modalita ?? "mista",
        }}
      />
      <Spunta nome="regolamentato" attiva={corso?.regolamentato ?? false} testo="Percorso per una professione regolamentata" aiuto="Cambia le quote di formazione a distanza ammesse." />
      {!breve && (
        <details className="apribile" open={corso?.sicurezza_lavoro}>
          <summary>Scheda progettuale</summary>
          <p className="nota">Serve ai corsi sulla sicurezza. Gli altri elementi della scheda li compila Aula.</p>
          <div className="campi">
            <Campo nome="Responsabile del progetto formativo" aiuto="Firma il verbale della verifica finale.">
              <input name="responsabile" defaultValue={corso?.progetto.responsabile} maxLength={200} />
            </Campo>
            <Campo nome="Tutor di contenuto" aiuto="Risponde ai dubbi sugli argomenti.">
              <input name="tutor_contenuto" defaultValue={corso?.progetto.tutorContenuto} maxLength={200} />
            </Campo>
            <Campo nome="Tutor di processo" aiuto="Aiuta a usare la piattaforma.">
              <input name="tutor_processo" defaultValue={corso?.progetto.tutorProcesso} maxLength={200} />
            </Campo>
            <Campo nome="Sviluppatore della piattaforma" aiuto="Prepara il corso su Aula e ne cura la parte tecnica.">
              <input name="sviluppatore" defaultValue={corso?.progetto.sviluppatore} maxLength={200} />
            </Campo>
            <Campo nome="Autori dei contenuti" aiuto="Chi ha scritto le lezioni di ogni modulo, uno per riga." largo>
              <textarea name="autori" defaultValue={corso?.progetto.autori} rows={3} maxLength={2000} />
            </Campo>
            <Campo nome="Requisiti di ingresso" aiuto="Titoli o competenze per iscriversi. Vuoto: nessuno." largo>
              <textarea name="requisiti_ingresso" defaultValue={corso?.progetto.requisitiIngresso} rows={2} maxLength={1000} />
            </Campo>
          </div>
        </details>
      )}
    </div>
  );
  return (
    <>
      <div className="campi">
        <Campo nome="Titolo" largo>
          <input name="titolo" defaultValue={corso?.titolo} maxLength={200} required />
        </Campo>
        <Campo nome="Descrizione" aiuto="Due righe: cosa saprà fare chi lo segue." largo>
          <textarea name="descrizione" defaultValue={corso?.descrizione} rows={3} />
        </Campo>
        <Campo nome="Regione">
          <select name="regione" defaultValue={corso?.regione ?? "Piemonte"}>
            <option>Calabria</option>
            <option>Campania</option>
            <option>Piemonte</option>
          </select>
        </Campo>
        <Campo nome="Tipo">
          <select name="tipo" defaultValue={corso?.tipo ?? "autofinanziato"}>
            <option value="autofinanziato">Autofinanziato</option>
            <option value="finanziato">Finanziato</option>
            <option value="riconosciuto">Riconosciuto</option>
          </select>
        </Campo>
        <Campo nome="Ore totali">
          <input type="number" name="ore_totali" min={1} max={2000} defaultValue={corso?.ore_totali ?? 8} required />
        </Campo>
        {breve ? (
          <input type="hidden" name="stato" value="bozza" />
        ) : (
          <Campo nome="Stato" aiuto="In bozza non lo vede nessun allievo.">
            <select name="stato" defaultValue={corso?.stato}>
              <option value="bozza">Bozza</option>
              <option value="pubblicato">Pubblicato</option>
              <option value="archiviato">Archiviato</option>
            </select>
          </Campo>
        )}
      </div>
      <fieldset className="piano">
        <legend>Colore della copertina</legend>
        <div className="scelta-tema">
          {TEMI.map((t) => (
            <label key={t} className={`tema-${t}`}>
              <input type="radio" name="tema" value={t} defaultChecked={(corso?.tema ?? "blu") === t} />
              <span>
                <span className="solo-lettori">{t}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="nota">{breve ? "Dopo aver creato il corso puoi aggiungere un'immagine, in Impostazioni." : "Si vede quando non c'è un'immagine, e nelle icone del corso."}</p>
      </fieldset>
      {breve ? (
        <details className="apribile">
          <summary>Altre impostazioni</summary>
          {avanzate}
        </details>
      ) : (
        avanzate
      )}
    </>
  );
}
