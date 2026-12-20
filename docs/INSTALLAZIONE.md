# Installare una copia nuova da zero

Per un'altra squadra o un altro distaccamento. Serve:

- un account Google (meglio uno del turno, non personale);
- un bot Telegram e un canale Telegram;
- facoltativo: un account Cloudflare gratuito per la pagina ferie.

## 1. Il file Google

Il codice lavora su un file con una struttura precisa: fogli "Servizio Gen 27", "Servizio Feb 27" e gli altri mesi, più Home, Listone, Buoni Pasto, Ferie per CT, Rinforzi, Impostazioni e Log, con i loro intervalli con nome.

Il file non si può ricostruire dal solo codice. Chiedete agli admin del Turno D una **copia vuota** del file (senza nomi né dati), oppure partite da una copia del vostro file mensile attuale.

## 2. Il codice

1. Nel file: **Estensioni → Apps Script**.
2. Crea i file `Codice`, `Anni`, `Ferie` (Script) e `MiniApp` (HTML) e incolla il contenuto della cartella `apps-script/`.
3. Impostazioni progetto (⚙️):
   - fuso orario `Europe/Rome`;
   - spunta "Mostra il file manifest appsscript.json" e incolla `apps-script/appsscript.json`.

## 3. Bot e canale Telegram

1. Su Telegram scrivi a **@BotFather** → `/newbot` → copia il token.
2. Crea il canale e aggiungi il bot come **amministratore** (può pubblicare messaggi).
3. Apps Script → Impostazioni progetto → **Proprietà script**:

| Proprietà | Valore |
|---|---|
| `TELEGRAM_TOKEN` | token di BotFather |
| `TELEGRAM_CHAT` | ID del canale (es. `-100…`) o `@nomecanale` |
| `FIRMA_PNG` | facoltativa: firma in PNG (testo base64) da mettere nel PDF dei buoni pasto |

Le altre proprietà (`WEBHOOK_SEGRETO`, `WEBAPP_SEGRETO`, `ADMIN_CHAT` e quelle di stato) le crea lo script da solo.

## 4. Prima esecuzione

1. Esegui `preparaFerie` e concedi i permessi.
2. **Esegui distribuzione → Nuova distribuzione → App web**: "Esegui come: Me", "Chi ha accesso: Chiunque". Copia l'URL che finisce con `/exec` in Impostazioni, riga **URL app web**.
3. Esegui `aggiornaTurnoD`: crea i mesi, i trigger e il webhook del bot, poi fa il controllo completo. Guarda il foglio Log filtrato per Tipo = Controllo.
4. Scrivi `/start` al bot e scegli il tuo nome. Poi in Impostazioni, tabella Telegram, spunta la colonna **Admin** accanto al tuo nome e riesegui `aggiornaTurnoD`: riceverai in privato gli avvisi e i comandi `/listone`, `/controllo`, `/prova`.

## 5. Pagina ferie su Cloudflare (facoltativo)

Senza questo passo la pagina ferie la serve Google e funziona lo stesso, solo un po' più lenta. Per spostarla: [GITHUB-E-CLOUDFLARE.md](GITHUB-E-CLOUDFLARE.md), dal punto 3.

## 6. Da cambiare per il vostro distaccamento

- `Codice.gs`, in alto: `FIRMA_EMAIL` (riga finale delle email).
- Impostazioni: regole ferie (mesi avanti, apertura, chiusura, codice), email del CT e degli altri destinatari.
