# Privacy: cosa fare prima di aprire Aula

> **Sono bozze, non un parere legale.** Descrivono cosa fa davvero il codice di Aula a
> dicembre 2026. Vanno completate dall'ente e controllate dal DPO o da un legale.
> Le parti tra parentesi quadre sono da compilare, confermare o togliere.

| File | A cosa serve |
| --- | --- |
| [informativa-allievi.txt](informativa-allievi.txt) | testo da incollare in **Impostazioni → Documenti per gli allievi** |
| [informativa-personale.txt](informativa-personale.txt) | da consegnare a docenti, amministratori e ispettori: Aula non la mostra |
| [registro-trattamenti.md](registro-trattamenti.md) | registro del titolare (art. 30 GDPR) |
| [nomina-responsabile.md](nomina-responsabile.md) | accordo da firmare con i fornitori che non ne hanno uno (art. 28 GDPR) |

## In che ordine

1. Decidi [chi è il titolare](#chi-è-il-titolare) e rispondi alle [domande per il DPO](#domande-per-il-dpo-o-il-legale).
2. Scegli i fornitori e firma gli accordi **prima** di caricare dati veri.
3. Completa registro e informative con i nomi dei fornitori e i Paesi.
4. Cerca `[` nei due file `.txt`: non deve restare nessuna parentesi quadra.
5. Incolla l'informativa in Impostazioni. Ogni modifica successiva crea una nuova versione,
   che tutti gli allievi devono confermare: meglio incollarla una volta sola, definitiva.
6. Consegna l'altra informativa al personale, con istruzioni scritte su come usare i dati.

## Chi è il titolare

È l'ente che organizza i corsi e decide perché si usano i dati. Se Aula la gestisce
un'altra società per conto dell'ente, quella società è **responsabile**: firma la nomina con
l'ente, tiene un proprio registro (art. 30, par. 2) e i fornitori qui sotto diventano suoi
sub-responsabili, da elencare nell'Allegato C.

## Fornitori da nominare

| Fornitore | Quando | Ruolo | Cosa firmare | Da controllare |
| --- | --- | --- | --- | --- |
| Server | sempre | responsabile | il suo accordo, di solito allegato al contratto | Paese del centro dati, sub-responsabili |
| Archivio fuori sede | sempre | responsabile, anche se i dati sono cifrati | il suo accordo | Paese; fornitore diverso dal server |
| Email | se attiva | responsabile | il suo accordo | Paese; per quanto tempo tiene i messaggi; statistiche di apertura e clic spente |
| BigBlueButton gestito da terzi | se usato | responsabile | il suo accordo o il [modello](nomina-responsabile.md) | registrazioni spente, tempi di cancellazione |
| Altra piattaforma indicata nei link delle dirette | se usata | di solito responsabile | il suo accordo | account dell'ente, non personale del docente |
| Assistenza tecnica ad Aula | se esterna | responsabile, con amministratori di sistema | il [modello](nomina-responsabile.md) | elenco dei nomi, verifica annuale |
| Anthropic (tutor AI) | se c'è `ANTHROPIC_API_KEY` | responsabile | nulla: l'accordo è compreso nei termini commerciali | vedi sotto |
| Stripe (carte) | se ci sono le chiavi Stripe | responsabile e, per frodi e antiriciclaggio, titolare autonomo | nulla: l'accordo è compreso nel contratto | vedi sotto |
| YouTube, Vimeo | se una lezione usa un loro video | titolari autonomi | nessuna nomina | più semplice caricare il video come materiale |
| Regioni, enti finanziatori, banca | sempre | titolari autonomi | nessuna nomina | vanno citati nell'informativa |

**Anthropic.** Per i clienti europei il contratto è con Anthropic Ireland, Limited. L'account
deve essere commerciale e intestato all'ente. Dall'accordo letto (versione del 24 febbraio
2025, da confrontare con quella vigente): avviso di una violazione entro 48 ore, 15 giorni
per opporsi a un nuovo sub-responsabile, clausole tipo per i trasferimenti, nessuna
categoria particolare di dati.

**Stripe.** L'accordo prevede l'avviso di una violazione entro 48 ore e 30 giorni per opporsi a un
nuovo sub-responsabile, ma avvisa solo chi si iscrive alle sue notifiche: iscriviti. La società con cui
si firma dovrebbe essere Stripe Payments Europe, Limited: va verificato nel contratto.

## Tempi di conservazione

Proposte, da confermare. Le stesse sono nelle informative e nel registro.

| Cosa | Proposta | Perché | Cosa fa oggi Aula |
| --- | --- | --- | --- |
| Fascicolo: frequenza, prove, attestati, registro delle attività | 10 anni dalla fine del corso | obbligatorio per i corsi sulla sicurezza (ASR-06). Per gli altri il tempo può essere più breve: dipende da regione e avviso | non cancella |
| Ordini | 10 anni | art. 2220 del codice civile | non cancella |
| Account senza corsi | 12 mesi dall'ultimo accesso | scelta dell'ente | si può solo sospendere |
| Discussioni e assistenza | 12 mesi dalla fine del corso | scelta dell'ente | non cancella |
| Accessi e indirizzi IP | 6 mesi | minimo chiesto dal Garante per gli accessi degli amministratori di sistema | non cancella |
| Storico delle email | 90 giorni | serve a capire i mancati recapiti | **cancella da sola** |
| Backup e copie | [DA COMPLETARE] | vedi [INSTALLAZIONE.md](../INSTALLAZIONE.md#backup-e-copia-fuori-sede) | non cancella |

Per i corsi con fondi europei (FSE+) l'avviso indica un proprio termine: fa fede quello. I termini
trovati negli atti regionali sono in [VALIDAZIONE-REGIONI.md](../VALIDAZIONE-REGIONI.md), domanda D23.

## Cosa manca in Aula

Le bozze promettono cose che il codice ancora non fa. Finché non sono risolte, vanno gestite
a mano o tolte dal testo.

| Mancanza | Conseguenza | Finché non c'è |
| --- | --- | --- |
| **Cancellare un account o i dati scaduti** | a chi si registra, non segue corsi e chiede di essere cancellato, l'ente può solo sospendere l'account | tieni chiusa la registrazione autonoma, oppure prevedi un intervento sul database |
| Cancellare accessi e indirizzi IP dopo 6 mesi | crescono senza fine | non pubblicare il termine di 6 mesi |
| Mostrare l'informativa a docenti, amministratori e ispettori | non la ricevono da Aula | consegnala a parte |
| Rileggere l'informativa | dopo la conferma nessun menu la riapre, e nel catalogo pubblico non c'è | pubblicala anche sul sito dell'ente |
| Chiedere conferma prima di caricare un video di YouTube o Vimeo | il browser si collega a loro appena il video entra nella pagina | carica i video come materiali |
| Un canale per i certificati di assenza | possono finire nell'assistenza, che docente e segreteria leggono | indica un canale dell'ente nell'informativa |

Il server MCP "formazione" passa dati degli allievi a un assistente AI. È nato per i dati demo:
non collegarlo ai dati veri senza un accordo con il fornitore dell'assistente e una riga nel registro.

## Domande per il DPO o il legale

1. **Basi giuridiche.** Quale vale per ciascun tipo di corso? Per esami e corsi a distanza il Garante
   indica obbligo di legge e interesse pubblico, non il consenso, ma parla soprattutto di enti pubblici.
2. **Valutazione d'impatto (DPIA).** Aula misura il tempo in modo automatico e chiede conferme di
   presenza; può esserci un tutor AI; tra gli allievi possono esserci minori o dipendenti. Sono
   elementi presenti nell'elenco del Garante. Consiglio di farla, o di scrivere perché non serve.
3. **DPO.** È obbligatorio per gli enti pubblici e per chi osserva persone in modo regolare e su
   larga scala. L'ente rientra?
4. **Lavoratori.** Aula registra orari e operazioni dei docenti. Se sono dipendenti, si applica
   l'art. 4 della legge 300/1970? E per i dipendenti che le aziende mandano ai corsi?
5. **Minori.** Ci sono allievi sotto i 18 anni? Sotto i 14 il tutor AI richiede il consenso dei genitori.
6. **Tutor AI.** Aiuta e non valuta, quindi non sembra un sistema ad alto rischio per l'AI Act: conferma?
   L'obbligo di dire che si parla con un'AI vale già: la pagina lo chiama "Tutor AI" e l'informativa lo spiega.
7. **Decisioni automatiche.** Il blocco della verifica sotto la soglia di frequenza rientra nell'art. 22?
   Chi controlla i casi contestati? In Aula una persona può correggere solo le risposte aperte.
8. **Registro.** Il Consiglio UE ha approvato l'11 dicembre 2026 una modifica che esonera molte
   organizzazioni sotto i 1.000 dipendenti, salvo rischi elevati. A fine dicembre 2026 non risulta
   pubblicata in Gazzetta ufficiale. Consiglio di tenere comunque il registro.

## Fonti

Lette il 29 dicembre 2026.

- Garante: [registro dei trattamenti](https://www.garanteprivacy.it/home/faq/registro-delle-attivita-di-trattamento)
  (con i modelli per titolare e responsabile),
  [esami e corsi a distanza](https://www.garanteprivacy.it/it/temi/istruzione-e-formazione/esami-e-corsi-a-distanza),
  [amministratori di sistema](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/1577499)
- Anthropic: [accordo sui dati](https://privacy.claude.com/en/articles/7996862-how-do-i-view-and-sign-your-data-processing-addendum-dpa),
  [conservazione](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data),
  [termini commerciali](https://www.anthropic.com/legal/commercial-terms)
- Stripe: [accordo sui dati](https://stripe.com/legal/dpa)

Non lette per intero: controllare il testo ufficiale.

- [Sub-responsabili di Stripe](https://stripe.com/legal/service-providers), con l'iscrizione alle notifiche
- [Trattamenti che richiedono la DPIA](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9058979), Garante, provvedimento 467/2018
- [Clausole tipo tra titolare e responsabile](https://eur-lex.europa.eu/eli/dec_impl/2021/915/oj), decisione (UE) 2021/915
- [Legge 132/2025 sull'intelligenza artificiale](https://www.normattiva.it/eli/id/2025/09/25/25G00143), art. 4
- [Modifica dell'art. 30 GDPR](https://pitch.law/academy/news/2026-12-omnibus-iv-gdpr-records-exemption) e
  [rinvio dell'AI Act per i sistemi ad alto rischio](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement-postponed-high-risk-deadlines-and-other-key-changes/): articoli di studi legali
