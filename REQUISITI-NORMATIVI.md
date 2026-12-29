# REQUISITI-NORMATIVI.md — prove di frequenza e fruizione (bozza del 7 dicembre 2026)

> **Stato: bozza di lavoro, non validata.** Questo file raccoglie requisiti
> ricavati da atti regionali reperiti online il 7 dicembre 2026. Non stabilisce
> che la piattaforma "è conforme" a nulla. Ogni riga va validata dall'ufficio
> accreditamento, che deve anche confermare quali atti sono in vigore e quali si
> applicano a ciascun tipo di corso (finanziato, autofinanziato, riconosciuto).
> I requisiti sono riportati in sintesi: fa fede il testo dell'atto.

## Quadro comune

| ID | Requisito (sintesi) | Atto e punto |
| --- | --- | --- |
| COM-01 | Professioni regolamentate: FAD fino al 50% delle ore di teoria, di norma 40% sincrona e 10% asincrona | Accordo Conferenza delle Regioni 21/181/CR5a/C17 del 3.11.2021, come recepito da Calabria (DGR 133/2022, All. 2, art. 3) e Piemonte (DD 554/2025, §6.2) |
| COM-02 | Formazione non regolamentata: disciplina separata | Accordo 22/230/CR6/C17 del 21.12.2022 e integrazione 24/141/CR08/C17. Testo non letto in questa ricerca: **da acquisire** |

## Calabria

Atto principale: DGR n. 133 del 28.3.2022, Allegato 2 (linee guida regionali).
https://www.regione.calabria.it/wp-content/uploads/2022/04/dgr-n.-133_2022.pdf

| ID | Requisito (sintesi) | Punto | Impatto su Aula |
| --- | --- | --- | --- |
| CAL-01 | Asincrona: tracciamento dell'erogazione e report di fruizione. Sincrona: autenticazione, tracciamento della presenza di docenti e discenti, registro presenze online | All. 2, art. 4 | `presenze_live`, `eventi_fruizione` |
| CAL-02 | Tracciamento per singolo allievo: identità, data, tempo di collegamento, oggetti visti, test | All. 2, art. 4 | `eventi_fruizione`, `tentativi_scorm` |
| CAL-03 | Limite giornaliero di 8 ore; pausa di 15 minuti ogni 120; pop-up di verifica della presenza; help desk | All. 2, art. 4 | regole in `regioni/calabria.ts` |
| CAL-04 | Report di collegamento per utente con giorno, fascia oraria e durata | All. 2, art. 4 | `generaReportFrequenza` |
| CAL-05 | Accesso riservato in sola visione per l'Amministrazione; link e credenziali all'ufficio controlli | All. 2, artt. 4, 7, 11 | ruolo "ispettore" in sola lettura |
| CAL-06 | Oggetti didattici compatibili AICC o SCORM; componenti LMS, CMS, repository | All. 2, art. 6 | `pacchetti_scorm` |
| CAL-07 | Verifica dell'identità all'accesso; tracciato stampabile; report PDF di fine corso; backup notturno | All. 2, art. 6 | autenticazione, report, operazioni |
| CAL-08 | Corsi autofinanziati: fornire alla Regione link e credenziali della piattaforma FAD, se autorizzata | D.D.G. 8361 dell'11.8.2021, All. A, art. 5 c. 8 | come CAL-05 |

Da validare: (a) nel testo della DGR 133/2022 compare anche un "20%" che sembra
in contrasto con il 50% dell'art. 3; (b) nessun periodo di conservazione dei dati
trovato nell'atto; (c) nuove linee guida per l'accreditamento pubblicate nel 2026
(https://www.regione.calabria.it/wp-content/uploads/2026/07/All.-1-4.pdf): non
lette, verificare se cambiano i requisiti FAD; (d) i singoli avvisi finanziati
(es. GOL, FSE+) possono imporre regole proprie, ad esempio la sola modalità sincrona.
D.D.G. 8361/2021: https://www.regione.calabria.it/wp-content/uploads/2021/11/allegato_a--decreto-n.-8361.pdf

## Campania

Atto principale per l'autofinanziata: "Manuale operativo per la formazione
professionale autofinanziata" (piattaforma SILF), attuativo della D.G.R. 294/2018.
https://burc.regione.campania.it/eBurcWeb/directServlet?DOCUMENT_ID=127895&ATTACH_ID=191062

| ID | Requisito (sintesi) | Punto | Impatto su Aula |
| --- | --- | --- | --- |
| CAM-01 | DaD = sincrona in videoconferenza; FaD = asincrona | Manuale operativo, art. 14 c. 1 | due tipi di attività |
| CAM-02 | Tracciare la presenza di docenti, allievi e tutor: log-in, effettività della connessione, attività, interattività. Report giornalieri automatici, conservati almeno tre mesi dalla fine dell'attività | art. 14 c. 3 | `presenze_live`, `report_frequenza` |
| CAM-03 | Prima dell'avvio: link e credenziali per l'accesso remoto dell'Amministrazione e relazione sulle modalità (tracking, report) | art. 7 cc. 7-9 | ruolo "ispettore" |
| CAM-04 | Report FaD per utente: giorno, fascia oraria, durata di ogni collegamento, attività svolta; da caricare su SILF entro 5 giorni | art. 12 c. 2 | `generaReportFrequenza` |
| CAM-05 | Assenze registrate entro 30 minuti (mancato ingresso) o 15 minuti (uscita anticipata) | artt. 12 e 15 | `calcolaMinutiPresenza` |
| CAM-06 | Fruizione asincrona entro le 24:00 del settimo giorno dalla calendarizzazione | art. 8 c. 7 | `regioni/campania.ts` |
| CAM-07 | Corsi FSE+: FAD al massimo 40% delle ore; piattaforma sotto controllo di un tutor; tempi di utilizzo registrati, log-file disponibili alla Regione su richiesta; almeno una verifica finale | Linee guida per i beneficiari PR Campania FSE+ 2021-2027, v. 2 (aprile 2024), §2.2.2 | esportazione dei log |

Da validare: numero e data del decreto che approva il Manuale operativo (non
presenti nel testo letto); versione vigente del Manuale; versione vigente delle
Linee guida FSE+ (https://fse.regione.campania.it/wp-content/uploads/2024/05/Linee-guida-per-i-beneficiari.pdf);
gli "ulteriori standard per i web service di monitoraggio" citati all'art. 14 c. 4.

## Piemonte

Atto principale: D.D. n. 554 del 26.9.2025 (A1504D), "Standard di progettazione
dei percorsi – settembre 2025", sezione 6 "Linee guida per la FAD".
https://www.regione.piemonte.it/governo/bollettino/abbonati/2025/40/attach/dda1500000554_11600.pdf

| ID | Requisito (sintesi) | Punto | Impatto su Aula |
| --- | --- | --- | --- |
| PIE-01 | Requisiti essenziali: tracciabilità delle ore erogate ed evidenza di quelle fruite dai singoli allievi | §6.1 | `presenze_live`, `eventi_fruizione` |
| PIE-02 | Tutoraggio, assistenza e monitoraggio della fruizione, sistematici | §6.1 | tutor AI e `allievi_inattivi` come supporto, non come sostituto |
| PIE-03 | Non regolamentate: FAD fino al 50% delle ore teoriche, solo sincrona | §6.1 | `regioni/piemonte.ts` |
| PIE-04 | Regolamentate: di norma 50% della teoria (40% sincrona, 10% asincrona), salvo disciplina del profilo | §6.2 | `regioni/piemonte.ts` |
| PIE-05 | Accreditamento specifico per la tipologia FAD | §6.1 | fuori dal software |

Da validare: la D.D. 554/2025 non precisa quali log o report produrre. La
D.D. n. 351 del 18.6.2025 riguarda controllo e monitoraggio della FAD
("Tracciatura della FAD"): letta il 15 dicembre 2026, vedi PIE-06
(https://www.regione.piemonte.it/web/media/49863/download), va acquisito perché
è il riferimento per i controlli. Pagina di riferimento:
https://www.regione.piemonte.it/web/temi/istruzione-formazione-lavoro/formazione-professionale/direttive-regionali/direttiva-per-riconoscimento-corsi

## Aggiunte del 15 dicembre 2026 (bozza, da validare)

L'Accordo Stato-Regioni 59/CSR del 17.4.2025 riguarda la formazione sulla
sicurezza sul lavoro. Per gli altri corsi le sue soglie sono un riferimento, non
un obbligo. Gli ID sono quelli di [docs/PIANO-LMS.md](docs/PIANO-LMS.md), con le
fonti.

| ID | Requisito (sintesi) | Punto | In Aula | Limiti |
| --- | --- | --- | --- | --- |
| ASR-01 | Certificare svolgimento, completamento, durata e verifiche per unità didattica | parte IV, 3.3.2 | `progressi_lezioni`, `eventi_fruizione` | |
| ASR-02 | Corsi conformi a SCORM o equivalente | parte IV, 3.3.2 | generatore e lettore SCORM | |
| ASR-03 | Frequenza di almeno il 90% per la verifica finale | parte I, 3 e) | soglia per corso, controllata all'emissione dell'attestato | non blocca l'avvio della verifica |
| ASR-04 | Almeno 30 domande (10 negli aggiornamenti), 3 alternative, soglia 70% | parte IV, 6 | avvisi nell'editor | avvisi, non blocchi |
| ASR-05 | Contenuto dell'attestato | parte I, 6 | `attestati`; un layout si può usare solo se ha i contenuti obbligatori | firma a mano sulla stampa |
| ASR-06 | Verbale della verifica e fascicolo conservato 10 anni | parte I, 5 e 7 | registro dell'edizione, stampabile | manca il verbale; la conservazione dipende dai backup |
| ASR-07 | Gradimento anonimo | parte IV, 5 | `risposte_gradimento` | risultati da 3 risposte in su |
| ASR-08 | Scheda progettuale con presa visione | parte IV, 3.3.4 | obiettivi e programma nella pagina del corso | manca la presa visione per corso |
| ASR-09 | Niente social login; consenso archiviato | parte IV, 3.2.3 | `consensi`, con versione e data | testi dell'ente da scrivere |
| PIE-06 | Piattaforma e link a calendario per ogni lezione in FAD | Piemonte, D.D. 351 del 18.6.2025 | `sessioni_live` | un link mancante non blocca la creazione |

Novità sui requisiti già elencati:

- **CAL-03**: la conferma periodica di presenza c'è per lezioni, compiti ed
  esercizi di Aula. Non c'è dentro i contenuti SCORM.
- **CAL-05, CAM-03**: l'ispettore ha un account proprio, limitabile per regione e
  con scadenza. Le consultazioni finiscono in `audit_log`.
- **CAL-07**: accesso con email e password personale. Verifica dell'identità e
  backup restano a carico dell'ente.
- **Calcolo del tempo asincrono**: le lezioni di Aula entrano nel report di
  frequenza. Tra due segnali di attività si contano al massimo 3 minuti; per gli
  SCORM resta il limite precedente di 30. **Da validare.**

## Domande per l'ufficio accreditamento

1. Per ciascun corso a catalogo: quale regime si applica (regolamentato o no,
   finanziato da quale avviso)?
2. Quali atti sopra sono superati o integrati da atti più recenti?
3. Per quanto tempo vanno conservati log e report, per regione e per avviso?
4. Quale formato di report accetta ciascun sistema regionale (SILF, SISFO,
   sistema informativo Piemonte)?
5. Il tutor AI può concorrere al requisito di tutoraggio o è solo un supporto?
