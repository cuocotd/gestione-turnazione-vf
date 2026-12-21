/* Guida per la squadra: barra in alto che segue la lettura della pagina. */
(function () {
  'use strict';
  var barra = document.getElementById('lettura');
  function segui() {
    var h = document.documentElement, max = h.scrollHeight - h.clientHeight;
    barra.style.width = (max > 0 ? Math.min(100, Math.round(h.scrollTop * 100 / max)) : 0) + '%';
  }
  window.addEventListener('scroll', segui, { passive: true });
  segui();
})();
