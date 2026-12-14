// BOZZA DIDATTICA (Lezione 1). Da completare e rivedere nel laboratorio.
// Firma dei webhook BigBlueButton, come da documentazione:
//   checksum = sha<1|256|384|512>(callbackURL + corpo + segreto condiviso)
// https://docs.bigbluebutton.org/development/webhooks/
import { createHash, timingSafeEqual } from "node:crypto";

const ALGORITMO_PER_LUNGHEZZA: Record<number, string> = {
  40: "sha1",
  64: "sha256",
  96: "sha384",
  128: "sha512",
};

export function verificaChecksumWebhook(
  callbackUrl: string,
  corpo: string,
  checksum: string,
  segreto: string,
): boolean {
  const algoritmo = ALGORITMO_PER_LUNGHEZZA[checksum.length];
  if (!algoritmo || !/^[0-9a-f]+$/i.test(checksum)) return false;

  const atteso = createHash(algoritmo)
    .update(callbackUrl + corpo + segreto)
    .digest();
  const ricevuto = Buffer.from(checksum, "hex");
  return atteso.length === ricevuto.length && timingSafeEqual(atteso, ricevuto);
}
