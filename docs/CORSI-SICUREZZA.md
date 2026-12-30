# Corsi sulla sicurezza sul lavoro

Se l'ente eroga corsi sulla salute e sicurezza sul lavoro (D.Lgs. 81/2008), si applica
l'Accordo Stato-Regioni 59/CSR del 17 aprile 2025. Questo documento confronta Aula con il
testo dell'Accordo e dice cosa resta da fare a mano. Per gli altri corsi non serve.

Confronto del 30 dicembre 2026, sul testo pubblicato dal Ministero del Lavoro e sulle sue
FAQ del 27 marzo 2026 ([fonti](#fonti)). **Non è un giudizio di conformità**: lo può dare
solo chi risponde del corso, con l'ufficio accreditamento.

## Come si attiva

1. Corso → Impostazioni → spunta **Corso sulla sicurezza sul lavoro**.
2. Compila **Riferimento normativo** e, più in basso, **Scheda progettuale**.
3. Guarda **Pronto per la classe?** nella pagina del corso: dice cosa manca.
4. Edizione → Attestati → **Scheda del corso**: rileggila prima di iscrivere gli allievi.

Con quella spunta Aula accende da sola tre regole, che nessuno può spegnere:

| Regola | Effetto | Punto dell'Accordo |
| --- | --- | --- |
| Frequenza minima di almeno il 90% (ASR-03) | sotto la soglia non si salva il corso | parte I, 3 e) |
| Verifica finale solo con la frequenza (ASR-03) | chi è sotto la soglia non può iniziarla | parte I, 3 e) |
| Presa visione e accettazione della scheda (ASR-08), nei corsi e-learning o misti | le lezioni online si aprono dopo la conferma; resta una copia di ciò che l'allievo ha letto, con data e ora | parte IV, 3.3.4 |

Se l'edizione è già partita, la spunta la mette solo l'amministratore. Da quel momento gli
allievi trovano le lezioni chiuse finché non confermano la scheda. Le lezioni in diretta e
in aula restano aperte.

## Il verbale della verifica finale (ASR-06)

Elementi minimi della parte I, punto 5. Si scarica da Edizione → Attestati.

| L'Accordo chiede | Prima | Adesso |
| --- | --- | --- |
| Dati identificativi del soggetto formatore | nome e sede | anche il codice fiscale |
| Tipologia e durata del modulo o dei moduli | titolo e ore | anche modalità, riferimento normativo e attività online di ogni modulo |
| Elenco degli ammessi e relativo esito | tutti gli iscritti, senza dire chi era ammesso | tabella degli ammessi; i non ammessi a parte, con la loro frequenza |
| Luogo e data della verifica | solo la data di ogni consegna | data della verifica; luogo scritto da Aula solo se il corso è tutto in e-learning, altrimenti da compilare |
| Firma del responsabile del progetto formativo | «responsabile», generico | ruolo esatto e nome, preso dalla scheda progettuale |
| Esiti documentati | punti ed esito | anche le risposte esatte, ad esempio 24/30 |
| Per un colloquio, gli argomenti trattati | nessuno spazio | spazio dedicato |

Altre due differenze trovate nel confronto:

- **Corsi senza verifica online.** Il verbale non si poteva scaricare, ma l'Accordo lo chiede
  per ogni corso (FAQ 51). Ora c'è anche per colloquio, simulazione e prova pratica: gli
  ammessi li scrive Aula, data, esito e argomenti si scrivono a mano.
- **Il 70% si conta sulle domande** (parte IV, 6.3), mentre la soglia di Aula si conta sui punti.
  Se tutte le domande valgono uguale è la stessa cosa. Altrimenti l'editor avvisa, e il
  verbale segnala chi ha superato la prova con meno del 70% di risposte esatte.

## La scheda progettuale (ASR-08)

Elementi della parte IV, punto 3.3.4. Prima la scheda aveva programma, modalità e durata.

| N. | L'Accordo chiede | Da dove viene |
| --- | --- | --- |
| 1 | Programma, con moduli, unità e tempi | lezioni pubblicate |
| 2 | Modalità e strumenti | modalità del corso |
| 3 | Responsabile, tutor di contenuto, tutor di processo, sviluppatore | **da scrivere** |
| 4 | Autori dei contenuti di ogni unità | **da scrivere** |
| 5 | Scheda tecnica della piattaforma | testo di Aula |
| 6 | Iscrizione, credenziali, dati personali | testo di Aula |
| 7 | Eventuali requisiti di ingresso | da scrivere, se ci sono |
| 8 | Come si tracciano le attività | testo di Aula |
| 9 | Tempi di disponibilità e di fruizione | date dell'edizione, durata delle lezioni |
| 10 | Verifiche intermedie e finali | esercizi del corso |

I testi di Aula stanno in `packages/core/src/didattica/scheda-corso.ts`: vanno rivisti se la
piattaforma cambia.

## Il fascicolo del corso

Va conservato almeno 10 anni dal soggetto formatore, su carta o in formato elettronico
(parte I, punto 7).

| Contenuto | In Aula | Da fare a mano |
| --- | --- | --- |
| Dati anagrafici dei partecipanti | profilo degli allievi, verbale | |
| Registro delle presenze con firme | registro in PDF, con orari misurati dal server | firme per le lezioni in aula |
| Elenco dei docenti con firme | **manca**: c'è solo il docente dell'edizione | un foglio a parte (FAQ 43) |
| Progetto formativo e programma | scheda del corso, da stampare | la parte didattica del progetto (parte IV, 2.6): strategia, metodi, materiali |
| Verbale della verifica finale | PDF | luogo, firma, eventuali argomenti del colloquio |

## Cosa Aula non controlla

- **Se la modalità è ammessa.** L'e-learning è vietato, per esempio, per preposti (anche
  l'aggiornamento), RSPP datore di lavoro (solo la formazione iniziale), formazione specifica a
  rischio medio o alto, attrezzature e ambienti confinati. Attrezzature e ambienti confinati
  si fanno solo in presenza. Tabelle in parte IV, 3.5.
- **Il tipo di verifica giusto.** Test, colloquio, simulazione o prova pratica dipendono dal corso
  (parte IV, 6.3).
- **Verifiche in videoconferenza.** Vanno fatte in diretta, vedendo i partecipanti (parte IV, 3.2.4).
  Aula apre la verifica a chi ha la frequenza, a qualsiasi ora.
- **Requisiti di docenti e tutor.** Il tutor è sempre previsto nei corsi a distanza e non può
  coincidere con il docente (FAQ 48 e 49).
- **Esito di colloqui e prove pratiche.** Aula non lo registra e non ne tiene conto: prima di emettere
  l'attestato va controllato il verbale firmato.
- **Il numero di domande** (30, o 10 negli aggiornamenti) e le tre alternative: l'editor avvisa, non blocca.
- **Verifiche dentro un pacchetto SCORM.** Il blocco della frequenza e il verbale valgono solo per la
  verifica finale creata con Aula.

## Cosa resta all'ente

1. Decidere quali corsi seguono l'Accordo e mettere la spunta prima di iscrivere gli allievi.
2. Nominare le figure della scheda progettuale e verificarne i requisiti (parte IV, 3.3.3).
3. Far controllare un verbale e una scheda di prova al responsabile del progetto formativo.
4. Stabilire come si firma il verbale: su carta o con firma digitale sul PDF.
5. Preparare il foglio con l'elenco dei docenti e le firme.
6. Chiedere all'ufficio accreditamento se la Regione aggiunge altro: l'Accordo lo permette.

## Fonti

- [Accordo 59/CSR, testo pubblicato dal Ministero del Lavoro](https://lavoro.gov.it/temi-e-priorita-salute-e-sicurezza/focus/accordo-stato-regioni-17042025-allegato)
  (PDF, 136 pagine): parte I alle pagine 8-9, parte IV alle pagine 92-108.
- [FAQ del Ministero del 27 marzo 2026](https://lavoro.gov.it/temi-e-priorita-salute-e-sicurezza/focus/faq-accordo-stato-regioni-27032026)
  (PDF): quesiti 43, 44, 48, 49, 51 e 52.
- [Gazzetta Ufficiale n. 119 del 24 maggio 2025](https://www.gazzettaufficiale.it/eli/id/2025/05/24/25A03080/sg).
