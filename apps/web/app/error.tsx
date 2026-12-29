"use client";

import { useEffect } from "react";
import { Vuoto } from "@/components/Pagina";

export default function Errore({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Vuoto titolo="Qualcosa non ha funzionato" azione={<button onClick={() => retry()}>Riprova</button>}>
      Se succede ancora, scrivi alla segreteria dicendo cosa stavi facendo.
    </Vuoto>
  );
}
