<div align="center">

# Gestione turnazione VF

**Turni, listone e ferie di una squadra dei Vigili del Fuoco, con Google Fogli e Telegram.**<br>
Gratis, senza server da gestire, per qualunque turno e sede.

[Installazione passo per passo](https://telegram-ferie-mini-app.pages.dev/installa/) ·
[Guida per la squadra](https://telegram-ferie-mini-app.pages.dev/guida/) ·
[Guida per gli admin](https://telegram-ferie-mini-app.pages.dev/admin/) ·
[Regole del sistema](https://telegram-ferie-mini-app.pages.dev/regole/) ·
[Documentazione](#1-cosè)

![Google Apps Script](https://img.shields.io/badge/Google_Apps_Script-18181b?style=flat-square&logo=googleappsscript&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram_Bot-18181b?style=flat-square&logo=telegram&logoColor=white)
![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-18181b?style=flat-square&logo=cloudflarepages&logoColor=white)
![Costo](https://img.shields.io/badge/costo-0_%E2%82%AC-18181b?style=flat-square)

</div>

```mermaid
flowchart LR
    F["File Google<br/>turni, personale, ferie"]
    S["Apps Script<br/>il codice nel file"]
    B["Bot Telegram"]
    C["Canale della squadra<br/>listone, lavori, avvisi"]
    M["Pagina ferie<br/>calendario sul telefono"]
    F <--> S
    S <--> B
    B --> C
    B --> M
    M -- "un tocco = una ferie" --> S
    classDef base fill:#ffffff,stroke:#e4e4e7,color:#09090b
    classDef forte fill:#18181b,stroke:#18181b,color:#fafafa
    class S,B,C,M base
    class F forte
```

| Sei... | Parti da qui |
|---|---|
| Nella squadra e devi solo usarlo | [Guida per la squadra](https://telegram-ferie-mini-app.pages.dev/guida/): canale, registrazione al bot, ferie |
| Admin del turno | [Guida per gli admin](https://telegram-ferie-mini-app.pages.dev/admin/): comandi, invii a mano, avvisi, orari, squadra |
| Chi vuole controllare come funziona | [Regole del sistema](https://telegram-ferie-mini-app.pages.dev/regole/) (anche in [REGOLE.md](REGOLE.md)): ogni regola per tema, con filtri e spunte |
| Chi lo installa in un altro turno o sede | [Installazione](https://telegram-ferie-mini-app.pages.dev/installa/), poi [capitolo 4](#4-installazione-passo-per-passo) |

---

**Indice**

1. [Cos'è](#1-cosè)
2. [Come funziona](#2-come-funziona)
3. [Cosa serve](#3-cosa-serve)
4. [Installazione, passo per passo](#4-installazione-passo-per-passo)
5. [La pagina ferie (Mini App)](#5-la-pagina-ferie-mini-app)
6. [Uso di tutti i giorni](#6-uso-di-tutti-i-giorni)
7. [Aggiornare il codice](#7-aggiornare-il-codice)
8. [Sicurezza e dati](#8-sicurezza-e-dati)
9. [Avere una propria copia del sito (facoltativo)](#9-avere-una-propria-copia-del-sito-facoltativo)
10. [Problemi comuni](#10-problemi-comuni)
11. [Cosa c'è in questo repository](#11-cosa-cè-in-questo-repository)

---

## 1. Cos'è

- **I fogli restano quelli di sempre.** Un foglio "Servizio" per mese, poi Listone, Buoni Pasto, Ferie per CT, Rinforzi, Personale. Chi compila i turni non cambia abitudini.
- **Un bot Telegram scrive nel canale della squadra:** il listone a fine turno, i lavori del giorno, i promemoria, i resoconti di ferie e rinforzi. Se il listone non parte, riprova da solo e avvisa gli admin in privato.
- **Ognuno compila le proprie ferie dal telefono**, con un calendario dentro Telegram che scrive direttamente nel foglio.
- **Un solo file che va avanti da solo.** Contiene l'ultimo mese chiuso, il mese corrente e 5 mesi avanti. Ogni mese passato finisce in un file di archivio dell'anno. Il 1° gennaio Personale viene ripulito da chi non c'è più.
- **Costo zero, niente server.** Tutto gira su Google Apps Script. La pagina del calendario è una pagina statica su Cloudflare Pages.
- **Vale per qualunque turno e sede.** Lettera del turno e nome della sede si scrivono nel foglio, non nel codice.

## 2. Come funziona

```mermaid
flowchart LR
    subgraph TG["Telegram"]
        CAN["Canale della squadra"]
        BOT["Bot del turno"]
    end
    subgraph GOOGLE["Google, account della squadra"]
        AS["Apps Script<br/>Codice · Anni · Ferie"]
        FO[("File del turno<br/>Servizio, Listone, Ferie…")]
        AR[("Archivio dell'anno")]
    end
    subgraph CF["Cloudflare Pages"]
        PAG["Pagina ferie<br/>(statica, senza dati)"]
        API["Strato veloce /api<br/>(facoltativo)"]
    end
    AS -- "listone, avvisi, promemoria" --> CAN
    BOT <-- "webhook: comandi e bottoni" --> AS
    BOT -- "Apri il calendario" --> PAG
    PAG -- "legge e scrive le ferie" --> API
    API -- "in sottofondo" --> AS
    PAG -. "se /api non c'è" .-> AS
    AS <--> FO
    AS -- "mesi chiusi" --> AR
```

- **File Google.** I dati e le formule. Ogni turno ha il suo file.
- **Apps Script.** Il codice dentro il file. È fatto da tre file:
  - `Codice.gs`: listone, messaggi, PDF, email, menu;
  - `Anni.gs`: mesi, archivi, controllo completo, Log, admin;
  - `Ferie.gs`: bot, registrazione, calendario ferie.

  Gira con l'account Google della squadra, a orari fissi:

  | Quando | Cosa fa |
  |---|---|
  | 07:55 | Lavori del giorno nel canale |
  | 08:05 e 20:05 | Fine turno e listone del turno dopo |
  | Ogni ora | Recuperi se qualcosa non è partito, promemoria ferie, controllo della mattina |
  | Ogni mese | Nuovo mese in fondo, mese più vecchio in archivio |
  | 1° gennaio | Pulizia di Personale e nuovo archivio dell'anno |
- **Il file va avanti da solo.** Ogni mese lo script aggiunge un mese in fondo e sposta il più vecchio nell'archivio dell'anno (schema sotto).
- **Bot Telegram.** Ogni turno ha il suo bot e il suo canale.
- **Pagina ferie.** Una pagina sola, uguale per tutti, senza dati. Il bot di ogni turno la apre con l'indirizzo del proprio foglio dentro il link, quindi lo stesso sito serve tanti turni e sedi diversi.
- **Strato veloce (facoltativo).** Sullo stesso sito Cloudflare, un piccolo programma (`functions/api.js`) risponde alla pagina in circa 0,1 s e passa le modifiche al foglio in sottofondo (sezione 5.1).

**Il file che va avanti da solo:**

```mermaid
flowchart LR
    M0["Ultimo mese chiuso"] --> M1["Mese corrente"] --> M2["+1"] --> M3["+2"] --> M4["+3"] --> M5["+4"] --> M6["+5"]
    M0 -. "a fine mese" .-> A[("Archivio dell'anno")]
    M6 -. "a fine mese" .-> N["nuovo mese in fondo"]
```

## 3. Cosa serve

- Un account Google **della squadra**, non personale. Sarà il proprietario del file e dello script: se qualcuno cambia sede, tutto resta alla squadra.
- Telegram, per creare il bot e il canale.
- Circa un'ora.

Esiste anche una **pagina di installazione** con gli stessi passi da spuntare, la barra di avanzamento e tre strumenti: l'indirizzo della pagina ferie, la prova del collegamento e la preparazione della firma.
<https://telegram-ferie-mini-app.pages.dev/installa/>

Per chi usa soltanto il bot c'è la **guida per la squadra**: come registrarsi e come compilare le ferie, con le immagini. Mandatela nel canale e fissatela in alto.
<https://telegram-ferie-mini-app.pages.dev/guida/>

Per gli admin c'è la **guida per gli admin**: comandi del bot, invii a mano con `/invia`, avvisi, orari automatici, gestione della squadra.
<https://telegram-ferie-mini-app.pages.dev/admin/>

## 4. Installazione, passo per passo

```mermaid
flowchart TD
    A["4.1 Copia il modello vuoto<br/>e compila Impostazioni e Personale"] --> B["4.2 Crea bot e canale Telegram<br/>copia token e ID canale"]
    B --> C["4.3 Incolla lo script, Proprietà script,<br/>deployment App web"]
    C --> D["Scrivi URL app web e URL Mini App<br/>in Impostazioni"]
    D --> E["Esegui aggiornaTurnoD"]
    E --> F{"Log, Tipo = Controllo:<br/>tutto OK?"}
    F -- "no" --> G["Correggi quello che dice la riga<br/>(capitolo 10)"] --> E
    F -- "sì" --> H["4.4 /start al bot, Admin,<br/>pubblicaRegistrazione"]
    H --> I(["La squadra si collega"])
```

### 4.1 Il file Google

1. Con l'account della squadra apri il **modello vuoto** e scegli **Crea una copia**:
   <https://docs.google.com/spreadsheets/d/184lPT8yjT1X5_q_ABm0ImwqwEip1VfQvi3HfDSB5rio/copy>
   Dai un nome chiaro, es. *Turno B - Distaccamento di X*.
2. Foglio **Impostazioni**, celle blu in alto:

   | Cella | Cosa scrivere |
   |---|---|
   | Turno | La lettera, dal menu: A, B, C o D. Decide da sola i giorni di lavoro e i gruppi di salto (es. B1-B8), e compare in menu, listone, PDF, email e bot. Poi controlla nel foglio Servizio del mese corrente che D e N cadano nei vostri giorni |
   | Valore buono pasto | In euro |
   | Responsabile sede | Stampato in testa al Listone |
   | Email CT, Email Capo distaccamento | Dove arrivano i PDF delle ferie e dei buoni pasto. Più indirizzi separati da virgola |

   Più in basso, nella tabella **FERIE SU TELEGRAM**:

   | Riga | Cosa scrivere |
   |---|---|
   | Mesi avanti, Apertura dal giorno, Chiusura al giorno | Quale mese si compila e in quali giorni. Di solito 2, 1, 5: dal 1 al 5 di ogni mese si compila il mese di due mesi dopo |
   | Codice ferie | Di solito L |
   | URL app web, URL Mini App | Si riempiono al punto 4.3 |
   | Nome sede | Es. *Distaccamento di X*. Compare in fondo alle email e in cima alla pagina ferie |
3. Foglio **Personale**: grado, cognome e nome, ruolo, gruppo salto, date di inizio e fine servizio, specializzazioni. I fogli Servizio, Listone, Buoni Pasto e Ferie per CT si riempiono da soli.
4. Fogli **Codici** e **Lavori programmati**: sono esempi, adattateli. In Lavori programmati la colonna "Solo nei mesi" (es. "Gen, Mag, Set") serve per i lavori a rotazione tra i turni, come la pulizia docce.
5. Nel Listone e in Ferie per CT, sostituisci "NOME SEDE" e "(provincia)" con i vostri.

### 4.2 Bot e canale Telegram

1. Su Telegram scrivi a **@BotFather** → `/newbot` → scegli nome e username → copia il **token**.
2. Crea il **canale** della squadra e aggiungi il bot come **amministratore** con il permesso di pubblicare.
3. Trova l'**ID del canale**:
   - se il canale è pubblico, basta `@nomecanale`;
   - se è privato, inoltra un suo messaggio a @userinfobot e copia il numero che inizia con `-100`.

### 4.3 Lo script

1. Nel file: **Estensioni → Apps Script**. Sostituisci il contenuto di `Codice`, `Anni` e `Ferie` con i file della cartella [`apps-script/`](apps-script). Cancella ogni altro file del progetto.
2. **Impostazioni progetto** (ingranaggio): fuso orario `Europe/Rome`. Poi **Proprietà script → Aggiungi**:

   | Proprietà | Valore |
   |---|---|
   | `TELEGRAM_TOKEN` | Il token di BotFather |
   | `TELEGRAM_CHAT` | L'ID del canale |
   | `FIRMA_PNG` | Facoltativa: la firma da mettere nel PDF dei buoni pasto. Si prepara nella [pagina di installazione](https://telegram-ferie-mini-app.pages.dev/installa/) |

   Le altre proprietà (segreti e stato) le crea lo script da solo.
3. **Esegui il deployment → Nuovo deployment → tipo App web**:
   - Esegui come: **Me**;
   - Chi ha accesso: **Chiunque**.

   Copia l'URL che finisce con `/exec`.
4. In **Impostazioni** scrivi:
   - **URL app web** = l'URL `/exec`;
   - **URL Mini App** = l'indirizzo della pagina ferie, vedi il [capitolo 5](#5-la-pagina-ferie-mini-app).
5. Esegui **`aggiornaTurnoD`** (scegli la funzione in alto nell'editor, poi ▶ Esegui) e concedi i permessi. Fa queste cose:
   - crea i mesi giusti (quelli del modello si tolgono da soli);
   - crea i trigger;
   - collega il bot;
   - fa il controllo completo.
6. Apri il foglio **Log** e filtra la colonna Tipo su **Controllo**: tutte le righe devono essere OK.

### 4.4 Collegare la squadra

1. Scrivi `/start` al bot e tocca il tuo nome.
2. In **Impostazioni**, tabella Telegram, spunta **Admin** accanto al tuo nome e riesegui `aggiornaTurnoD`. Da qui ricevi in privato gli avvisi e hai i comandi admin (vedi capitolo 6).
3. In Apps Script esegui **`pubblicaRegistrazione`**: nel canale compare il bottone per collegarsi al bot. Ognuno lo tocca una volta e sceglie il proprio nome.
4. Manda nel canale il link della [guida per la squadra](https://telegram-ferie-mini-app.pages.dev/guida/) e fissalo in alto.

## 5. La pagina ferie (Mini App)

La pagina è unica e non contiene dati: ogni bot la apre con l'indirizzo del proprio foglio dentro il link. Per questo tanti turni e sedi possono usare **lo stesso sito**. Ognuno ha il suo percorso, che serve solo a riconoscerlo a colpo d'occhio:

```
https://telegram-ferie-mini-app.pages.dev/turno-b-distaccamento-x/
https://telegram-ferie-mini-app.pages.dev/turno-a-sede-centrale/
```

Il percorso è libero: minuscole, numeri e trattini. La pagina di installazione lo prepara da lettera del turno e sede. Scrivilo in **Impostazioni → URL Mini App**, poi riesegui `aggiornaTurnoD`: il bot rifà il bottone "Ferie" di tutti con l'indirizzo nuovo.

**Quale mese si compila.** Con le impostazioni di solito (Mesi avanti 2, dal giorno 1 al 5):

```mermaid
flowchart LR
    G1["1-5 gennaio"] -- "si compila" --> M3["marzo"]
    F1["1-5 febbraio"] -- "si compila" --> M4["aprile"]
    X["dal 6 del mese"] -- "compilazione chiusa,<br/>il bot ricorda la prossima apertura" --> Y["chiusa"]
```

Prova: nella [pagina di installazione](https://telegram-ferie-mini-app.pages.dev/installa/) premi **Prova il collegamento**. Poi scrivi `/ferie` al bot e apri il calendario.

**Come si usa:**
- Si tocca un turno e compare subito `L`. Un altro tocco la toglie. Le modifiche si salvano da sole.
- Sotto il titolo una riga dice sempre cosa succede: "Salvo…", "Salvato · lo scrivo nel foglio…", "Tutto salvato nel foglio". Mentre la pagina lavora c'è una barra sottile in alto.
- I turni non ancora salvati hanno il bordo tratteggiato. Se la rete o Google non rispondono, le modifiche **restano sul telefono** e la pagina riprova da sola (anche dopo averla chiusa e riaperta). "Riprova ora" la fa ripartire subito.
- I turni con altri codici (salto, rinforzi…) sono grigi con il lucchetto: si cambiano solo nel foglio.
- In fondo c'è **Salva e chiudi**: aspetta che le modifiche siano salvate e chiude il calendario. Se è tutto salvato dice **Fatto, chiudi**.
- Le modifiche fatte a mano nel foglio arrivano da sole: la pagina rilegge il foglio ogni volta che si apre o si torna su Telegram.

### 5.1 Strato veloce (facoltativo)

Ogni chiamata a Google Apps Script impiega da 1,5 a 5 secondi, e non si può accorciare. Con lo strato veloce la pagina parla con Cloudflare, che risponde in circa 0,1 secondi. Il foglio viene aggiornato subito dopo, in sottofondo.

```mermaid
sequenceDiagram
    autonumber
    actor P as Persona
    participant PAG as Pagina ferie
    participant API as Cloudflare /api + D1
    participant AS as Apps Script
    participant F as Foglio
    P->>PAG: tocca un turno
    PAG-->>P: L subito sullo schermo, "Salvo…"
    PAG->>API: imposta (tocchi raggruppati)
    API-->>PAG: ok in ~0,1 s, "Salvato · lo scrivo nel foglio…"
    API->>AS: stessi tocchi, in sottofondo
    AS->>F: scrive solo le celle che cambiano
    AS-->>API: stato vero del mese
    PAG->>API: dopo qualche secondo: com'è adesso?
    API-->>PAG: "Tutto salvato nel foglio"
    Note over AS,P: se il foglio rifiuta un turno, la pagina si corregge<br/>e il bot scrive alla persona in chat
```

- **Il foglio resta l'unica verità.** Se rifiuta un turno (per esempio qualcuno ci ha appena scritto un salto), la pagina si corregge e il bot avvisa la persona in chat.
- **Cosa tiene Cloudflare.** Una copia del mese di ogni persona: nome, turni, codici. Le copie si cancellano da sole dopo 7 giorni, e subito se il foglio non riconosce più la persona. Le leggi solo con il link personale firmato dal bot, e senza rileggere il foglio solo per 12 ore.
- **Quando si accende.** Solo sul sito di chi lo attiva e solo per i fogli che quella persona elenca. Su un sito di altri, la pagina chiama direttamente il proprio foglio: funziona uguale, solo più lenta. Per averlo, fate la vostra copia del sito (sezione 9).

Per attivarlo sul **proprio** progetto Cloudflare Pages (5 minuti, gratis):

1. Cloudflare → **Storage & databases → D1 → Create database**. Nome a scelta, per esempio `gtvf-ferie`. Le tabelle le crea la pagina da sola.
2. **Workers & Pages →** il progetto della pagina **→ Settings → Bindings → Add → D1 database**:
   - Variable name `DB`;
   - database quello appena creato.
3. Sempre in **Settings → Variables and Secrets → Add**:
   - tipo **Secret**;
   - nome `API_VELOCI`;
   - valore: l'**URL app web** (`…/exec`) del vostro foglio. Per più turni sullo stesso sito, mettete più indirizzi separati da uno spazio.
4. **Deployments → … → Retry deployment** (o un push qualsiasi su GitHub), perché le impostazioni valgano.
5. Nel foglio: **Turno D → Controllo completo**. La riga "Mini App (pagina ferie)" deve dire **strato veloce attivo**.

Per spegnerlo basta togliere l'indirizzo da `API_VELOCI`: la pagina torna a chiamare direttamente il foglio.

## 6. Uso di tutti i giorni

- **Menu del file** (in alto, con il nome del turno):
  - vai alla Home, al mese corrente, al Listone;
  - invia il listone su Telegram;
  - aggiorna Google Calendar;
  - controllo completo, che scrive nel foglio Log.
- **Home**: la casella "Invia listone su Telegram" manda il listone del prossimo turno (o della data scelta in "Data listone").
- **Comandi del bot**:
  - `/ferie`, in chat privata: riepilogo e bottone del calendario;
  - `/nota testo`, nel canale o nel gruppo: aggiunge una nota al prossimo turno, nella riga "Lavori / note del turno" del foglio Servizio. `/nota` da sola mostra le note del prossimo turno.
  - `/avviso 25/12 testo`, nel canale o nel gruppo: un avviso per quel giorno (es. visita delle scuole). Va nella riga "Avvisi" (43) del foglio Servizio ed esce nel listone del turno **prima**, nel riquadro "Turno dopo". `/avviso` da solo mostra gli avvisi dei prossimi 30 giorni.
- **Comandi admin** (chat privata):
  - `/invia`: menu con i tasti per inviare a mano, con conferma prima e resoconto dopo (Rinvia / Chiudi):
    listone del prossimo turno nel canale, ferie al CT per email, buoni pasto al CD per email, quota mensa nel canale;
  - `/listone`: invia ora il listone;
  - `/controllo`: controllo completo;
  - `/prova`: apre la propria pagina ferie in prova, anche a compilazione chiusa. I tocchi restano sul telefono: non vanno nel foglio né al CT.
  Per provare il calendario fuori dai giorni di compilazione (solo prima di andare in produzione): esegui `apriFeriePerProva` dall'editor di Apps Script (2 ore, le L messe sono vere).
- **Registrazione con conferma**: chi scrive al bot la prima volta scrive il proprio cognome e tocca il suo nome; gli admin ricevono in privato **Approva / Rifiuta**. Solo dopo l'ID Telegram viene scritto nella tabella. Il canale può essere pubblico: l'elenco dei nomi non si mostra a nessuno. Senza admin nella tabella (prima installazione) il collegamento è diretto.
- **Avvisi e permessi brevi** (righe 43-45 del foglio Servizio, sotto "Lavori / note del turno", nella colonna del giorno): riga 43 "Avvisi", testo libero, esce nel listone del turno prima. Righe 44 "Entra dopo" e 45 "Esce prima": menu dei nomi di Personale, anche più persone nella stessa cella; l'orario va nella nota della cella. Escono nel listone di quel turno, nel canale, e restano per persona per il riepilogo dell'anno. Il codice della persona nella sua riga non cambia. Non sono cambi di ferie: non vanno mai al CT.
- **Foglio Log**: una riga per ogni ferie messa o tolta, listone, invio dal bot, controllo, avviso o errore del bot. Si filtra per Tipo. Tiene le ultime 5000 righe.
- **Ogni mattina** lo script fa il controllo completo e, se qualcosa non va, scrive in privato agli admin. Sotto ogni avviso ci sono due tasti:
  - **Fatto**: un avviso ⚠️ non torna più finché il problema resta lo stesso. Un errore ❌ non si spegne per sempre: se c'è ancora, torna la mattina dopo;
  - **Rimanda 3 giorni**: l'avviso tace per 3 giorni.

  Basta che risponda un admin: i tasti cambiano per tutti. **Riattiva** annulla. `/controllo` mostra sempre tutto, anche gli avvisi già segnati.
- **Buoni pasto**: l'avviso "non risulta inviato" si spegne da solo quando email al CD e quota mensa del mese scorso sono partite, in automatico o da `/invia`.

## 7. Aggiornare il codice

```mermaid
flowchart LR
    A["Nuovo codice su GitHub"] --> B["Pagina ferie e /api:<br/>Cloudflare le pubblica da solo"]
    A --> C["Apps Script: incolla i file cambiati"]
    C --> D["Nuova versione del deployment"]
    D --> E["aggiornaTurnoD, poi guarda il Log"]
```

1. File Google → **Estensioni → Apps Script**. Per ogni file cambiato: seleziona tutto, cancella, incolla il nuovo (da GitHub: apri il file → **Copy raw file**).
2. **Esegui il deployment → Gestisci deployment → Modifica → Versione: Nuova versione → Esegui il deployment**. L'URL resta lo stesso.
3. Esegui `aggiornaTurnoD` e guarda il Log.

Il bot e la pagina ferie usano **solo la versione pubblicata**: senza il passo 2 le modifiche non valgono.

## 8. Sicurezza e dati

- **Niente dati nel codice.** In questo repository non ci sono nomi, ID, token, email o firme:
  - i dati stanno nel foglio;
  - le chiavi stanno nelle Proprietà script di ogni installazione.
- **Il bot** accetta solo le chiamate di Telegram che portano il codice segreto del webhook. Ogni messaggio si gestisce una volta sola.
- **La pagina ferie** non sa niente da sola. Lo script controlla chi sei in uno di due modi:
  - il link personale firmato dal bot, con una chiave che conosce solo lo script;
  - i dati firmati che Telegram passa alla pagina.

  Poi verifica il resto, nell'ordine dello schema sotto. Ognuno tocca solo i propri turni, e solo celle vuote o con il codice ferie.
- **Un link falso** che punta la pagina verso un altro script non serve a niente: le firme valgono solo per lo script e il bot giusti.
- **Il modello vuoto** si condivide solo in lettura ("Visualizzatore"): così nessuno vede la cronologia delle versioni.

**Cosa controlla lo script a ogni richiesta della pagina ferie:**

```mermaid
flowchart TD
    A["Richiesta dalla pagina"] --> B{"Firma del link<br/>o dati Telegram validi?"}
    B -- "no" --> X1["Apri il calendario dal bot"]
    B -- "sì" --> C{"Iscritto al canale?"}
    C -- "no" --> X2["Iscriviti al canale"]
    C -- "sì" --> D{"Telegram collegato<br/>a un nome?"}
    D -- "no" --> X3["Scrivi /start al bot"]
    D -- "sì" --> E{"Mese aperto?"}
    E -- "no" --> X4["Compilazione chiusa"]
    E -- "sì" --> F{"Cella vuota o<br/>con il codice ferie?"}
    F -- "no" --> X5["Si cambia solo nel foglio"]
    F -- "sì" --> OK(["Scritto nel foglio, riga del proprio nome"])
```

## 9. Avere una propria copia del sito (facoltativo)

Non serve: il sito pubblico va bene per tutti. Se volete comunque il vostro:

1. Account GitHub della squadra → **Fork** di questo repository (o **Code → Download ZIP** e carica i file in un repository vostro).
2. Account Cloudflare gratuito → **Workers & Pages → Create → Pages → Connect to Git** → il vostro repository.
3. Impostazioni:
   - branch `main`;
   - framework `None`;
   - build command **vuoto**;
   - output directory `telegram-ferie-mini-app`.
4. L'indirizzo `https://<nome-progetto>.pages.dev/<vostro-percorso>/` va in **URL Mini App**.
5. Se volete la pagina veloce, attivate lo strato veloce (sezione 5.1). La cartella `functions/` deve restare nella cartella principale del repository: Cloudflare la trova da solo.

Da lì ogni modifica su GitHub si pubblica da sola in un minuto.

## 10. Problemi comuni

| Cosa succede | Cosa fare |
|---|---|
| Il bot non risponde | Hai pubblicato una **Nuova versione** dopo l'ultima modifica? Poi esegui `provaBot` in Apps Script e guarda il Log, Tipo = Bot |
| Il calendario dice "Prima collegati" | La persona deve scrivere `/start` al bot e toccare il suo nome |
| Un nome non compare tra quelli da scegliere | Deve essere in Personale e nella tabella Telegram di Impostazioni, senza un ID già scritto |
| "Indirizzo non valido" nel calendario | Riaprirlo dal bot con `/ferie`: il link è personale |
| I giorni D/N sono sbagliati | Controlla la lettera del turno in Impostazioni, cella Turno |
| Il controllo dice che la pagina ferie non risponde | Controlla URL Mini App e prova il collegamento dalla pagina di installazione |
| La pagina ferie è lenta | Il controllo completo dice se lo strato veloce è attivo e, se no, cosa manca (sezione 5.1) |
| "Non ancora salvato · riprovo" | Rete assente o Google lento: le modifiche restano sul telefono e partono da sole. Non serve ritoccare |
| Il listone non è partito | Lo script riprova da solo dopo 5 e 10 minuti e avvisa gli admin. Con `/listone` (o `/invia`) lo mandi subito |
| Email al CT o al CD da rimandare | `/invia` nel bot, scegli cosa e il mese, poi Rinvia se serve |

## 11. Cosa c'è in questo repository

| Cartella | Cosa c'è | Dove va |
|---|---|---|
| `apps-script/` | `Codice.gs`, `Anni.gs`, `Ferie.gs`, `appsscript.json` | Estensioni → Apps Script del file Google |
| `installatore/` | Il modulo che crea il file di un nuovo turno già compilato ([istruzioni](installatore/LEGGIMI.md)). In prova | Un progetto a parte su script.google.com |
| `functions/` | `api.js`: lo strato veloce (facoltativo, sezione 5.1) | Cloudflare Pages, da solo |
| `telegram-ferie-mini-app/` | Pagina ferie (`index.html`, `app.js`, `stile.css`, `config.js`), pagina di installazione (`installa/`), guida per la squadra (`guida/`), guida per gli admin (`admin/`), stile comune di queste pagine (`sito.css`), intestazioni di sicurezza (`_headers`) | Cloudflare Pages |

Licenza: uso libero per squadre e distaccamenti dei Vigili del Fuoco. Nessuna garanzia: provate sempre su una copia prima di usarlo per davvero.
