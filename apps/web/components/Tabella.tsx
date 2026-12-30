import type { ReactNode } from "react";

/**
 * Riquadro che fa scorrere di lato una tabella larga. Riceve il fuoco perché
 * sui telefoni e con lo zoom si possa scorrere anche con le frecce (WCAG 2.1.1).
 */
export default function Tabella({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <div className="tabella" role="region" aria-label={nome} tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}
