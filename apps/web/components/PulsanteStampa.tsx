"use client";

export default function PulsanteStampa() {
  return (
    <button type="button" className="secondario" onClick={() => window.print()}>
      Stampa o salva in PDF
    </button>
  );
}
