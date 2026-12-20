/*
 * Pagina ferie del Turno D (Telegram Mini App), servita da Cloudflare Pages.
 * Non contiene dati: chiede tutto al foglio tramite l'app web di Apps Script (window.TURNOD_API, in config.js).
 * Chi sei lo dice Telegram (initData, firmato con il token del bot) oppure l'indirizzo personale
 * mandato dal bot (?u=ID&k=firma). Il controllo lo fa Apps Script, non questa pagina.
 */
(function () {
  'use strict';

  var API = (window.TURNOD_API || '') + '?api=1';
  var TG = window.Telegram && window.Telegram.WebApp;
  var q = new URLSearchParams(location.search);
  var ACC = {
    u: /^\d{1,15}$/.test(q.get('u') || '') ? q.get('u') : '',
    k: /^[0-9a-f]{40}$/.test(q.get('k') || '') ? q.get('k') : '',
    initData: (TG && TG.initData) || ''
  };
  var CACHE = 'turnod-ferie-' + (ACC.u || 'tg');
  var occupato = false;   // un tocco alla volta: aspetta la risposta del foglio

  function $(tag, cls, testo) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo != null) e.textContent = testo;
    return e;
  }

  function avviso(t) {
    var a = document.getElementById('avviso');
    a.textContent = t;
    a.classList.add('vis');
    clearTimeout(avviso.timer);
    avviso.timer = setTimeout(function () { a.classList.remove('vis'); }, 2200);
  }

  function tema() {
    if (!TG) return;
    try {
      TG.ready();
      TG.expand();
      var t = TG.themeParams || {}, r = document.documentElement.style;
      if (t.bg_color) r.setProperty('--bg', t.bg_color);
      if (t.text_color) r.setProperty('--text', t.text_color);
      if (t.hint_color) r.setProperty('--hint', t.hint_color);
      if (t.secondary_bg_color) r.setProperty('--card', t.secondary_bg_color);
      if (t.button_color) r.setProperty('--btn', t.button_color);
      if (t.button_text_color) r.setProperty('--btn-text', t.button_text_color);
    } catch (e) {}
  }

  function errore(t) {
    var app = document.getElementById('app');
    app.textContent = '';
    app.appendChild($('div', 'errore', t));
  }

  /** Chiamata al foglio: POST con testo semplice (niente richiesta preliminare CORS). */
  function chiedi(dati) {
    dati.u = ACC.u; dati.k = ACC.k; dati.initData = ACC.initData;
    return fetch(API, { method: 'POST', body: JSON.stringify(dati), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow' })
      .then(function (r) {
        if (!r.ok) throw new Error('il foglio risponde ' + r.status);
        return r.json();
      });
  }

  function disegna(s, daCache) {
    if (s.errore) { errore(s.errore); return; }
    if (!daCache) { try { localStorage.setItem(CACHE, JSON.stringify(s)); } catch (e) {} }
    var app = document.getElementById('app');
    app.textContent = '';
    app.appendChild($('h1', '', 'Ferie · ' + s.mese + ' ' + s.anno));
    app.appendChild($('div', 'sub', s.nome + (daCache ? ' · aggiorno…' : '')));

    var st = $('div', 'stato' + (s.aperto ? '' : ' chiuso'));
    st.appendChild(document.createTextNode('Turni in ferie: '));
    st.appendChild($('b', '', String(s.inFerie)));
    st.appendChild($('div', s.prova ? 'prova' : '', s.aperto
      ? 'Tocca un turno per mettere o togliere ' + s.codice + '. Si può fino al ' + s.fine + '.'
      : 'Compilazione chiusa. ' + s.prossima));
    app.appendChild(st);

    var griglia = $('div', 'griglia');
    ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].forEach(function (g) { griglia.appendChild($('div', 'sett', g)); });
    for (var k = 0; k < s.inizioSett; k++) griglia.appendChild($('div', 'g'));
    var perGiorno = {};
    s.turni.forEach(function (t) { perGiorno[t.giorno] = t; });
    for (var d = 1; d <= s.giorni; d++) {
      var t = perGiorno[d];
      if (!t) { griglia.appendChild($('div', 'g', String(d))); continue; }
      var c = $('div', 'g turno ' + t.tipo + ' ' + t.stato);
      c.appendChild($('div', '', String(d)));
      var etich = t.stato === 'ferie' ? s.codice : t.stato === 'occupato' ? '🔒 ' + t.info : (t.tipo === 'D' ? 'Diurno' : 'Notte');
      c.appendChild($('div', 't', etich));
      if (!daCache) {
        (function (t, c) { c.addEventListener('click', function () { tocca(t, c, s); }); })(t, c);
      }
      griglia.appendChild(c);
    }
    app.appendChild(griglia);

    var leg = $('div', 'legenda');
    [['Diurno', 'var(--diurno)'], ['Notturno', 'var(--notturno)'], ['In ferie', 'var(--ferie)'], ['Salto o altro codice', 'var(--lock)']]
      .forEach(function (x) { var e = $('span', '', x[0]); e.style.setProperty('--c', x[1]); leg.appendChild(e); });
    app.appendChild(leg);

    if (!daCache) {
      var b = $('button', 'aggiorna', 'Aggiorna');
      b.addEventListener('click', function () {
        b.disabled = true;
        carica(function () { b.disabled = false; });
      });
      app.appendChild(b);
    }
  }

  function carica(fatto) {
    chiedi({ azione: 'stato' })
      .then(function (r) { disegna(r); })
      .catch(function (e) { errore('Non riesco a leggere il foglio (' + e.message + '). Riprova tra poco.'); })
      .then(function () { if (fatto) fatto(); });
  }

  function tocca(t, cella, s) {
    if (t.stato === 'occupato') { avviso('Qui c\'è ' + t.info + ': si cambia solo nel foglio.'); return; }
    if (!s.aperto) { avviso('Compilazione chiusa per questo mese.'); return; }
    if (occupato) return;
    occupato = true;
    cella.classList.add('attesa');
    chiedi({ azione: 'tocca', g: t.g })
      .then(function (r) {
        occupato = false;
        disegna(r);
        if (r.messaggio) avviso(r.messaggio);
        if (TG && TG.HapticFeedback) try { TG.HapticFeedback.selectionChanged(); } catch (e) {}
      })
      .catch(function (e) { occupato = false; cella.classList.remove('attesa'); avviso('Errore: ' + e.message); });
  }

  tema();
  if (!window.TURNOD_API) { errore('Pagina non configurata: manca l\'indirizzo del foglio (config.js).'); return; }
  if (!(ACC.u && ACC.k) && !ACC.initData) { errore('Apri il calendario dal bot del Turno D: scrivi /ferie al bot e tocca "📅 Apri il calendario".'); return; }
  // l'ultimo stato visto si mostra subito (senza tocchi), poi arriva quello vero dal foglio
  try { var vecchio = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (vecchio && !vecchio.errore) disegna(vecchio, true); } catch (e) {}
  carica();
})();
