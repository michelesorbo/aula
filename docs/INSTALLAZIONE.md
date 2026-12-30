# Installare Aula su un server

Un solo server Linux con Docker fa girare tutto: HTTPS con certificato automatico
(Caddy), app, worker e PostgreSQL. I backup notturni vengono copiati, cifrati, in un
archivio fuori sede. Cosa fa ogni ruolo dopo l'installazione è in [GUIDA.md](GUIDA.md).

## Cosa serve

| Cosa | Note |
| --- | --- |
| Server Linux nell'Unione europea | Docker con Compose 2.24 o successivo. Per partire: 2 processori, 4 GB di memoria, disco in base ai materiali (i backup restano sul disco). Quanti allievi regge: [CARICO-E-SICUREZZA.md](CARICO-E-SICUREZZA.md#quanto-regge) |
| Un nome, per esempio `aula.ente.it` | il record DNS deve puntare al server **prima** dell'avvio, altrimenti il certificato non arriva |
| Un secondo nome per i pacchetti SCORM | facoltativo, ma necessario se usi pacchetti fatti da altri: vedi [Secondo dominio](#secondo-dominio-per-i-pacchetti-scorm) |
| Porte 80 e 443 aperte | nient'altro va aperto: il database non è raggiungibile da fuori |
| Archivio compatibile con S3 | presso un fornitore **diverso** da quello del server, con una chiave che acceda solo a quell'archivio |

Server e archivio conterranno dati personali: i due fornitori vanno nominati responsabili
del trattamento, prima di caricare dati veri. Come fare è in
[privacy/LEGGIMI.md](privacy/LEGGIMI.md#fornitori-da-nominare).

## Provarla prima, sul proprio computer

```bash
npm run prova-installazione
```

Costruisce Aula in container provvisori con i dati demo, controlla HTTPS, caricamenti,
pacchetti SCORM sul secondo dominio, email (verso un server di posta finto, che non le inoltra), backup e copia fuori sede, elimina database e file come se il server si fosse perso,
ripristina e confronta. Alla fine elimina tutto. Serve Docker acceso.

## Prima installazione

Sul server, nella cartella del repository.

1. Copia il modello delle variabili fuori dal repository e compilalo:

   ```bash
   sudo install -D -m 600 -o "$USER" installazione/variabili.example /etc/aula/variabili
   ```

   Sono obbligatorie `AULA_DOMINIO`, `POSTGRES_PASSWORD` e `AULA_SESSIONE_SEGRETO`. Per
   ogni password genera un valore diverso con `openssl rand -hex 32`.
   **Conserva `RESTIC_PASSWORD` anche in un altro posto**, per esempio nel gestore di
   password dell'ente: se si perde insieme al server, la copia fuori sede non si apre più.

2. Indica a Docker quali file usare. Vale per il terminale aperto: aggiungi la riga al
   profilo dell'utente per non ripeterla.

   ```bash
   export COMPOSE_FILE=docker-compose.produzione.yml COMPOSE_ENV_FILES=/etc/aula/variabili
   ```

3. Costruisci e avvia:

   ```bash
   docker compose up -d --build
   ```

   Le tabelle si creano da sole, senza dati demo.

4. Crea il primo amministratore. Il comando stampa un link per la password, valido 72 ore:

   ```bash
   docker compose exec worker node packages/core/src/identita/crea-amministratore.ts "Nome Cognome" nome@esempio.it
   ```

5. Crea l'archivio fuori sede. Si fa **una volta sola**:

   ```bash
   docker compose exec worker restic init
   ```

6. Fai subito il primo backup, la prima copia e la prima prova di ripristino:

   ```bash
   docker compose exec worker node apps/worker/src/accoda.ts --subito backup-notturno
   ```

   ```bash
   docker compose exec worker node apps/worker/src/accoda.ts --subito copia-fuori-sede
   ```

   ```bash
   docker compose exec worker node apps/worker/src/prova-ripristino.ts --fuori-sede
   ```

7. Entra, apri **Impostazioni** e controlla che nella sezione Backup i tre esiti ci siano.

## Email

Finché non la configuri Aula funziona, ma i link di accesso si copiano a mano.

1. **Scegli il servizio.** Va bene qualunque fornitore che dia un accesso SMTP cifrato, anche
   quello che ospita già le caselle dell'ente. Controlla quanti messaggi al giorno permette:
   un avviso a tutti ne fa partire uno per persona. Non usare la PEC, molte caselle normali
   non la ricevono. Il fornitore vede nomi, indirizzi e testi: va nominato responsabile del
   trattamento (fase 7, passo 4).

2. **Scegli il mittente**, per esempio `aula@ente.it`. Deve essere una casella vera e letta
   da qualcuno: se un indirizzo non esiste, l'avviso di mancata consegna spesso arriva lì e
   Aula non lo vede.

3. **Pubblica i record nel DNS** del dominio del mittente. I valori li dà il fornitore:

   | Record | Nome | Esempio | A cosa serve |
   | --- | --- | --- | --- |
   | SPF | `ente.it` | `v=spf1 include:spf.fornitore.example ~all` | elenca chi può spedire. **Uno solo per dominio**: se c'è già, aggiungi `include:` a quello |
   | DKIM | `<selettore>._domainkey.ente.it` | `v=DKIM1; k=rsa; p=…` | firma i messaggi. A volte è un CNAME |
   | DMARC | `_dmarc.ente.it` | `v=DMARC1; p=none` | dice cosa fare dei messaggi falsi. Si parte da `none` |

   Il dominio serve anche alla posta normale dell'ente: fai fare la modifica a chi lo
   gestisce. Può servire qualche ora prima che si veda.

4. **Compila le variabili** in `/etc/aula/variabili`:

   ```text
   AULA_POSTA_MITTENTE=aula@ente.it
   AULA_SMTP_URL=smtps://utente:password@smtp.fornitore.example:465
   ```

   Con la porta 587 si scrive `smtp://`. In utente e password i caratteri speciali vanno
   codificati: `@` è `%40`, `#` è `%23`, `$` è `%24`, `%` è `%25`, `/` è `%2F`, `:` è `%3A`.
   Poi riavvia i servizi:

   ```bash
   docker compose up -d
   ```

5. **Controlla e spedisci una prova** alla tua casella. Al posto di `SELETTORE` metti quello
   del fornitore; se sono più d'uno, separali con una virgola:

   ```bash
   docker compose exec worker node apps/worker/src/prova-posta.ts --dkim=SELETTORE nome@esempio.it
   ```

   Il comando controlla DNS, collegamento e accesso, e dice cosa correggere. Senza
   l'indirizzo non spedisce nulla.

6. **Guarda nella casella**, anche nello spam. Apri il messaggio originale (in Gmail: menu ⋮,
   «Mostra originale»): SPF, DKIM e DMARC devono risultare `PASS`. Solo così si sa che la
   firma è giusta: dal DNS si vede solo che la chiave c'è. Ripeti con una casella di un altro
   fornitore, per esempio Outlook.

7. **Prova il giro completo**: in Aula crea un utente con un tuo indirizzo e mandagli il link
   di accesso. Arriva entro un minuto o due. In **Impostazioni** la coda deve tornare a zero.

Per controllare un servizio prima di avere il server, metti `AULA_URL` e le due variabili in
un file fuori dal repository e, nella cartella del progetto, esegui:

```bash
node --env-file=PERCORSO_DEL_FILE apps/worker/src/prova-posta.ts --dkim=SELETTORE nome@esempio.it
```

## Secondo dominio per i pacchetti SCORM

Un pacchetto SCORM è un piccolo programma scritto da altri. Se gira sull'indirizzo di Aula
può agire con l'accesso dell'allievo che lo apre: leggere i suoi dati, cambiarli. Su un
secondo indirizzo non può, perché il browser tiene separati i due siti. Senza secondo
dominio Aula rifiuta i pacchetti fatti da altri e usa solo quelli che crea da sé.

1. **Scegli il nome.** Meglio un dominio diverso, per esempio `corsi-ente.it`, registrato
   solo per questo. Un sottodominio come `contenuti.ente.it` funziona e separa comunque i
   due indirizzi, ma il browser lo considera ancora parte dello stesso sito dell'ente. Il
   nome lo vede solo chi guarda gli strumenti del browser: agli allievi resta l'indirizzo
   di Aula.

2. **Crea il record DNS.** Il secondo nome deve puntare allo **stesso server**: un record A
   (e AAAA, se il server ha un indirizzo IPv6) uguale a quello di Aula. Fallo prima del
   passo 3, altrimenti il certificato non arriva.

3. **Compila la variabile** in `/etc/aula/variabili`, senza `https://`:

   ```text
   AULA_SCORM_DOMINIO=corsi-ente.it
   ```

   Poi riavvia. Il certificato si crea da solo in qualche secondo:

   ```bash
   docker compose up -d
   ```

4. **Controlla.** Apri `https://corsi-ente.it` nel browser: deve comparire «Non trovato»,
   **senza** avvisi sul certificato. È giusto così: lì si aprono solo i contenuti delle
   lezioni. Poi in Aula guarda **Impostazioni**, sezione Pacchetti SCORM, e apri una lezione
   SCORM come allievo.

Fai il passaggio quando nessuno sta seguendo una lezione: chi ha un contenuto aperto deve
ricaricare la pagina. I progressi già salvati restano.

Tieni il dominio finché usi Aula e rinnovalo: se scade, le lezioni SCORM non si aprono e chi
lo registra al tuo posto può mostrare ciò che vuole dentro la pagina della lezione.

## Backup e copia fuori sede

| Ora | Cosa succede |
| --- | --- |
| 3:30 | il worker salva dati, file caricati e pacchetti SCORM nel volume `aula-backup`, sul server. Lo vede solo il worker, non l'app esposta a internet |
| 4:30 | copia l'ultimo backup nell'archivio fuori sede, cifrato, e controlla l'archivio |

Se una delle due manca o fallisce, in **Impostazioni** compare un avviso: Aula non manda
email per questo, quindi va guardata.

- **Quanto tenerli.** Aula non elimina mai né i backup né le copie: decide l'ente (10 anni
  per il fascicolo, vedi `REQUISITI-NORMATIVI.md`). Per vedere cosa eliminerebbe una regola,
  per esempio 30 copie giornaliere, 12 mensili e 10 annuali, senza eliminare nulla:

  ```bash
  docker compose exec worker restic forget --dry-run --group-by host,tags --keep-daily 30 --keep-monthly 12 --keep-yearly 10
  ```

- **Contro i ricatti informatici.** Chi entra nel server trova anche la chiave dell'archivio.
  Attiva presso il fornitore il blocco delle cancellazioni o le versioni degli oggetti.

## Prova di ripristino

Un backup mai provato non è un backup. Ripeti questa prova ogni tre mesi e dopo ogni
aggiornamento importante:

```bash
docker compose exec worker node apps/worker/src/prova-ripristino.ts --fuori-sede
```

Scarica l'ultima copia, la ripristina in un database provvisorio, confronta ogni riga,
controlla che i file ci siano interi ed elimina il database provvisorio. I dati in esercizio
non si toccano. L'esito resta in Impostazioni e nel Registro attività. Serve spazio libero
quanto i dati più i file.

## Ripristinare Aula su un server nuovo

Servono il repository, il file `/etc/aula/variabili` con la stessa `RESTIC_PASSWORD` e i
passi 1 e 2 della prima installazione. Poi, **senza** avviare Aula:

```bash
docker compose build web
```

```bash
docker compose run --rm worker restic restore latest --host aula --tag aula --target /backup
```

```bash
docker compose run --rm worker node apps/worker/src/ripristina.ts /backup
```

```bash
docker compose run --rm worker cp -R /backup/file /backup/scorm /dati/
```

```bash
docker compose up -d
```

Il ripristino si rifiuta di scrivere in un database che contiene già dati. Con un
`AULA_SESSIONE_SEGRETO` nuovo tutti devono solo accedere di nuovo. Si perde ciò che è
successo dopo l'ultima copia: al massimo un giorno.

## Aggiornare

Fai un backup (passo 6), scarica la versione nuova, poi:

```bash
docker compose up -d --build
```

Le migrazioni si applicano da sole prima dell'avvio. Se una fallisce, app e worker non
ripartono: `docker compose logs prepara` dice perché. Aggiorna spesso anche il sistema del
server e le immagini di base (`docker compose pull caddy postgres`, poi `up -d`).

## Varianti

- **PostgreSQL gestito da un fornitore.** Compila `DATABASE_URL` (con `sslmode=verify-full`)
  e `AULA_DB_HOST_CONSENTITI` con il nome del suo host. Avvia i servizi senza il database
  incluso: `docker compose run --rm --no-deps prepara`, poi
  `docker compose up -d --no-deps web worker caddy`. Per la prova di ripristino l'utente deve
  poter creare database.
- **Una CDN davanti.** Cambia `trusted_proxies` nel `Caddyfile` e `AULA_PROXY_FIDATI`,
  altrimenti i limiti ai tentativi di accesso contano la CDN come un'unica persona.

## Se qualcosa non va

| Sintomo | Dove guardare |
| --- | --- |
| Il browser segnala un certificato non valido | `docker compose logs caddy`: quasi sempre DNS o porta 80 chiusa |
| Aula non parte | `docker compose ps -a`, poi `docker compose logs prepara web` |
| Le email restano in coda | il comando di prova del passo 5 in [Email](#email): spesso il fornitore del server blocca le porte 465 e 587 finché non chiedi di aprirle |
| Le email finiscono nello spam | SPF, DKIM e DMARC nel messaggio originale, passo 6 in [Email](#email) |
| Una lezione SCORM resta bianca, con l'avviso «Il contenuto non si apre» | apri il secondo dominio nel browser, passo 4 in [Secondo dominio](#secondo-dominio-per-i-pacchetti-scorm): se non dice «Non trovato», controlla DNS e `docker compose logs caddy` |
| Aula riparte da sola quando c'è molto lavoro | `docker inspect` sul container `web`: se dice `OOMKilled`, alza `AULA_MEMORIA_WEB` nelle variabili |
| «Per caricare pacchetti fatti da altri serve un indirizzo separato» | manca il [secondo dominio](#secondo-dominio-per-i-pacchetti-scorm): quelli creati da Aula funzionano comunque |
| Backup o copia mancanti | `docker compose logs worker` e Registro attività, cercando «backup» o «copia» |
