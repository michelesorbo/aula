// Scrittura di archivi zip (deflate) per i pacchetti SCORM generati da Aula.
// Formato ZIP classico, senza ZIP64: basta fino a 4 GB e 65.535 file.
import { crc32, deflateRawSync } from "node:zlib";

export type FileZip = { nome: string; contenuto: Buffer | string };

// 1 gennaio 2026, formato data MS-DOS: lo stesso contenuto dà lo stesso zip.
const DATA_DOS = ((2026 - 1980) << 9) | (1 << 5) | 1;
const UTF8 = 0x0800;
// Già compressi: rifarlo non li riduce e tiene fermo il server per secondi.
const COMPRESSI = /\.(png|jpe?g|gif|webp|mp3|m4a|ogg|mp4|webm|pdf|zip|docx|xlsx|pptx|od[tsp]|woff2?)$/i;

export function creaZip(file: readonly FileZip[]): Buffer {
  const parti: Buffer[] = [];
  const indice: Buffer[] = [];
  let posizione = 0;
  for (const { nome, contenuto } of file) {
    const dati = typeof contenuto === "string" ? Buffer.from(contenuto, "utf8") : contenuto;
    const nomeFile = Buffer.from(nome, "utf8");
    const compressi = COMPRESSI.test(nome) ? dati : deflateRawSync(dati);
    const usaCompressi = compressi.length < dati.length;
    const corpo = usaCompressi ? compressi : dati;

    const comune = Buffer.alloc(26);
    comune.writeUInt16LE(20, 0); // versione necessaria
    comune.writeUInt16LE(UTF8, 2);
    comune.writeUInt16LE(usaCompressi ? 8 : 0, 4);
    comune.writeUInt16LE(0, 6); // ora
    comune.writeUInt16LE(DATA_DOS, 8);
    comune.writeUInt32LE(crc32(dati), 10);
    comune.writeUInt32LE(corpo.length, 14);
    comune.writeUInt32LE(dati.length, 18);
    comune.writeUInt16LE(nomeFile.length, 22);
    comune.writeUInt16LE(0, 24); // campi extra

    parti.push(Buffer.from("PK\x03\x04", "latin1"), comune, nomeFile, corpo);
    const coda = Buffer.alloc(14);
    coda.writeUInt32LE(posizione, 10); // gli altri campi restano a zero
    indice.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), comune, coda, nomeFile);
    posizione += 4 + comune.length + nomeFile.length + corpo.length;
  }
  const centrale = Buffer.concat(indice);
  const fine = Buffer.alloc(22);
  fine.write("PK\x05\x06", 0, "latin1");
  fine.writeUInt16LE(file.length, 8);
  fine.writeUInt16LE(file.length, 10);
  fine.writeUInt32LE(centrale.length, 12);
  fine.writeUInt32LE(posizione, 16);
  return Buffer.concat([...parti, centrale, fine]);
}
