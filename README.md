# Aula

Piattaforma di erogazione corsi: lezioni, esercizi SCORM, dirette, registro
presenze e attestati.

Altri documenti:

- [docs/GUIDA.md](docs/GUIDA.md): come si usa ogni ruolo e come si installa con un database vero.
- [docs/privacy/LEGGIMI.md](docs/privacy/LEGGIMI.md): bozze di informativa, registro dei trattamenti e nomine dei fornitori.
- [docs/VALIDAZIONE-REGIONI.md](docs/VALIDAZIONE-REGIONI.md): domande per l'ufficio accreditamento sulle regole di Calabria, Campania e Piemonte.
- [docs/ACCESSIBILITA.md](docs/ACCESSIBILITA.md): cosa è stato controllato, limiti noti, come fare la prova con persone che usano tecnologie assistive.
- [docs/CARICO-E-SICUREZZA.md](docs/CARICO-E-SICUREZZA.md): quanti allievi regge, difetti di sicurezza corretti, incarico per il test indipendente.
- [docs/CORSI-SICUREZZA.md](docs/CORSI-SICUREZZA.md): corsi sulla sicurezza sul lavoro, confronto con l'Accordo 59/CSR e cosa resta da fare a mano.
- [docs/VENDITE.md](docs/VENDITE.md): vendere i corsi, con recesso, IVA, fatture e domande per il legale e il commercialista.
- [docs/lezione-in-aula.md](docs/lezione-in-aula.md): guida operativa per le lezioni.
- [docs/server-mcp-formazione.md](docs/server-mcp-formazione.md): manuale del server MCP "formazione", con un esempio da provare.
- [STRUTTURA.md](STRUTTURA.md): nomi di file, funzioni, tabelle e variabili.

> Tutti i dati di questo repository sono inventati. Aula si collega solo a
> database locali o di prova, mai alla piattaforma in produzione.

## Requisiti

| Cosa | Versione | Note |
| --- | --- | --- |
| Node.js | 22.18 o successiva | `node -v` |
| npm | 11.10 o successiva, consigliata | con npm 10 l'opzione `min-release-age` di `.npmrc` viene ignorata senza avvisi |
| Docker | qualsiasi versione recente con `docker compose` | solo per PostgreSQL, che è facoltativo |

## Installazione

```bash
npm ci
```

`.npmrc` blocca gli script di installazione dei pacchetti: è voluto.

## Avvio rapido: modalità demo, nessun container

```bash
npm run dev
```

Apri http://localhost:3000 e scegli un utente demo nel riquadro "Prova con un
utente demo". Si entra senza password.

| Ruolo | Utenti demo |
| --- | --- |
| Segreteria | `AMM-DEMO` |
| Docente | Elena Modello (`DOC-0001`), Franco Saggio (`DOC-0002`) |
| Allievo | Ada Finta (`ALL-0001`), Bruno Prova (`ALL-0002`), Carla Esempio (`ALL-0003`), Dario Campione (`ALL-0004`) |
| Ispettore | `ISP-DEMO` |

In questa modalità:

- il database è un PostgreSQL in memoria (PGlite), già pieno di dati demo;
- i dati tornano quelli iniziali a ogni riavvio;
- ogni processo ha il suo database: app web, server MCP e `accoda --subito` non
  vedono le modifiche l'uno dell'altro;
- "oggi" è il **9 dicembre 2026**, così scadenze e avanzamenti danno sempre lo
  stesso risultato (`AULA_DATA_RIFERIMENTO=oggi` per usare la data reale).

## Quale container avviare

Ce n'è uno solo: **`aula-postgres`**, il servizio `postgres` di
[docker-compose.yml](docker-compose.yml).

| Voce | Valore |
| --- | --- |
| Immagine | `postgres:17-alpine` |
| Indirizzo | `127.0.0.1:5435`, raggiungibile solo da questa macchina |
| Database, utente | `aula`, `aula` |
| Password | `aula-solo-locale`: vale solo qui, non è un segreto e non va riusata altrove |
| Dati | volume `aula-dati` |

Per la sola demo **non serve**. Serve quando vuoi:

- usare il worker dei job in background (`npm run worker`);
- tenere i dati tra un riavvio e l'altro;
- far vedere gli stessi dati ad app web, worker e server MCP.

### Avvio con PostgreSQL

1. Avvia il container e aspetta che lo stato sia `healthy`:

   ```bash
   docker compose up -d
   ```

   ```bash
   docker compose ps
   ```

2. In ogni terminale che usi per Aula, imposta l'indirizzo del database:

   ```bash
   export DATABASE_URL=postgres://aula:aula-solo-locale@127.0.0.1:5435/aula
   ```

3. Crea le tabelle e carica i dati demo. Il comando si può ripetere: applica
   solo le migrazioni nuove e non ricarica i dati demo se il database ne ha già.

   ```bash
   npm run db:prepara
   ```

4. Avvia l'app web:

   ```bash
   npm run dev
   ```

5. In un secondo terminale, con la stessa `DATABASE_URL`, avvia il worker:

   ```bash
   npm run worker
   ```

### Fermare il container

```bash
docker compose down
```

I dati restano nel volume `aula-dati`. Per cancellare anche quelli:

```bash
docker compose down -v
```

## Comandi

| Comando | Cosa avvia | Serve PostgreSQL? |
| --- | --- | --- |
| `npm run dev` | app web in sviluppo su http://localhost:3000 | no |
| `npm run worker` | job in background: chiude le dirette ogni 15 minuti, prepara i report alle 1:30, fa il backup alle 3:30, registra gli allievi fermi alle 9 dei giorni feriali, spedisce le email ogni minuto, fa pulizia di file mai consegnati e conteggi vecchi ogni notte | sì |
| `npm run accoda -w @aula/worker -- --subito <job> '<json>'` | esegue un job una volta, subito | no |
| `npm run ripristina -w @aula/worker -- <file>` | ripristina un backup in un database vuoto | sì |
| `npm run prova-ripristino -w @aula/worker` | prova l'ultimo backup in un database provvisorio, senza toccare i dati | sì |
| `npm run prova-posta -w @aula/worker -- --dkim=<selettore> <indirizzo>` | controlla server di posta, SPF, DKIM e DMARC, poi spedisce un messaggio di prova | no |
| `npm run prova-installazione` | prova l'installazione da server in container provvisori ([docs/INSTALLAZIONE.md](docs/INSTALLAZIONE.md)) | no, serve Docker |
| `npm run prova-carico` | centinaia di allievi finti insieme, in container provvisori ([docs/CARICO-E-SICUREZZA.md](docs/CARICO-E-SICUREZZA.md)) | no, serve Docker |
| `npm run accessibilita` | apre in Chrome le pagine di ogni ruolo e cerca problemi di accessibilità; prima serve `npm run dev` ([docs/ACCESSIBILITA.md](docs/ACCESSIBILITA.md)) | no |
| `npm run mcp` | server MCP "formazione" su stdio, usato da Claude Code tramite `.mcp.json` | no |
| `npm run db:prepara` | migrazioni e dati demo su `DATABASE_URL` | sì |
| `npm run admin:crea -- "Nome Cognome" email` | primo amministratore di un database senza dati demo | sì |

Esempio di job senza PostgreSQL:

```bash
npm run accoda -w @aula/worker -- --subito sollecita-inattivi '{"giorni":7}'
```

## Variabili d'ambiente

I nomi sono in [.env.example](.env.example); cosa fa ciascuna è scritto in
[STRUTTURA.md](STRUTTURA.md) e in [docs/GUIDA.md](docs/GUIDA.md). Nessun comando
legge da solo un file di valori nella radice del progetto: impostale nel
terminale, come negli esempi sopra.

Per la demo non ne serve nessuna. Le più utili in sviluppo:

| Variabile | Serve a |
| --- | --- |
| `DATABASE_URL` | usare PostgreSQL invece del database in memoria |
| `ANTHROPIC_API_KEY` | il tutor; senza, risponde "non disponibile" (HTTP 503) e il resto funziona |
| `BBB_SECRET` | ricevere i webhook di BigBlueButton; per provarli senza un server BBB c'è `scripts/simula-webhook-bbb.ts` (vedi [docs/lezione-in-aula.md](docs/lezione-in-aula.md)) |

## Verifiche

Gli stessi controlli della CI, tutti sul database demo in memoria:

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm run build
```

## Installazione vera

Per un'installazione senza dati demo (tabelle vuote, primo amministratore,
`npm run build` e `npm run start` con il worker acceso) segui
[docs/GUIDA.md](docs/GUIDA.md#installarla-con-un-database-vero). Con
`NODE_ENV=production` l'accesso demo sparisce e `AULA_SESSIONE_SEGRETO` (almeno
32 caratteri) diventa obbligatoria.

## Problemi frequenti

| Messaggio | Causa |
| --- | --- |
| `Il worker richiede PostgreSQL: impostare DATABASE_URL` | manca `DATABASE_URL` nel terminale del worker, o il container è spento |
| `DATABASE_URL punta all'host "…", che non è locale né di prova` | Aula accetta solo host locali, `*.localhost`, `*.test` o quelli elencati in `AULA_DB_HOST_CONSENTITI` |
| `DATABASE_URL non impostata: senza, Aula usa già il database demo in memoria` | `npm run db:prepara` è stato lanciato senza `DATABASE_URL`: per la demo non serve |
| `docker compose up` fallisce sulla porta 5435 | la porta è già occupata: cambiala in `docker-compose.yml` e in `DATABASE_URL` |
