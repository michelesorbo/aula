import type { Metadata } from "next";
import type { ReactNode } from "react";
import { richiediCorsoModificabile } from "@/lib/permessi";

/** Aggiunge il corso al titolo delle sue pagine. */
export async function generateMetadata({ params }: { params: Promise<{ corsoId: string }> }): Promise<Metadata> {
  const { corso } = await richiediCorsoModificabile((await params).corsoId);
  return { title: { template: `%s · ${corso.titolo} · Aula`, default: corso.titolo } };
}

export default function LayoutCorso({ children }: { children: ReactNode }) {
  return children;
}
