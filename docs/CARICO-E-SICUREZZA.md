# Carico e sicurezza

Due domande prima di aprire Aula agli allievi veri: regge quando una classe intera entra alla
stessa ora? E chi prova a forzarla, ci riesce?

| Parte | Stato |
| --- | --- |
| Prova di carico su un server simulato | fatta il 30 dicembre 2026: vedi [Quanto regge](#quanto-regge) |
| Prova di carico sul server vero | **da fare**, dopo l'installazione: vedi [Ripeterla](#ripeterla) |
| Revisione interna della sicurezza | fatta il 30 dicembre 2026, difetti corretti: vedi [Cosa è stato corretto](#cosa-è-stato-corretto) |
| Test di sicurezza indipendente | **da fare**, lo affida l'ente: vedi [Il test indipendente](#il-test-indipendente) |

La revisione interna non vale come test indipendente: l'ha fatta chi ha scritto Aula, e chi
scrive un programma non vede i propri errori di ragionamento.

## Prova di carico

### Quanto regge

Server simulato: 2 processori e 4 GB di memoria, cioè la misura consigliata per partire. Nel
database tre anni di attività inventata: 1.600 allievi, 224 edizioni, 1,3 milioni di segnali
di studio, 300.000 righe di registro. Il tempo indicato è quello entro cui arrivano 95
risposte su 100.

| Momento | Risultato | Soglia |
| --- | --- | --- |
| 200 allievi entrano con la password nello stesso minuto | 0,4 secondi | 3 secondi |
| 200 allievi studiano, con docenti, segreteria e ispettore al lavoro | pagine degli allievi entro 0,1 secondi; la più lenta è il Report della segreteria, 0,3 | 1 secondo |
| 200 allievi iniziano la verifica finale nello stesso mezzo minuto | consegna in 0,1 secondi; nessuna prova persa, doppia o scambiata | 2 secondi |
| Frequenze di tutti gli allievi in CSV | 5,3 secondi | 10 secondi |
| Report di frequenza e backup della notte | 1,4 e 3,5 secondi | nessuna |
| **Massimo di allievi collegati insieme** | **800** | tutte le soglie rispettate |

Con 800 la pagina più lenta, «I miei corsi», arriva entro 0,7 secondi. Con 1.200 la stessa
pagina supera i 12 secondi: Aula rallenta ma risponde ancora a tutti, senza errori. Il limite è il
processore dell'app, non il database.

**Questi numeri non valgono per ogni server.** Aula girava su un portatile recente, dove un processore è
molto più veloce di quello di un server a noleggio. Finché non c'è la prova sul server vero, conta
su un quarto: circa 200 allievi insieme con 2 processori e 4 GB. È una stima prudente, non una misura.

Non sono compresi: video caricati in Aula, che occupano la rete e non il processore (meglio
YouTube o Vimeo); le lezioni dal vivo, che girano su BigBlueButton; le risposte del tutor.

### Ripeterla

Sul proprio computer, con Docker acceso. Servono circa 20 minuti e le porte 8481 e 8444:

```bash
npm run prova-carico
```

Crea container provvisori con dati inventati e alla fine elimina tutto. Non tocca altre installazioni.

**Sul server vero**, prima di aprire agli allievi, senza limiti simulati:

```bash
npm run prova-carico -- --processori=0
```

Per lanciarla servono anche Node.js 22 e `npm ci`. Falla quando Aula non è in uso: occupa tutto il server. Gli allievi finti girano
sulla stessa macchina e le tolgono un po' di potenza, quindi il risultato vero è leggermente migliore.

Va ripetuta quando si cambia server, prima di un corso con molti più iscritti del solito e dopo modifiche a
lezioni, registro o report.

### Leggere il risultato

- `PROVA SUPERATA`: tempi entro le soglie, nessun errore e nessun dato perso con 200 allievi.
- `Regge N allievi`: l'ultimo gradino con tutte le soglie rispettate. Il numero giusto da tenere è
  la metà, per lasciare spazio ai momenti di punta.
- Se `web` è vicino al 100% serve un processore **più veloce**, non più processori: l'app ne usa soprattutto uno. Se
  è `postgres`, servono più processori o più memoria.

### Cosa è cambiato dopo la prima prova

- Le ricerche nel Registro attività sono più veloci: due indici nuovi.
- Le password si controllano due alla volta: gli altri intanto continuano a studiare. Se più di 80
  persone aspettano, Aula chiede di riprovare dopo qualche secondo invece di bloccarsi.
- Un doppio clic non registra due volte l'inizio di una lezione o la consegna di un compito.

## Revisione interna

### Cosa è stato controllato

Tutto il codice, letto con tre domande diverse: chi entra e con quali permessi; cosa succede
con i dati che arrivano da fuori (file, pacchetti SCORM, moduli, webhook); cosa può
bloccare o riempire il server. I difetti più gravi sono stati riprodotti con i dati demo
prima di correggerli. Le correzioni principali hanno un test automatico: `difese.test.ts` in
`packages/core/test` e in `apps/web/test`.

Le correzioni sono state rilette una seconda volta, a parte: ne sono usciti altri nove difetti, corretti
anche questi.

Sono state controllate anche le librerie, con `npm audit`: un solo avviso di gravità media, in
uno strumento di sviluppo che non finisce sul server.

### Cosa è stato corretto

| Cosa poteva succedere | Adesso |
| --- | --- |
| Mandando molte password nello stesso istante si superava il limite dei tentativi | i tentativi si contano uno per uno, prima di controllare la password |
| Sbagliando apposta la password di un altro lo si chiudeva fuori | il blocco vale per chi sbaglia, non per la persona vera che entra da un altro posto |
| Molti accessi o link inventati insieme occupavano tutto il processore | le password si controllano due alla volta, con una fila; un link inventato si rifiuta subito |
| Chi si registrava con l'email di un altro poteva trovarsi iscritto al suo posto dalla segreteria | un'email mai confermata non si iscrive, e la conferma chi è entrato con quell'account. Se la segreteria importa quella persona, l'account passa a lei e la vecchia password non vale più |
| Con account finti si potevano occupare tutti i posti di un corso | per iscriversi da soli serve l'email confermata, se la posta è attiva |
| Un allievo poteva riempire il disco con file mai consegnati | al massimo 10 file in sospeso e 30 caricamenti all'ora; ogni notte si tolgono quelli non consegnati da più di un giorno |
| Alcune richieste lasciavano file aperti fino a bloccare l'app | il file si apre solo quando qualcuno lo legge |
| Un pacchetto SCORM poteva mandare risultati impossibili, tornare indietro da «superato» o far crescere i dati senza limite | punteggi solo da 0 a 100, stato che non regredisce, tetto ai dati |
| Un pacchetto SCORM fatto da altri poteva leggere le pagine dell'allievo | in esercizio si carica solo se c'è il [secondo dominio](INSTALLAZIONE.md#secondo-dominio-per-i-pacchetti-scorm) |
| Un esercizio lasciato aperto si poteva consegnare a corso concluso | si controlla anche al momento della consegna |
| Il docente di una classe poteva cambiare soglia di frequenza, ore o regione del corso, per tutte le classi | a edizioni avviate lo fa solo l'amministratore, e nel Registro attività restano i valori di prima e di dopo |
| Un testo incollato in una pagina avrebbe potuto eseguire codice, se fosse sfuggito ai controlli | seconda difesa: il browser esegue solo gli script di Aula (Content-Security-Policy) |
| Alcuni testi costruiti apposta tenevano fermo il server per secondi | si leggono subito |
| Un CSV aperto in Excel poteva contenere formule nascoste | neutralizzate anche dopo spazi e virgole |
| Le domande al tutor e i messaggi nelle discussioni non avevano limiti | tutor: 20 all'ora e 60 al giorno; allievi: 10 discussioni e 40 messaggi all'ora |
| L'app esposta a Internet vedeva la cartella dei backup | i backup stanno in un volume a parte, che vede solo il worker |

La revisione ha trovato anche tre errori che non riguardano la sicurezza, corretti: con
BigBlueButton le presenze sarebbero state rifiutate se `BBB_WEBHOOK_URL` restava vuota; nel
Report il gradimento era sempre vuoto; i codici degli allievi si fermavano a `ALL-9999`.

### Limiti noti

Restano così per scelta o perché serve una decisione. Vanno dati anche a chi fa il test.

1. **Niente secondo fattore.** Chi scopre la password di un amministratore entra. È il primo
   lavoro della fase 8 del [piano](PIANO-LMS.md).
2. **I risultati SCORM li dichiara il browser.** È lo standard a funzionare così: un allievo
   esperto può inviarsi un «superato». Per una verifica che conta usa gli esercizi di Aula,
   corretti sul server.
3. **Uscire cancella solo il cookie.** Una copia del cookie resterebbe valida fino a 8 ore. Cambio
   password e sospensione invece chiudono subito tutte le sessioni.
4. **La registrazione rivela se un'email esiste già.** Il numero di prove è limitato.
5. **File dei corsi.** Un docente che conosce l'indirizzo di un file di un altro corso può
   inserirlo in una propria lezione, e così aprirlo. L'indirizzo è casuale e non si indovina.
6. **L'utente del database è amministratore del database.** Serve alla prova di ripristino. Il
   database non è raggiungibile da Internet.
7. **Account e accessi vecchi non si cancellano da soli.** Dipende dai tempi di conservazione
   che sceglie l'ente: vedi [privacy/LEGGIMI.md](privacy/LEGGIMI.md).
8. **Indirizzi IPv6.** I limiti contano l'indirizzo di chi chiama. Sul server vero va controllato che
   Docker non lo nasconda: nel Registro attività e nei log di Caddy due persone diverse devono
   avere indirizzi diversi.

## Il test indipendente

Lo fa un'azienda o un professionista che non ha lavorato ad Aula. Cerca di entrare dove non
dovrebbe, con il permesso scritto dell'ente, e consegna un rapporto.

### Quando

Dopo i passi 1, 2 e 3 della [fase 7](PIANO-LMS.md), quando server, email e secondo dominio sono
quelli definitivi. **Prima** di caricare dati di allievi veri. Poi una volta all'anno e dopo ogni
cambiamento importante, come un nuovo modo di entrare o di pagare.

### Chi scegliere

Chiedi almeno due offerte e per ognuna:

- un rapporto di esempio, senza nomi di clienti: deve spiegare come rifare ogni attacco;
- chi farà il lavoro, con quale esperienza su applicazioni web e con quali certificazioni (per
  esempio OSCP, OSWE o eWPTX);
- quanta parte è manuale. Un rapporto fatto solo con uno scanner non basta: gli errori più gravi qui
  riguardano i permessi, e uno scanner non li vede;
- che un secondo controllo dopo le correzioni sia compreso nel prezzo;
- assicurazione professionale, accordo di riservatezza, luogo in cui tengono i dati raccolti.

### L'incarico

Testo da copiare nella richiesta di offerta.

> **Oggetto.** Test di sicurezza dell'applicazione web Aula, piattaforma di corsi con allievi,
> docenti, segreteria e ispettori regionali. Next.js, Node.js, PostgreSQL, Caddy, Docker su un solo
> server Linux.
>
> **Modalità.** Con conoscenza del codice: si forniscono repository, documentazione, account per ogni
> ruolo e l'elenco dei limiti noti. Test manuale, con strumenti automatici solo di supporto.
>
> **Riferimenti.** OWASP Application Security Verification Standard (ASVS) 5.0, livello 2, per i requisiti;
> OWASP Web Security Testing Guide per il metodo.
>
> **Compreso.** Aula e il suo indirizzo per i contenuti SCORM; configurazione di Caddy, dei container e del
> server; interfacce verso BigBlueButton, Stripe (ambiente di prova) e servizio email.
>
> **Escluso.** I sistemi dei fornitori (hosting, Stripe, servizio email, archivio dei backup), attacchi
> che saturano il servizio, inganni verso il personale, accesso fisico.
>
> **Domande a cui rispondere.**
>
> 1. Un allievo può vedere o cambiare dati, voti, presenze o file di un altro?
> 2. Un docente può agire su corsi e classi non suoi? Un ispettore può modificare qualcosa, o
>    vedere altre regioni?
> 3. Si può ottenere un attestato, o risultare presenti, senza averne diritto?
> 4. Si può entrare senza password, prendere l'account di un altro o diventare amministratore?
> 5. Un file, un pacchetto SCORM, un CSV o un testo inserito in una pagina può eseguire codice nel
>    browser di altri o sul server?
> 6. Si può iscriversi a un corso a pagamento senza pagare, o falsificare un avviso di Stripe o di
>    BigBlueButton?
> 7. Si possono cancellare o modificare le prove di frequenza e il Registro attività?
> 8. Il tutor AI può rivelare dati di altri allievi o le soluzioni degli esercizi?
> 9. Dall'app si raggiungono database, backup, segreti o la rete interna del server?
>
> **Consegna.** Rapporto in italiano con una sintesi per la direzione; per ogni problema gravità (CVSS
> 4.0), conseguenze, passi per riprodurlo e correzione consigliata; elenco dei requisiti ASVS
> controllati. Presentazione a voce. Secondo controllo entro 60 giorni, con attestazione finale.

### L'ambiente di prova

**Mai sulla piattaforma con dati veri.** Serve un'installazione a parte, uguale a quella
definitiva e con soli dati inventati:

1. Su un secondo server, segui [INSTALLAZIONE.md](INSTALLAZIONE.md) con nomi, password e
   archivio dei backup diversi da quelli definitivi. Non copiare `/etc/aula/variabili`.
2. Carica i dati demo:

   ```bash
   docker compose run --rm prepara node packages/db/src/prepara.ts
   ```

3. Crea il primo amministratore come nella prima installazione. Dalla pagina **Utenti** crea poi un
   link di accesso per due account di ogni ruolo: allievi della stessa classe, docenti di corsi
   diversi, un ispettore. Con un solo account per ruolo non si provano i permessi tra pari.
4. Attiva le chiavi di prova di Stripe e una casella email usata solo per il test. Per il tutor usa
   una chiave a parte, con un tetto di spesa basso.
5. Consegna account e chiavi con un gestore di password, non per email.
6. A fine lavoro cancella server, chiavi e account.

### Il permesso scritto

Entrare in un sistema protetto senza autorizzazione è un reato (articolo 615-ter del codice penale):
l'autorizzazione protegge chi fa il test e anche l'ente. Falla controllare da un legale e chiedi al fornitore del server
se vuole essere avvisato o ha regole proprie.

> [ENTE], titolare della piattaforma Aula, autorizza [SOCIETÀ] e le persone elencate sotto a eseguire un
> test di sicurezza sui soli indirizzi [INDIRIZZO DI PROVA] e [INDIRIZZO SCORM DI PROVA], server [INDIRIZZO IP],
> dal [DATA] al [DATA], dagli indirizzi IP [ELENCO].
>
> Sono esclusi: ogni altro sistema dell'ente e dei fornitori, gli attacchi che rendono il servizio
> indisponibile, l'inganno del personale.
>
> Chi esegue il test si ferma e avvisa subito [REFERENTE, TELEFONO] se trova dati di persone
> reali, i segni di un'intrusione precedente o un problema che permette di prendere il controllo del
> server. Non conserva dati oltre quelli necessari al rapporto, li tiene cifrati e li cancella entro [30]
> giorni dal secondo controllo. Non divulga i risultati senza consenso scritto.
>
> Persone autorizzate: [NOMI]. Data e firma del legale rappresentante: [FIRMA].

Se durante il test possono comparire dati personali, serve anche la
[nomina a responsabile](privacy/nomina-responsabile.md).

### Dopo il rapporto

| Gravità | Esempio | Cosa fare |
| --- | --- | --- |
| Critica | si prende il controllo del server o di tutti gli account | non si apre; correggere subito e ricontrollare |
| Alta | si leggono o cambiano dati di altri, si falsifica un attestato | non si apre prima della correzione e del secondo controllo |
| Media | serve una condizione particolare, o l'effetto è limitato | correggere entro 60 giorni |
| Bassa | informazione superflua, buona pratica mancante | prossimo aggiornamento, o si accetta scrivendo il motivo |

Aula si apre agli allievi veri quando:

- [ ] non resta nessun problema critico o alto, e lo conferma il secondo controllo;
- [ ] ogni problema medio ha una data e un responsabile;
- [ ] ogni correzione ha un test automatico, così il difetto non torna;
- [ ] la prova di carico sul server vero è superata;
- [ ] rapporto e autorizzazione sono archiviati: servono a dimostrare le verifiche periodiche che chiede
      l'articolo 32 del GDPR.

Il rapporto dice come attaccare Aula: tienilo cifrato e dallo solo a chi deve correggere.
Se il test trova che dati veri sono già stati visti da estranei, è una violazione: avvisa subito il DPO.

## Fonti

- [OWASP ASVS](https://github.com/OWASP/ASVS) e [Web Security Testing Guide](https://owasp.org/www-project-web-security-testing-guide/)
- [Articolo 615-ter del codice penale](https://www.brocardi.it/codice-penale/libro-secondo/titolo-xii/capo-iii/art615ter.html)
