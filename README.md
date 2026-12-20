# Gestione-turnazione-vf (Turno D)

Strumenti per gestire i turni di una squadra dei Vigili del Fuoco con **Google Fogli**, **Telegram** e una piccola pagina web per le ferie.

- I fogli mensili "Servizio" restano come sempre: chi compila i turni non cambia abitudini.
- Un bot Telegram manda nel canale il listone a fine turno, i promemoria, i lavori del giorno e gli avvisi ferie.
- Ognuno compila le proprie ferie da Telegram, con un calendario (Mini App).
- Un solo file "continuo": l'ultimo mese chiuso, il mese corrente e 5 mesi avanti. Il 1° gennaio alle 8:00 l'anno vecchio va in un file di archivio, aggiornato anche mese per mese.

Questo repository contiene **solo il codice**. Nomi, ID Telegram, token, firme e indirizzi stanno nel foglio (Impostazioni) e nelle Proprietà script di Apps Script, mai qui.

## Struttura

| Cartella | Cosa c'è | Dove gira |
|---|---|---|
| `apps-script/` | Tutto il codice del foglio e del bot: `Codice.gs`, `Anni.gs`, `Ferie.gs`, `MiniApp.html`, `appsscript.json` | Apps Script del file Google "Turno D" |
| `telegram-ferie-mini-app/` | La pagina ferie (Mini App) senza dati: `index.html`, `app.js`, `stile.css` | Cloudflare Pages, pubblicata da sola a ogni modifica |
| `docs/` | Guide | — |

## Come si usa

- **Installare una copia nuova da zero** (un'altra squadra o un altro distaccamento): [docs/INSTALLAZIONE.md](docs/INSTALLAZIONE.md).
- **Aggiornare il codice di un'installazione esistente**: [docs/AGGIORNARE.md](docs/AGGIORNARE.md).
- **GitHub e Cloudflare la prima volta**: [docs/GITHUB-E-CLOUDFLARE.md](docs/GITHUB-E-CLOUDFLARE.md).

Per scaricare tutto: pulsante verde **Code → Download ZIP** in alto.

## Sicurezza in breve

- Il bot accetta solo le chiamate di Telegram con il codice segreto del webhook (`WEBHOOK_SEGRETO`, creato da solo).
- La pagina ferie non sa niente da sola: chiede al foglio, che controlla chi sei con la firma di Telegram (`initData`) o con il link personale firmato dal bot. Solo chi è iscritto al canale e collegato al proprio nome può toccare **i propri** turni.
- Token del bot, chat del canale, firma per le email e segreti stanno nelle Proprietà script del progetto Apps Script.

## Licenza

Uso libero per squadre e distaccamenti dei Vigili del Fuoco. Nessuna garanzia: provate sempre su una copia del file prima di usarlo per davvero.
