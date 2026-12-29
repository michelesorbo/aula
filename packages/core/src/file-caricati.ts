// Dove stanno i file caricati (materiali, consegne, copertine, loghi). Li scrive
// l'app web, li copia il backup notturno.
import path from "node:path";
import { radiceProgetto } from "../../db/src/percorsi.ts";

export const cartellaFile = (): string => path.resolve(radiceProgetto(), process.env.CARTELLA_FILE || path.join(".aula", "file"));
