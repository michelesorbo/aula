import type { RigaReportFrequenza } from "@/lib/dominio";
import { data, giaContati } from "@/lib/formato";

/** Collegamenti di un allievo, uno per riga, con giorno, fascia oraria e durata (CAL-04). */
export default function TabellaFrequenza({ righe }: { righe: readonly RigaReportFrequenza[] }) {
  if (righe.length === 0) return <p>Nessun collegamento registrato.</p>;
  return (
    <div className="tabella">
      <table>
        <thead>
          <tr>
            <th>Giorno</th>
            <th>Fascia oraria</th>
            <th className="numero">Minuti</th>
            <th>Modalità</th>
            <th>Attività</th>
          </tr>
        </thead>
        <tbody>
          {righe.map((r, i) => (
            <tr key={i}>
              <td>{data(r.giorno)}</td>
              <td>{r.fasciaOraria}</td>
              <td className="numero">{r.durataMinuti}</td>
              <td>{r.modalita}</td>
              <td>{r.attivita}{giaContati(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
