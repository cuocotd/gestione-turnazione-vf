# Aggiornare il codice

## Pagina ferie (`telegram-ferie-mini-app/`)

Si pubblica da sola: ogni modifica salvata su GitHub nel ramo `main` arriva su Cloudflare in circa un minuto. Non serve fare altro.

## Codice del foglio e del bot (`apps-script/`)

GitHub tiene la storia di tutte le versioni. Il codice che gira davvero è però quello dentro Apps Script, quindi dopo una modifica:

1. Apri il file "Turno D" → Estensioni → Apps Script.
2. Per ogni file cambiato (`Codice.gs`, `Anni.gs`, `Ferie.gs`, `MiniApp.html`): seleziona tutto il testo, cancellalo e incolla quello nuovo da GitHub (apri il file → pulsante **Copy raw file**).
3. **Salva**, poi **Esegui distribuzione → Gestisci distribuzioni → ✏️ → Versione: Nuova versione → Esegui distribuzione**. L'URL resta lo stesso.
4. Esegui `aggiornaTurnoD` e guarda il foglio Log filtrato per Tipo = Controllo.

Il bot e la pagina ferie usano **la versione pubblicata**, non quella dell'editor: senza il passo 3 le modifiche non valgono.

### Facoltativo: pubblicazione automatica anche di Apps Script

Con [clasp](https://github.com/google/clasp) e una GitHub Action si può fare in modo che anche il codice del foglio si pubblichi da solo a ogni modifica. Richiede:

- il file "Turno D" condiviso come editor con l'account Google del turno;
- un accesso clasp di quell'account salvato come segreto del repository (`CLASPRC_JSON`), più l'ID dello script e l'ID della distribuzione.

È comodo ma mette su GitHub una chiave che può modificare il foglio. Consigliato solo se gli aggiornamenti diventano frequenti.

## Regole per non pubblicare dati

- Mai scrivere nel codice nomi, ID Telegram, token, numeri di telefono, email o firme. Vanno in Impostazioni o nelle Proprietà script.
- `SalvaFirma.gs` è usa e getta e non va mai su GitHub (è già escluso da `.gitignore`).
- Prima di caricare un file, cerca nel testo i cognomi della squadra e numeri lunghi: non devono esserci.
