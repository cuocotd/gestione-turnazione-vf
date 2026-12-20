# GitHub e Cloudflare: la prima volta

Da fare una volta sola, circa 30 minuti. Serve un account Google del turno (es. l'indirizzo Gmail del Turno D), non quello personale.

## 1. Account GitHub del turno

1. Su <https://github.com/signup> crea un account con l'email del turno. Nome utente consigliato: `turno-d-cuoco` (o simile).
2. Attiva la verifica in due passaggi (Settings → Password and authentication): l'account pubblica codice a nome del turno.

## 2. Repository e primo caricamento

1. Con l'account del turno: **New repository** → nome `Gestione-turnazione-vf`, **Public**, senza README.
2. Pubblico va bene: dentro c'è solo codice, nessun dato. È anche la "versione vuota" che chiunque può scaricare.
3. Carica i file, in uno di questi modi:
   - **Dal sito (il più semplice):** scompatta `Gestione-turnazione-vf.zip` sul computer. Nella pagina del repository vuoto
     tocca **uploading an existing file**, trascina **il contenuto** della cartella (non la cartella stessa),
     scrivi un messaggio tipo "Prima versione" e premi **Commit changes**. Controlla che ci siano anche
     `.gitignore` e `.clasp.json.esempio`: i file che iniziano col punto a volte il computer li nasconde.
     Su Mac: nella cartella premi Cmd+Shift+. per vederli.
   - **GitHub Desktop:** File → Clone repository → `Gestione-turnazione-vf`; copia dentro il contenuto dello zip;
     scrivi il messaggio in basso a sinistra → **Commit to main** → **Push origin**.
   - **git da terminale**, dentro la cartella scompattata:
     ```
     git init -b main
     git add -A
     git commit -m "Prima versione"
     git remote add origin https://github.com/<utente-del-turno>/Gestione-turnazione-vf.git
     git push -u origin main
     ```
4. Prima di ogni caricamento: niente file personali (nomi, ID Telegram, `SalvaFirma.gs`). Vedi le regole in [AGGIORNARE.md](AGGIORNARE.md).

Per le modifiche successive si fa lo stesso: dal sito apri il file → ✏️ → incolla → **Commit changes**, oppure GitHub Desktop.

## 3. Cloudflare Pages collegato a GitHub

1. Crea un account gratuito su <https://dash.cloudflare.com/sign-up> con la stessa email del turno.
2. **Workers & Pages → Create → Pages → Connect to Git** → scegli GitHub, autorizza solo il repository `Gestione-turnazione-vf`. Nome del progetto Cloudflare: `telegram-ferie-mini-app`.
3. Impostazioni di build:
   - Production branch: `main`
   - Framework preset: `None`
   - Build command: `sh telegram-ferie-mini-app/crea-config.sh`
   - Build output directory: `telegram-ferie-mini-app`
   - Variabile d'ambiente: `TURNOD_API` = l'URL dell'app web (quello in Impostazioni, riga "URL app web", che finisce con `/exec`)
4. **Save and Deploy**. Alla fine Cloudflare mostra l'indirizzo, per esempio `https://telegram-ferie-mini-app.pages.dev`.

Da qui in poi ogni modifica a `telegram-ferie-mini-app/` su GitHub viene pubblicata da sola in circa un minuto. Se una pubblicazione fallisce resta online quella di prima.

## 4. Provare prima di passare

La pagina nuova si può provare senza cambiare niente per gli altri:

1. In chat col bot scrivi /ferie, apri il calendario, poi dal menu ⋮ in alto scegli **Apri nel browser** (o copia link): l'indirizzo contiene `?u=…&k=…`.
2. Sostituisci la parte prima del `?` con l'indirizzo Cloudflare e aprilo nel browser: deve comparire il tuo calendario.

## 5. Passare alla pagina su Cloudflare

1. Foglio **Impostazioni**, riga **URL Mini App**: incolla l'indirizzo Cloudflare (es. `https://telegram-ferie-mini-app.pages.dev`).
2. Apps Script: esegui `aggiornaTurnoD`. Rifà il bottone "Ferie" di tutti e controlla la pagina (Log, Tipo = Controllo, riga "Mini App su Cloudflare").

**Per tornare indietro**: svuota la cella "URL Mini App" e riesegui `aggiornaTurnoD`. Si torna alla pagina servita da Google.

## 6. Accessi da tenere in ordine

- Account GitHub e Cloudflare del turno: password nel gestore password del turno, verifica in due passaggi attiva.
- Le credenziali degli account del turno (GitHub, Cloudflare) vanno conservate in un posto noto ad almeno un altro admin, così non dipende da una persona sola. Su Cloudflare si può anche aggiungere un membro (Manage account → Members).
- Il file Google "Turno D" resta dove è oggi. Condividerlo con l'account del turno come editor serve solo se in futuro si vuole la pubblicazione automatica anche di Apps Script (vedi [AGGIORNARE.md](AGGIORNARE.md)).
