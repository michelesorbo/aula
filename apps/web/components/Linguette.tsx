"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Schede di navigazione. È attiva `scelta`, altrimenti la voce con l'indirizzo più lungo che corrisponde. */
export function Linguette({ nome, voci, scelta }: { nome: string; voci: Array<[testo: string, indirizzo: string]>; scelta?: string }) {
  const percorso = decodeURI(usePathname());
  const attiva = voci.find(([, i]) => i === scelta) ?? voci.filter(([, i]) => percorso === i || percorso.startsWith(`${i}/`)).sort((a, b) => b[1].length - a[1].length)[0];
  return (
    <nav className="linguette non-stampare" aria-label={nome}>
      {voci.map((v) => (
        <Link key={v[1]} href={v[1]} aria-current={v === attiva ? "page" : undefined}>
          {v[0]}
        </Link>
      ))}
    </nav>
  );
}
