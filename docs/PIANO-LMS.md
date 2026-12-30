# Piano di sviluppo: da Aula a LMS completo

Versione 1 del 15 dicembre 2026. Da approvare insieme alla sezione "Aggiunte" di
[STRUTTURA.md](../STRUTTURA.md), che resta la fonte unica dei nomi.

## 1. Punto di partenza

Cosa c'era già, e resta com'è:

| Area | Stato |
| --- | --- |
| Lettura e tracciamento SCORM 1.2 e 2004 | completa, con estrazione sicura degli zip |
| Presenze alle lezioni live (webhook BigBlueButton) | completa, con firma verificata |
| Report di frequenza per allievo e regole regionali | completo, regole in bozza |
| Prove in sola aggiunta e `audit_log` | completo, imposto dal database |
| Tutor AI, server MCP, worker con job pianificati | completo |

Cosa mancava per essere un LMS:

| Area | Mancanza |
| --- | --- |
| Accesso | nessuna password, nessun account amministratore, nessuna sospensione |
| Amministrazione | nessuna gestione di utenti, corsi, edizioni, iscrizioni, impostazioni |
| Progettazione | nessun modo di creare moduli, lezioni, esercizi o pacchetti SCORM |
| Valutazione | nessun quiz interno, compito, correzione o registro dei voti |
| Attestati | assenti, con i relativi requisiti e la verifica pubblica |
| Comunicazione | nessun avviso, notifica, discussione o assistenza |
| Ispettore | solo i registri; mancavano fascicolo, attestati, log ed esportazioni |

## 2. Requisiti raccolti

### Norme e indicazioni ufficiali (testi letti il 15 dicembre 2026)

| ID | Requisito (sintesi) | Fonte | Dove in Aula |
| --- | --- | --- | --- |
| ASR-01 | L'LMS certifica svolgimento, completamento, durata, progressività e superamento delle verifiche, anche per singola unità didattica | Accordo Stato-Regioni 59/CSR del 17.4.2025, parte IV, 3.3.2 | `progressi_lezioni`, `eventi_fruizione` |
| ASR-02 | Corsi conformi a SCORM o sistema equivalente | 3.3.2 | editor e generatore SCORM |
| ASR-03 | Frequenza di almeno il 90% per accedere alla verifica finale | parte I, 3 e) | soglia per corso e blocco della verifica: obbligatori nei corsi sulla sicurezza, attivabili negli altri |
| ASR-04 | Test: almeno 30 domande (10 negli aggiornamenti), almeno 3 alternative, soglia 70% | parte IV, 6 | controlli nell'editor dei quiz |
| ASR-05 | Attestato: soggetto formatore, nome e codice fiscale, corso con riferimento normativo e durata, modalità, firma, data e luogo | parte I, 6 | `attestati` |
| ASR-06 | Verbale della verifica finale e fascicolo del corso conservato almeno 10 anni | parte I, 5 e 7 | registro dell'edizione; verbale in PDF, confrontato con l'Accordo ([CORSI-SICUREZZA.md](CORSI-SICUREZZA.md)) |
| ASR-07 | Questionario di gradimento anonimo: didattica, organizzazione, utilità | parte IV, 5 | `risposte_gradimento` |
| ASR-08 | Scheda progettuale disponibile all'allievo, con presa visione | parte IV, 3.3.4 | scheda del corso con presa visione: obbligatoria nei corsi sulla sicurezza e-learning o misti, attivabile negli altri |
| ASR-09 | Niente social login; consenso e divieto di diffusione acquisiti e archiviati | parte IV, 3.2.3 | accesso, `consensi` |
| PIE-06 | Piattaforma e link di accesso indicati a calendario per ogni lezione in FAD | Piemonte, D.D. 351 del 18.6.2025 | `sessioni_live` |
| GAR-01 | Vietati biometria, tracciamento di tasti, clic e mouse, indici di rischio. Ammessi autenticazione robusta e tracciabilità proporzionata | Garante privacy, FAQ esami e corsi a distanza | presenza misurata solo con pagina visibile e conferma esplicita |

L'Accordo 59/CSR riguarda la sicurezza sul lavoro: per gli altri corsi le sue
soglie sono un riferimento, non un obbligo. Quali atti si applicano a ciascun
corso lo stabilisce l'ufficio accreditamento.

### Funzioni attese da un LMS

Ricavate dalle guide 2026 di D2L, TalentLMS e Schoolmaker e dalla documentazione
di Moodle. "3/3" significa citata da tutte e tre le guide.

| Funzione | Guide | Fase |
| --- | --- | --- |
| Utenti, ruoli e permessi | 3/3 | 1 |
| Creazione di corsi con contenuti multipli, moduli, prerequisiti | 3/3 | 2 |
| Quiz in più formati, compiti con consegna di file | 3/3 | 3 |
| SCORM | 3/3 | 4 |
| Certificati | 3/3 | 5 |
| Progressi, cruscotti, report esportabili, audit | 3/3 | 6 |
| Notifiche | 3/3 | 6 |
| Importazione massiva di utenti | 1/3 | 1 |
| Forum, messaggi, sondaggi di fine corso | 2/3 | 5, 6 |
| Accessibilità WCAG | 2/3 | trasversale (2.2 AA) |
| Catalogo, iscrizione autonoma, corsi a pagamento | 1-3/3 | 8 (fatto, bonifico e carta) |
| SSO, 2FA, gamification, multi-ente, HR/CRM | 1-3/3 | 8 |

## 3. Scelte tecniche

- **Poche dipendenze.** Solo `pdfkit` per i PDF e `nodemailer` per le email, aggiunte il
  29 dicembre 2026. Password con `scrypt` di Node (N=2^17, r=8, p=1,
  minimo OWASP), zip con `node:zlib`, stile in CSS puro.
- **Autorizzazioni sul server.** Ogni pagina, azione e API passa da
  `apps/web/lib/permessi.ts`. La sessione è ricontrollata sul database: una
  sospensione ha effetto subito.
- **La logica sta in `packages/core`**, provata con test; l'app web la richiama.
- **Contenuti come blocchi JSON validati.** Lo stesso contenuto si vede in
  piattaforma e si esporta in SCORM. Nessun HTML scritto dall'utente.
- **Le risposte corrette non arrivano mai al browser** prima dell'invio: la
  correzione avviene sul server. Nei pacchetti SCORM esportati non è possibile,
  perché la correzione gira nel browser: per le verifiche finali va usato il
  quiz interno.
- **Prove di frequenza immutabili.** Presenze inserite a mano dal docente:
  `origine = 'registro'`, distinguibili da quelle di BigBlueButton.

## 4. Fasi

| Fase | Stato al 29 dicembre 2026 |
| --- | --- |
| 1. Identità e amministrazione | fatta |
| 2. Progettazione dei corsi | fatta |
| 3. Esercizi e valutazione | fatta |
| 4. Oggetti SCORM | fatta |
| 5. Frequenza, attestati, gradimento | fatta; ingresso BigBlueButton provato solo con risposte simulate |
| 6. Comunicazione, report, ispettore | fatta |
| 7. Messa in esercizio | codice pronto; **da fare** configurazione e scelte dell'ente |
| 8. Estensioni | da fare |

"Fatta" significa scritta, con test sulla logica e provata nel browser con dati
demo in memoria. Non è ancora stata provata su un PostgreSQL installato.

### Fase 1: Identità e amministrazione

Account per amministratore, docente, allievo e ispettore; accesso con password;
link monouso di primo accesso e di reimpostazione; limite ai tentativi;
sospensione immediata; importazione da CSV; dati dell'ente.

Fatto quando: un amministratore crea un utente, l'utente sceglie la password ed
entra; un utente sospeso viene disconnesso alla richiesta successiva.

### Fase 2: Progettazione dei corsi

Corsi, moduli e lezioni con riordino; editor a blocchi (testo, titolo, immagine,
video, audio, file, riquadro, espandibile, domanda di autoverifica); bozza e
pubblicazione; percorso sequenziale; duplicazione di un corso.

Fatto quando: un docente crea un corso da zero e un allievo iscritto lo segue.

### Fase 3: Esercizi e valutazione

Otto tipi di domanda: scelta singola, scelta multipla, vero o falso,
completamento, abbinamento, ordinamento, numerica, aperta. Inserimento rapido
incollando un testo. Tentativi, tempo, soglia, mescolamento, estrazione casuale,
soluzioni. Compiti con consegna di file. Correzione manuale e registro dei voti.

Fatto quando: un quiz si corregge da solo, una risposta aperta passa dal docente
e il voto compare all'allievo.

### Fase 4: Oggetti SCORM

Importazione di zip dal browser; generatore che trasforma lezioni ed esercizi in
pacchetti SCORM 1.2 o 2004, da scaricare o pubblicare nel corso.

Fatto quando: un pacchetto generato si reimporta e registra stato e punteggio.

### Fase 5: Frequenza, attestati, gradimento

Calendario con piattaforma e link; ingresso alle lezioni live; appello per le
lezioni in presenza; tempo di studio misurato dal server con conferma della
presenza dove la regione la chiede; requisiti e rilascio degli attestati con
codice di verifica pubblica; questionario anonimo.

Fatto quando: l'attestato si emette solo con i requisiti soddisfatti e la
pagina pubblica ne conferma la validità.

### Fase 6: Comunicazione, report, ispettore

Avvisi, notifiche, discussioni e assistenza; cruscotti per ruolo; esportazioni
CSV; area ispettore in sola lettura con registri, fascicolo, attestati e log,
limitabile per regione e con scadenza.

Fatto quando: l'ispettore consulta tutto ciò che gli compete e nessuna azione di
scrittura gli è possibile.

### Fase 7: Messa in esercizio

Da fare prima di usare Aula con allievi veri. Richiede scelte e risorse
dell'ente, non solo codice.

1. Hosting con HTTPS e PostgreSQL. Installazione, copia fuori sede e prova di ripristino
   sono pronte e provate in locale ([INSTALLAZIONE.md](INSTALLAZIONE.md)). Restano
   dell'ente: server, nome a dominio, archivio per le copie, quanto conservarle (10 anni
   per il fascicolo) e la prima prova di ripristino sul server vero (CAL-07).
2. Servizio email. Codice, guida ([INSTALLAZIONE.md](INSTALLAZIONE.md#email)) e comando di
   controllo `prova-posta` sono pronti e provati con un server SMTP locale. Restano
   dell'ente: servizio, mittente, record SPF e DKIM, e la prova con una casella vera.
3. Origine separata per i pacchetti SCORM. Codice, configurazione HTTPS e guida
   ([INSTALLAZIONE.md](INSTALLAZIONE.md#secondo-dominio-per-i-pacchetti-scorm)) sono pronti
   e provati in locale con due nomi. Resta dell'ente il secondo dominio, da puntare allo
   stesso server.
4. Informativa privacy, registro dei trattamenti, nomine dei fornitori. Le bozze, ricavate
   dal codice, sono in [privacy/LEGGIMI.md](privacy/LEGGIMI.md). Restano dell'ente: dati e
   fornitori da completare, controllo del DPO o di un legale, firme. Aula non sa ancora
   cancellare account e dati scaduti: va risolto prima di pubblicare i tempi di conservazione.
5. Validazione delle regole regionali da parte dell'ufficio accreditamento. Il fascicolo
   con le domande e il foglio da firmare è pronto:
   [VALIDAZIONE-REGIONI.md](VALIDAZIONE-REGIONI.md). Restano le risposte dell'ufficio, poi
   le modifiche ad Aula. Tre risposte possono cambiare molto: se la DGR 133/2022 vale ancora
   (D1), su cosa si basa oggi la distanza in Campania (D2), se in Calabria servono il
   blocco a 8 ore e la pausa automatica (D6).
6. Verifica di accessibilità con utenti e tecnologie assistive. Il controllo tecnico è fatto e
   si ripete con `npm run accessibilita`; compiti, scheda e istruzioni per la prova sono in
   [ACCESSIBILITA.md](ACCESSIBILITA.md). Restano dell'ente: la prova con le persone e gli
   screen reader veri, il parere legale su Legge 4/2004 e D.Lgs. 82/2022, la dichiarazione.
   Restano in Aula: tempo aggiuntivo per singolo allievo e PDF strutturati.
7. Prova di carico e test di sicurezza indipendente. La prova di carico è fatta su un server
   simulato e si ripete con `npm run prova-carico`; la revisione interna della sicurezza è
   fatta e i difetti sono corretti. Risultati, limiti noti e incarico pronto da mandare sono
   in [CARICO-E-SICUREZZA.md](CARICO-E-SICUREZZA.md). Restano dell'ente: la prova di carico
   sul server vero e il test indipendente, da affidare e superare prima degli allievi veri.
8. Se l'ente eroga corsi sulla sicurezza: il verbale (ASR-06) è confrontato con il testo
   dell'Accordo e corretto; la spunta "Corso sulla sicurezza sul lavoro" accende insieme
   presa visione (ASR-08) e blocco al 90% (ASR-03). Confronto, limiti e istruzioni sono in
   [CORSI-SICUREZZA.md](CORSI-SICUREZZA.md). Restano dell'ente: quali corsi segnare, i nomi
   per la scheda progettuale, le firme, l'elenco dei docenti e il controllo di un verbale
   di prova.
9. Se vendi corsi: Aula ha la funzione online di recesso, le informazioni prima dell'ordine,
   il trattamento IVA per edizione, i dati e le scadenze delle fatture. Fuori dalla demo la
   vendita resta chiusa finché mancano i dati dell'ente o le condizioni sono di esempio.
   Confronto con le norme, domande per il legale e il commercialista e bozza delle condizioni
   sono in [VENDITE.md](VENDITE.md). Restano dell'ente: i due controlli, l'IVA di ogni corso,
   il programma di fatturazione. Con Stripe attivo va citato nell'informativa (la bozza della
   fase 7.4 lo prevede).

### Fase 8: Estensioni

Già fatto: catalogo pubblico, registrazione e iscrizione autonoma, ordini con
bonifico confermato dalla segreteria, pagamento con carta tramite Stripe,
annullamenti e rimborsi registrati. Il collegamento a Stripe è provato con uno
Stripe finto: va ancora provato con le chiavi di prova dell'ente.

In ordine di utilità stimata: autenticazione a due fattori, generazione di
domande con AI da far rivedere al docente, firma digitale degli attestati, SPID
o SSO aziendale, badge e percorsi tra corsi, xAPI e LTI, più enti sulla stessa
installazione, collegamenti a HR e CRM.

## 5. Rischi aperti

| Rischio | Contromisura |
| --- | --- |
| Regole regionali non validate | restano "bozza": avvisi, mai giudizi di conformità. Fascicolo pronto per l'ufficio (fase 7.5) |
| Calabria: l'atto chiede blocco a 8 ore e pausa automatica, Aula avvisa soltanto | niente ore asincrone in Calabria prima delle risposte D1 e D6 |
| Tempo asincrono sovrastimato | il tempo si ferma a pagina nascosta o senza conferma |
| Gradimento riconoscibile in classi piccole | risultati visibili solo da 3 risposte in su |
| SCORM nella stessa origine | si risolve con `AULA_SCORM_URL` (fase 7.3); senza, in esercizio si usano solo pacchetti creati da Aula |
| Nessun test di sicurezza indipendente | niente allievi veri prima del rapporto e del secondo controllo (fase 7.7) |
| Backup mai eliminati, copia fuori sede da attivare | archivio e regola di conservazione da scegliere (fase 7.1) |
| Corsi sulla sicurezza: Aula non controlla se la modalità è ammessa, né l'esito di colloqui e prove pratiche | lo verifica l'ente prima di pubblicare il corso e di emettere gli attestati (fase 7.8) |
| Vendita: recesso, IVA e condizioni non validati | niente vendite prima delle risposte di legale e commercialista (fase 7.9) |
| Account, accessi e indirizzi IP mai cancellati | registrazione autonoma chiusa finché non c'è la cancellazione (fase 7.4) |

## 6. Fonti

- [Accordo Stato-Regioni 59/CSR, pagina del Ministero del Lavoro](https://lavoro.gov.it/temi-e-priorita/salute-e-sicurezza/focus/pagine/accordo-stato-regioni-del-17042025-materia-di-formazione)
- [Regione Piemonte, D.D. 351/2025](https://www.regione.piemonte.it/web/media/49863/download)
- [Regione Lazio, D.D. G02642/2025, allegato 3](https://regione.lazio.it/sites/default/files/documentazione/2025/AGC-DD-G02642-04-03-2025-Allegato3.pdf)
- [Forma.Temp, guida all'iscrizione delle piattaforme FaD](https://formatemp.it/documenti/politiche-attive/guida_iscrizione_elenchi_sezc.pdf)
- [Garante privacy, esami e corsi a distanza](https://www.garanteprivacy.it/it/temi/istruzione-e-formazione/esami-e-corsi-a-distanza)
- [AgID, linee guida sull'accessibilità dei servizi](https://www.agid.gov.it/it/notizie/european-accessibility-act-eaa-pubblicate-le-linee-guida-agid-sullaccessibilita-dei-servizi)
- [OWASP, Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [SCORM Run-Time Reference](https://scorm.com/scorm-explained/technical-scorm/run-time/run-time-reference/)
- [Moodle, Quiz settings](https://docs.moodle.org/503/en/Quiz_settings)
- Guide alle funzioni: [D2L](https://www.d2l.com/blog/lms-features/),
  [TalentLMS](https://www.talentlms.com/blog/top-lms-features/),
  [Schoolmaker](https://schoolmaker.com/blog/lms-features-checklist)
