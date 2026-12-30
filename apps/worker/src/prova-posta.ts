// Controlla il servizio email prima di affidargli i link di accesso.
//   npm run prova-posta -w @aula/worker -- --dkim=<selettore>               solo controlli, non spedisce
//   npm run prova-posta -w @aula/worker -- --dkim=<selettore> <indirizzo>   spedisce anche un messaggio di prova
// Più selettori si separano con una virgola. Non usa il database e non stampa mai
// la password. Esce con 1 se c'è un problema da risolvere.
import { indirizzoDimostrativo, leggiConfigPosta } from "../../../packages/core/src/posta/coda.ts";
import { ErroreInvio, trasportoSmtp } from "./jobs/invia-posta.ts";
import { verificaMittente, type Voce } from "./verifica-mittente.ts";

const USO = "Uso: npm run prova-posta -w @aula/worker -- [--dkim=<selettore>] [indirizzo]";

/** Cosa controllare, dal codice d'errore: il testo del server può contenere credenziali. */
function consiglio(codici: string): string {
  if (/EDNS/.test(codici)) return "il nome del server di posta non esiste: controlla AULA_SMTP_URL.";
  if (/EAUTH|\b53[045]\b/.test(codici)) return "accesso rifiutato: controlla utente e password. In AULA_SMTP_URL i caratteri speciali vanno codificati (@ è %40, # è %23, $ è %24, % è %25, / è %2F, : è %3A).";
  if (/ETLS/.test(codici)) return "il server non offre un collegamento cifrato valido: usa smtps:// con la porta 465 o smtp:// con la 587.";
  if (/ETIMEDOUT|ECONNECTION|ESOCKET/.test(codici)) return "il server non risponde o il suo certificato non è valido: controlla host e porta (465 con smtps://, 587 con smtp://). Molti fornitori di server bloccano le porte di posta finché non chiedi di aprirle.";
  if (/MAIL FROM/.test(codici)) return "il server non accetta questo mittente: autorizza AULA_POSTA_MITTENTE presso il fornitore.";
  if (/RCPT TO/.test(codici)) return "il server rifiuta il destinatario: controlla l'indirizzo e che l'account possa spedire fuori dal proprio dominio.";
  return "chiedi al fornitore il significato di questo codice.";
}

const argomenti = process.argv.slice(2);
const opzioni = argomenti.filter((a) => a.startsWith("--"));
const [destinatario, ...altri] = argomenti.filter((a) => !a.startsWith("--"));
const selettori = opzioni.flatMap((o) => (o.startsWith("--dkim=") ? o.slice(7).split(",") : [""])).map((s) => s.trim());
if (altri.length > 0 || selettori.some((s) => !/^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/i.test(s)) || (destinatario && !/^[^\s@<>"]+@[^\s@<>"]+$/.test(destinatario))) {
  console.error(USO);
  process.exit(2);
}

const voci: Voce[] = [];
const { config, stato } = leggiConfigPosta();
const indirizzo = process.env.AULA_SMTP_URL;
if (!config) {
  voci.push({ cosa: "Configurazione", stato: "problema", dettagli: `posta ${stato}` });
} else if (!indirizzo) {
  voci.push({ cosa: "Configurazione", stato: "problema", dettagli: "manca AULA_SMTP_URL." });
} else {
  voci.push({ cosa: "Mittente", stato: "ok", dettagli: config.mittente });
  try {
    const servizio = trasportoSmtp(indirizzo);
    const { hostname } = new URL(indirizzo);
    const [dominio] = await Promise.all([
      verificaMittente(config.mittente, selettori),
      servizio.verifica().then(
        () => voci.push({ cosa: "Server", stato: "ok", dettagli: `${hostname}: collegamento e accesso riusciti` }),
        (errore: Error) => voci.push({ cosa: "Server", stato: "problema", dettagli: `${hostname} (${errore.message}): ${consiglio(errore.message)}` }),
      ),
    ]);
    const raggiunto = voci.at(-1)!.stato === "ok";
    voci.push(...dominio);
    if (destinatario && raggiunto) {
      if (indirizzoDimostrativo(destinatario) && !servizio.locale) {
        voci.push({ cosa: "Messaggio", stato: "problema", dettagli: "è un indirizzo dimostrativo: indica una casella vera." });
      } else {
        await servizio.invia(
          {
            a: { nome: "", email: destinatario },
            ente: "Aula",
            oggetto: "Prova di spedizione da Aula",
            testo:
              "Se leggi questo messaggio, Aula riesce a spedire.\n\nControlla che non sia finito nello spam. Poi apri il messaggio originale (in Gmail: menu ⋮, \"Mostra originale\") e verifica che SPF, DKIM e DMARC risultino tutti PASS.\n\nÈ una prova chiesta da chi amministra Aula: non devi fare altro.\n",
          },
          config,
        );
        voci.push({ cosa: "Messaggio", stato: "ok", dettagli: "accettato dal server. Ora guarda nella casella, anche nello spam: solo lì si vede se SPF, DKIM e DMARC sono PASS." });
      }
    }
  } catch (errore) {
    const codici = errore instanceof ErroreInvio ? `rifiutato (${errore.message}): ${consiglio(errore.message)}` : (errore as Error).message;
    voci.push({ cosa: errore instanceof ErroreInvio ? "Messaggio" : "Configurazione", stato: "problema", dettagli: codici });
  }
}

for (const { cosa, stato, dettagli } of voci) console.log(`${stato.padEnd(10)} ${cosa.padEnd(14)} ${dettagli}`);
if (voci.some((v) => v.stato === "problema")) process.exitCode = 1;
else if (!destinatario) console.log("\nNon ho spedito nulla: aggiungi il tuo indirizzo per ricevere un messaggio di prova.");
