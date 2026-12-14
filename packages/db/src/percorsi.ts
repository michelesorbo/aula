// Percorsi del repository, validi da qualunque processo (web, worker, server MCP, test).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

let radice: string | undefined;

/**
 * Cartella radice del repository Aula. Si cerca risalendo dalla cartella
 * corrente il package.json con `"name": "aula"`; AULA_RADICE la impone.
 */
export function radiceProgetto(): string {
  if (radice) return radice;
  if (process.env.AULA_RADICE) return (radice = path.resolve(process.env.AULA_RADICE));

  let cartella = process.cwd();
  for (;;) {
    const packageJson = path.join(cartella, "package.json");
    if (existsSync(packageJson)) {
      try {
        if (JSON.parse(readFileSync(packageJson, "utf8")).name === "aula") return (radice = cartella);
      } catch {
        // package.json illeggibile: si continua a risalire.
      }
    }
    const superiore = path.dirname(cartella);
    if (superiore === cartella) break;
    cartella = superiore;
  }
  throw new Error("Radice del progetto Aula non trovata: avviare il comando dal repository o impostare AULA_RADICE");
}
