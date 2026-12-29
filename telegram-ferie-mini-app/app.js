/*
 * Pagina ferie (Telegram Mini App), statica, su Cloudflare Pages. Una sola pagina per tutti i turni e le sedi:
 * ogni bot la apre con l'indirizzo del SUO foglio (?api=...), e il percorso (/turno-b-sede/) e solo un nome.
 * Non contiene dati: chiede tutto al foglio tramite l'app web di Apps Script, il cui indirizzo arriva
 * nel link del bot (?api=...) oppure, in alternativa, da config.js (window.TURNOD_API).
 * Chi sei lo dicono la firma del link personale (?u=ID&k=firma) o i dati firmati di Telegram (initData):
 * il controllo lo fa Apps Script, non questa pagina.
 *
 * Velocita:
 *  - le richieste passano da /api (strato veloce su Cloudflare: se attivo risponde in ~0,1 s);
 *    se /api non c'e, la pagina chiama Apps Script direttamente;
 *  - all'apertura si vede subito l'ultimo stato salvato su questo telefono, poi arriva quello vero;
 *  - un tocco cambia subito il turno sullo schermo; i tocchi si mandano in gruppo, una richiesta alla volta.
 *
 * Attesa (perche non sembri mai bloccata):
 *  - barra in alto mentre c'e una richiesta in corso, e una riga di stato che dice cosa succede;
 *  - prima apertura: scheletro del calendario e messaggi che cambiano se il foglio e lento, poi "Riprova";
 *  - un salvataggio fallito NON si perde: resta in coda su questo telefono e si riprova da solo
 *    (anche dopo aver chiuso e riaperto la pagina, e appena torna la rete).
 */
(function () {
  'use strict';

  var RE_API = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  var TG = window.Telegram && window.Telegram.WebApp;
  var q = new URLSearchParams(location.search);
  var api = q.get('api') || window.TURNOD_API || '';
  if (!RE_API.test(api)) api = '';
  var ACC = {
    u: /^\d{1,15}$/.test(q.get('u') || '') ? q.get('u') : '',
    k: /^[0-9a-f]{40}$/.test(q.get('k') || '') ? q.get('k') : '',
    initData: (TG && TG.initData) || ''
  };
  var PROVA = q.get('prova') === '1';            // /prova degli admin: i tocchi restano qui, niente foglio
  var finto = {};                               // tocchi della prova: g -> true (ferie) / false (libero)
  var CACHE = 'turnod-ferie|' + api.slice(-16) + '|' + (ACC.u || 'tg') + (PROVA ? '|prova' : '');
  var CODA = CACHE + '|coda';
  var VELOCE = /^https?:$/.test(location.protocol);
  try { if (sessionStorage.getItem('gtvf-diretto') === '1') VELOCE = false; } catch (e) {}
  var ATTESA_MAX = 30000;                       // dopo 30 s una richiesta si considera fallita
  var RITENTA = [2, 5, 10, 20, 30];             // secondi tra un tentativo di salvataggio e l'altro

  var S = null;            // ultimo stato confermato
  var voglio = {};         // tocchi non ancora spediti: g -> true (ferie) / false (libero)
  var inViaggio = null;    // tocchi spediti e in attesa di risposta
  var timer = null;
  var seq = 0, ultimoSeq = 0;
  var dallaCache = false;
  var aggiorno = 0;        // letture in corso
  var riprova = { n: 0, quando: 0, timer: null };
  var veloce = false;     // l'ultima risposta e arrivata dallo strato veloce di Cloudflare
  var controlli = 0;
  var chiudendo = false;   // premuto "Salva e chiudi": si chiude appena e tutto salvato       // quante volte si e guardato se il foglio ha gia i tocchi

  function $(tag, cls, testo) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo != null) e.textContent = testo;
    return e;
  }
  function chiavi(o) { return o ? Object.keys(o) : []; }
  function ha(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  function avviso(t, lungo) {
    var a = document.getElementById('avviso');
    a.textContent = t;
    a.classList.add('vis');
    clearTimeout(avviso.timer);
    avviso.timer = setTimeout(function () { a.classList.remove('vis'); }, lungo ? 4500 : 2200);
  }

  function tema() {
    if (!TG) return;
    try {
      TG.ready();
      TG.expand();
      // colori propri (stile neutro), chiaro o scuro come Telegram
      var scuro = TG.colorScheme === 'dark';
      document.documentElement.classList.toggle('scuro', scuro);
      document.documentElement.classList.toggle('chiaro', !scuro);
      var fondo = scuro ? '#09090b' : '#ffffff';
      if (TG.setHeaderColor) TG.setHeaderColor(fondo);
      if (TG.setBackgroundColor) TG.setBackgroundColor(fondo);
    } catch (e) {}
  }

  /* ---------- barra in alto: visibile finche c'e una richiesta in corso ---------- */

  var attive = 0;
  function attivita(piu) {
    attive = Math.max(0, attive + piu);
    var b = document.getElementById('barra');
    if (b) b.classList.toggle('vis', attive > 0);
  }

  /* ---------- richieste ---------- */

  function richiesta(url, corpo) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ATTESA_MAX);
    return fetch(url, { method: 'POST', body: JSON.stringify(corpo), signal: ctl ? ctl.signal : undefined,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404 || r.status === 405) { var e = new Error('nessuno strato veloce'); e.manca = true; throw e; }
        if (!r.ok && r.status !== 502) throw new Error('risposta ' + r.status);
        return r.json();
      })
      .catch(function (e) {
        if (e && e.name === 'AbortError') throw new Error('nessuna risposta in ' + ATTESA_MAX / 1000 + ' s');
        if (e && e.name === 'TypeError') throw new Error(navigator.onLine === false ? 'niente rete' : 'connessione interrotta');
        throw e;
      })
      .then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  /** Chiamata al foglio: prima /api (strato veloce), altrimenti Apps Script direttamente. */
  function chiedi(dati) {
    dati.u = ACC.u; dati.k = ACC.k; dati.initData = ACC.initData;
    if (PROVA) dati.prova = true;
    var mio = ++seq;
    attivita(1);
    var diretto = function () { return richiesta(api + '?api=1', dati); };
    var p = VELOCE
      ? richiesta('/api', Object.assign({ api: api }, dati)).catch(function (e) {
          if (!e.manca) throw e;
          VELOCE = false;
          try { sessionStorage.setItem('gtvf-diretto', '1'); } catch (x) {}
          return diretto();
        })
      : diretto();
    return p.then(function (r) { attivita(-1); r._seq = mio; return r; },
                  function (e) { attivita(-1); throw e; });
  }

  /* ---------- tocchi non ancora salvati: restano su questo telefono ---------- */

  function salvaCoda() {
    var tutto = Object.assign({}, inViaggio || {}, voglio);
    try {
      if (chiavi(tutto).length) localStorage.setItem(CODA, JSON.stringify({ chiave: S && S.chiave, tocchi: tutto }));
      else localStorage.removeItem(CODA);
    } catch (e) {}
  }
  function leggiCoda() {
    try {
      var c = JSON.parse(localStorage.getItem(CODA) || 'null');
      if (c && c.tocchi) return c;
    } catch (e) {}
    return null;
  }

  /* ---------- disegno ---------- */

  /** Pallino giallo: turno chiesto con, contando anche me, almeno "soglia" assenti (ferie e salti). Solo avviso. */
  function pieno(t, stato) {
    return !!(S && S.soglia && stato === 'ferie' && (Number(t.altri) || 0) + 1 >= S.soglia);
  }

  function statoDi(t) {
    if (t.stato === 'occupato') return 'occupato';
    if (PROVA && ha(finto, t.g)) return finto[t.g] ? 'ferie' : 'libero';
    if (ha(voglio, t.g)) return voglio[t.g] ? 'ferie' : 'libero';
    if (ha(inViaggio, t.g)) return inViaggio[t.g] ? 'ferie' : 'libero';
    return t.stato;
  }
  function inAttesa(g) { return ha(voglio, g) || ha(inViaggio, g); }
  function quantiInAttesa() { return chiavi(voglio).length + chiavi(inViaggio).length; }

  /** La riga che dice cosa sta succedendo. Si aggiorna da sola, senza ridisegnare il calendario. */
  function pillola() {
    var p = document.getElementById('pillola');
    if (!p) return;
    var cls = 'ok', testo, bottone = '';
    var n = quantiInAttesa(), mod = n === 1 ? ' modifica' : ' modifiche';
    if (riprova.quando && n) {
      var sec = Math.max(0, Math.ceil((riprova.quando - Date.now()) / 1000));
      cls = 'male';
      testo = navigator.onLine === false
        ? 'Niente rete: ' + n + mod + ' in attesa su questo telefono'
        : 'Non ancora salvato · riprovo tra ' + sec + ' s';
      bottone = 'Riprova ora';
    } else if (PROVA) {
      cls = 'quasi'; testo = 'Prova: niente va nel foglio';
    } else if (n) {
      cls = 'lavoro'; testo = 'Salvo ' + n + mod + '…';
    } else if (aggiorno) {
      cls = 'lavoro'; testo = 'Aggiorno dal foglio…';
    } else if (S && S.inSospeso) {
      cls = 'quasi'; testo = 'Salvato · lo scrivo nel foglio…';
    } else if (dallaCache) {
      cls = 'quasi'; testo = 'Ultimo stato visto su questo telefono';
    } else {
      testo = 'Tutto salvato nel foglio';
    }
    p.className = 'pillola ' + cls;
    p.textContent = '';
    p.appendChild($('span', 'icona'));
    p.appendChild($('span', '', testo));
    if (bottone) { var b = $('button', 'mini', bottone); b.id = 'riprova-ora'; p.appendChild(b); }
    bottoneChiudi();
    if (veloce) { var v = $('span', 'veloce', 'veloce'); v.title = 'Risposte dallo strato veloce di Cloudflare'; p.appendChild(v); }
  }
  setInterval(function () { if (riprova.quando) pillola(); }, 1000);

  /** Il bottone in fondo: "Salva e chiudi". Con modifiche in viaggio aspetta che siano salvate, poi chiude. */
  function bottoneChiudi() {
    var b = document.getElementById('chiudi');
    if (!b) return;
    var n = quantiInAttesa();
    if (chiudendo && n) { b.textContent = 'Salvo, poi chiudo…'; b.disabled = true; }
    else if (riprova.quando && n) { b.textContent = 'Chiudi: salvo alla prossima apertura'; b.disabled = false; }
    else { b.textContent = n ? 'Salva e chiudi' : 'Fatto, chiudi'; b.disabled = false; }
  }
  function chiudi() {
    if (TG && TG.HapticFeedback) try { TG.HapticFeedback.notificationOccurred('success'); } catch (e) {}
    var b = document.getElementById('chiudi');
    if (b) { b.textContent = PROVA ? 'Fine prova' : 'Salvato'; b.disabled = true; }
    setTimeout(function () {
      if (TG && TG.close) try { TG.close(); return; } catch (e) {}
      try { window.close(); } catch (e) {}
      avviso('Tutto salvato: puoi chiudere la pagina.');
    }, 450);
  }
  function salvaEChiudi() {
    var n = quantiInAttesa();
    if (!n) { chiudi(); return; }
    if (riprova.quando) {
      // il foglio non risponde: le modifiche restano su questo telefono e partono alla prossima apertura
      avviso('Le modifiche restano su questo telefono: le salvo appena riapri il calendario.', true);
      setTimeout(function () { if (TG && TG.close) try { TG.close(); } catch (e) {} }, 1800);
      return;
    }
    chiudendo = true;
    clearTimeout(timer);
    if (!inViaggio) spedisci();
    bottoneChiudi();
  }
  /** Chiamata quando un salvataggio finisce: se si aspettava per chiudere, si chiude (o ci si ferma se e fallito). */
  function dopoSalvataggio() {
    if (!chiudendo) return;
    if (!quantiInAttesa()) { chiudendo = false; chiudi(); }
    else if (riprova.quando) { chiudendo = false; bottoneChiudi(); avviso('Non salvato: riprovo da solo. Puoi aspettare o chiudere, le modifiche restano sul telefono.', true); }
  }

  function disegna() {
    var s = S;
    if (!s) return;
    if (s.errore) { errore(s.errore); return; }
    fermaAttesa();
    var app = document.getElementById('app');
    app.textContent = '';
    if (PROVA) app.appendChild($('div', 'prova-banner', 'PROVA · mese senza ferie messe (i salti restano). I tocchi restano su questo telefono: non vanno nel foglio e non arrivano al CT.'));
    app.appendChild($('h1', '', 'Ferie · ' + s.mese + ' ' + s.anno));
    app.appendChild($('div', 'sub', [s.nome, s.turno, s.sede].filter(Boolean).join(' · ')));
    if (s.turno) document.title = 'Ferie · ' + s.turno;

    var inFerie = s.turni.filter(function (t) { return statoDi(t) === 'ferie'; }).length;
    var st = $('div', 'stato' + (s.aperto ? '' : ' chiuso'));
    st.appendChild(document.createTextNode('Turni in ferie: '));
    st.appendChild($('b', '', String(inFerie)));
    st.appendChild($('div', s.prova ? 'prova' : '', (s.aperto || PROVA)
      ? 'Tocca un turno per mettere o togliere ' + s.codice + '. Si può fino al ' + s.fine + '. Tieni premuto per vedere chi è già assente.'
      : 'Compilazione chiusa. ' + s.prossima + ' Tieni premuto un turno per vedere chi è assente.'));
    var p = $('div', 'pillola');
    p.id = 'pillola';
    st.appendChild(p);
    app.appendChild(st);

    var griglia = $('div', 'griglia');
    ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].forEach(function (g) { griglia.appendChild($('div', 'sett', g)); });
    for (var k = 0; k < s.inizioSett; k++) griglia.appendChild($('div', 'g'));
    var perGiorno = {};
    s.turni.forEach(function (t) { perGiorno[t.giorno] = t; });
    for (var d = 1; d <= s.giorni; d++) {
      var t = perGiorno[d];
      if (!t) { griglia.appendChild($('div', 'g', String(d))); continue; }
      var stato = statoDi(t);
      var c = $('div', 'g turno ' + t.tipo + ' ' + stato + (inAttesa(t.g) ? ' attesa' : '') + (pieno(t, stato) ? ' pieno' : ''));
      c.appendChild($('div', '', String(d)));
      var etich = stato === 'ferie' ? s.codice : stato === 'occupato' ? t.info : (t.tipo === 'D' ? 'Diurno' : 'Notte');
      c.appendChild($('div', 't', etich));
      c.setAttribute('data-g', t.g);
      griglia.appendChild(c);
    }
    app.appendChild(griglia);

    var leg = $('div', 'legenda');
    [['Diurno', 'var(--diurno)'], ['Notturno', 'var(--notturno)'], ['In ferie', 'var(--ferie)'], ['Salto o altro codice', 'var(--lock)']]
      .forEach(function (x) { var e = $('span', '', x[0]); e.style.setProperty('--c', x[1]); leg.appendChild(e); });
    if (s.soglia) leg.appendChild($('span', 'leg-pieno', 'Già ' + s.soglia + ' o più assenti (solo avviso)'));
    leg.appendChild($('span', 'leg-attesa', 'Non ancora salvato'));
    app.appendChild(leg);

    var b = $('button', 'aggiorna chiudi');
    b.id = 'chiudi';
    app.appendChild(b);
    pillola();
  }

  /** Errore a tutta pagina, con il bottone Riprova se ha senso riprovare. */
  function errore(t, conRiprova) {
    fermaAttesa();
    var app = document.getElementById('app');
    app.textContent = '';
    var box = $('div', 'errore');
    box.appendChild($('div', '', t));
    if (conRiprova) { var b = $('button', 'aggiorna', 'Riprova'); b.id = 'ricarica'; box.appendChild(b); }
    app.appendChild(box);
  }

  /* ---------- prima apertura: scheletro del calendario e messaggi di attesa ---------- */

  var FASI = [
    [0, 'Apro il calendario…'],
    [2500, 'Il foglio Google sta rispondendo…'],
    [8000, 'Google oggi è lento: ancora qualche secondo…'],
    [18000, 'Ci mette più del solito. Aspetto ancora un po\'…']
  ];
  var fasiTimer = [];
  function attesa() {
    fermaAttesa();
    var app = document.getElementById('app');
    if (!document.getElementById('fase')) { app.textContent = ''; app.appendChild(scheletro()); }
    FASI.forEach(function (f) {
      fasiTimer.push(setTimeout(function () { var e = document.getElementById('fase'); if (e) e.textContent = f[1]; }, f[0]));
    });
  }
  function fermaAttesa() { fasiTimer.forEach(clearTimeout); fasiTimer = []; }
  function scheletro() {
    var f = document.createDocumentFragment();
    f.appendChild($('div', 'sk sk-titolo'));
    f.appendChild($('div', 'sk sk-riga'));
    var fase = $('div', 'fase', FASI[0][1]);
    fase.id = 'fase';
    f.appendChild(fase);
    var g = $('div', 'griglia');
    for (var i = 0; i < 35; i++) g.appendChild($('div', 'g sk'));
    f.appendChild(g);
    return f;
  }

  /* ---------- lettura del mese ---------- */

  /** Prova: il mese come se nessuno avesse ancora messo ferie (L e LP tolte a tutti, i salti restano). */
  function senzaFerie(r) {
    if (!PROVA || !r || !r.turni) return r;
    var via = [r.codice || 'L', 'LP'];
    r.turni = r.turni.map(function (t) {
      var x = Object.assign({}, t);
      if (x.stato === 'ferie' || (x.stato === 'occupato' && x.info === 'LP')) { x.stato = 'libero'; x.info = ''; }
      if (x.chi) x.chi = x.chi.filter(function (c) { return via.indexOf(c.c) < 0; });
      x.altri = x.chi ? x.chi.length : 0;
      return x;
    });
    r.inFerie = 0;
    return r;
  }

  /** Nuovo stato: vale solo se e piu recente dell'ultimo applicato. */
  function applica(r) {
    if (r._seq < ultimoSeq) return false;
    ultimoSeq = r._seq;
    if (r._veloce) veloce = true;
    if (r.avviso) avviso(r.avviso, true);
    if (r.errore && S && !S.errore && !dallaCache) { avviso(r.errore, true); return false; }
    S = senzaFerie(r);
    dallaCache = false;
    if (!r.errore) { try { localStorage.setItem(CACHE, JSON.stringify(r)); } catch (e) {} }
    disegna();
    return true;
  }

  /** Legge il mese. attendi = vuole la risposta del foglio, non quella tenuta da Cloudflare. */
  function carica(opz, fatto) {
    opz = opz || {};
    aggiorno++;
    if (!S) attesa(); else disegna();
    chiedi({ azione: 'stato', fresco: !!opz.fresco, attendi: !!opz.attendi })
      .then(function (r) {
        aggiorno--;
        if (!applica(r)) pillola();
        // risposta di Cloudflare non recente: si chiede anche al foglio, in sottofondo
        if (r._veloce && !r.fresco && !opz.attendi && !r.errore) carica({ attendi: true });
        else if (r.inSospeso && !quantiInAttesa()) controllaFoglio();
        if (chiavi(voglio).length && !inViaggio && !riprova.quando) spedisci();
      })
      .catch(function (e) {
        aggiorno--;
        if (!S || S.errore) errore('Non riesco a leggere il foglio (' + e.message + ').', true);
        else { avviso('Non riesco a leggere il foglio (' + e.message + ').', true); disegna(); }
      })
      .then(function () { if (fatto) fatto(); });
  }

  /** Dopo un salvataggio veloce: guarda ogni 4 s se il foglio ha gia scritto i tocchi (al massimo 6 volte). */
  function controllaFoglio() {
    if (controlli >= 6) return;
    controlli++;
    setTimeout(function () {
      if (quantiInAttesa() || aggiorno) return;
      chiedi({ azione: 'stato' }).then(function (r) {
        if (quantiInAttesa()) return;
        applica(r);
        if (r.inSospeso) controllaFoglio(); else controlli = 0;
      }).catch(function () {});
    }, 4000);
  }

  /* ---------- salvataggio dei tocchi ---------- */

  /** Spedisce i tocchi in attesa: una richiesta alla volta, tutti insieme. */
  function spedisci() {
    timer = null;
    if (PROVA || inViaggio || !chiavi(voglio).length || !S || !S.turni) return;
    clearTimeout(riprova.timer);
    riprova.quando = 0;
    inViaggio = voglio;
    voglio = {};
    var lista = chiavi(inViaggio).map(function (g) { return { g: g, ferie: inViaggio[g] }; });
    if (TG && TG.enableClosingConfirmation) try { TG.enableClosingConfirmation(); } catch (e) {}
    pillola();
    chiedi({ azione: 'imposta', lista: lista })
      .then(function (r) {
        if (r.errore && /occupato|riprova/i.test(r.errore)) throw new Error(r.errore);   // foglio bloccato: si riprova
        inViaggio = null;
        riprova.n = 0;
        salvaCoda();
        applica(r);
        if (r.errore) avviso(r.errore, true);
        else if (r.messaggio && !/^Salvato[^.]*\.$/.test(r.messaggio)) avviso(r.messaggio, true);
        if (r.inSospeso) { controlli = 0; controllaFoglio(); }
      })
      .catch(function (e) {
        // il tocco NON si perde: torna in coda (se nel frattempo non e stato ritoccato) e si riprova da solo
        chiavi(inViaggio).forEach(function (g) { if (!ha(voglio, g)) voglio[g] = inViaggio[g]; });
        inViaggio = null;
        salvaCoda();
        var att = RITENTA[Math.min(riprova.n, RITENTA.length - 1)];
        riprova.n++;
        riprova.quando = Date.now() + att * 1000;
        clearTimeout(riprova.timer);
        riprova.timer = setTimeout(spedisci, att * 1000);
        if (riprova.n === 1) avviso('Non salvato (' + e.message + '). Riprovo da solo: le modifiche restano su questo telefono.', true);
      })
      .then(function () {
        if (chiavi(voglio).length && !riprova.quando) { spedisci(); return; }
        disegna();
        dopoSalvataggio();
        if (!quantiInAttesa() && TG && TG.disableClosingConfirmation) try { TG.disableClosingConfirmation(); } catch (e) {}
      });
  }

  function tocca(g) {
    var t = S && S.turni && S.turni.filter(function (x) { return x.g === g; })[0];
    if (!t) return;
    if (t.stato === 'occupato') { avviso('Qui c\'è ' + t.info + ': si cambia solo nel foglio.'); return; }
    if (PROVA) {
      finto[g] = statoDi(t) !== 'ferie';
      if (finto[g] === (t.stato === 'ferie')) delete finto[g];
      if (statoDi(t) === 'ferie' && pieno(t, 'ferie')) avviso('In questo turno siete ' + ((Number(t.altri) || 0) + 1) + ' assenti: non è negata, ma è a rischio.', true);
      if (TG && TG.HapticFeedback) try { TG.HapticFeedback.selectionChanged(); } catch (e) {}
      disegna();
      return;
    }
    if (!S.aperto) { avviso('Compilazione chiusa per questo mese.'); return; }
    voglio[g] = statoDi(t) !== 'ferie';
    if (voglio[g] && pieno(t, 'ferie')) avviso('In questo turno siete ' + ((Number(t.altri) || 0) + 1) + ' assenti: non è negata, ma è a rischio.', true);
    // tornato com'era e niente in viaggio per quel turno: non serve spedire
    if (voglio[g] === (t.stato === 'ferie') && !ha(inViaggio, g)) delete voglio[g];
    if (TG && TG.HapticFeedback) try { TG.HapticFeedback.selectionChanged(); } catch (e) {}
    salvaCoda();
    disegna();
    if (riprova.quando) return;            // c'e gia un nuovo tentativo in programma: partono insieme
    clearTimeout(timer);
    timer = setTimeout(spedisci, 350);     // i tocchi ravvicinati partono insieme
  }

  /** Tieni premuto su un turno: chi e gia assente (ferie L, LP e salti SP), te compreso. */
  function chiAssente(g) {
    var t = S && S.turni && S.turni.filter(function (x) { return x.g === g; })[0];
    if (!t) return;
    chiudiFoglio();
    if (TG && TG.HapticFeedback) try { TG.HapticFeedback.impactOccurred('medium'); } catch (e) {}
    var fondo = $('div', 'foglio-fondo');
    fondo.id = 'foglio';
    var f = $('div', 'foglio');
    f.setAttribute('role', 'dialog');
    f.appendChild($('h2', '', (t.tipo === 'D' ? 'Diurno' : 'Notte') + ' · ' + t.sett + ' ' + t.giorno + ' ' + S.mese));
    if (!t.chi) {
      f.appendChild($('p', 'vuoto', 'Aggiorna la pagina per vedere chi è assente.'));
    } else {
      var chi = t.chi.slice(), mio = statoDi(t);
      if (mio === 'ferie') chi.unshift({ n: 'Tu', c: S.codice });
      else if (t.stato === 'occupato' && (t.info === 'LP' || t.info === 'SP')) chi.unshift({ n: 'Tu', c: t.info });
      if (!chi.length) f.appendChild($('p', 'vuoto', 'Nessuno in ferie o in salto in questo turno.'));
      else {
        f.appendChild($('p', 'conta' + (S.soglia && chi.length >= S.soglia ? ' pieno' : ''),
          chi.length + (chi.length === 1 ? ' assente' : ' assenti') + (S.soglia && chi.length >= S.soglia ? ': turno a rischio (solo avviso)' : '')));
        var ul = $('ul', 'chi');
        chi.forEach(function (x) { var li = $('li'); li.appendChild($('span', '', x.n)); li.appendChild($('b', '', x.c)); ul.appendChild(li); });
        f.appendChild(ul);
      }
    }
    var b = $('button', 'aggiorna chiudi', 'Chiudi');
    b.id = 'foglio-chiudi';
    f.appendChild(b);
    fondo.appendChild(f);
    document.body.appendChild(fondo);
  }
  function chiudiFoglio() { var f = document.getElementById('foglio'); if (f) f.parentNode.removeChild(f); }

  // pressione lunga: 450 ms fermi sul turno; poi il tocco non mette e non toglie le ferie
  var premuto = { timer: 0, x: 0, y: 0, fatto: false };
  document.addEventListener('pointerdown', function (ev) {
    var c = ev.target.closest && ev.target.closest('.turno');
    premuto.fatto = false;
    clearTimeout(premuto.timer);
    if (!c) return;
    premuto.x = ev.clientX; premuto.y = ev.clientY;
    premuto.timer = setTimeout(function () { premuto.fatto = true; chiAssente(c.getAttribute('data-g')); }, 450);
  });
  document.addEventListener('pointermove', function (ev) {
    if (Math.abs(ev.clientX - premuto.x) > 10 || Math.abs(ev.clientY - premuto.y) > 10) clearTimeout(premuto.timer);
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function () { clearTimeout(premuto.timer); }); });
  document.addEventListener('contextmenu', function (ev) { if (ev.target.closest && ev.target.closest('.turno')) ev.preventDefault(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') chiudiFoglio(); });

  // un solo ascoltatore per tutta la pagina
  document.addEventListener('click', function (ev) {
    var el = ev.target;
    if (!el.closest) return;
    if (premuto.fatto) { premuto.fatto = false; ev.preventDefault(); return; }   // era una pressione lunga
    if (el.id === 'foglio' || el.closest('#foglio-chiudi')) { chiudiFoglio(); return; }
    if (el.closest('#foglio')) return;
    if (el.closest('#chiudi')) { salvaEChiudi(); return; }
    if (el.closest('#riprova-ora')) { riprova.n = 0; spedisci(); return; }
    if (el.closest('#ricarica')) { S = null; carica({ attendi: true }); return; }
    var c = el.closest('.turno');
    if (c) tocca(c.getAttribute('data-g'));
  });
  window.addEventListener('online', function () { if (quantiInAttesa() && !inViaggio) { riprova.n = 0; spedisci(); } });
  window.addEventListener('offline', pillola);
  // tornando sulla pagina (Telegram riaperto, app in primo piano) si rilegge il foglio da solo:
  // cosi le modifiche fatte a mano nel foglio arrivano senza bottoni
  var nascostaDa = 0;
  function ritorno() {
    if (document.hidden) { nascostaDa = Date.now(); return; }
    if (nascostaDa && Date.now() - nascostaDa > 20000 && !quantiInAttesa() && !aggiorno && S && !S.errore) carica({ attendi: true });
    nascostaDa = 0;
  }
  document.addEventListener('visibilitychange', ritorno);
  if (TG && TG.onEvent) try { TG.onEvent('themeChanged', tema); } catch (e) {}
  if (TG && TG.onEvent) try { TG.onEvent('activated', function () { nascostaDa = nascostaDa || 1; ritorno(); }); TG.onEvent('deactivated', function () { nascostaDa = Date.now(); }); } catch (e) {}

  tema();
  var DAL_BOT = 'Apri il calendario dal bot: scrivi /ferie al bot e tocca "Apri il calendario".';
  if (!api || (!(ACC.u && ACC.k) && !ACC.initData)) { errore(DAL_BOT); return; }
  // l'ultimo stato visto si mostra subito (e si puo gia toccare), poi arriva quello vero
  try {
    var vecchio = JSON.parse(localStorage.getItem(CACHE) || 'null');
    if (vecchio && !vecchio.errore && vecchio.turni) { S = senzaFerie(vecchio); S._seq = 0; dallaCache = true; }
  } catch (e) {}
  // tocchi rimasti in sospeso dall'ultima volta (pagina chiusa o rete persa): si rimandano
  var coda = PROVA ? null : leggiCoda();
  if (coda && S && coda.chiave === S.chiave) voglio = coda.tocchi;
  else if (coda) { try { localStorage.removeItem(CODA); } catch (e) {} }
  carica({});
})();
