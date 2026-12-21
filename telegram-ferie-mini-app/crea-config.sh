#!/bin/sh
# Facoltativo. La pagina prende l'indirizzo dell'app web dal link del bot (?api=...), quindi di solito
# non serve nessun comando di build. Se nelle impostazioni di Cloudflare c'e la variabile TURNOD_API,
# questo script la scrive in config.js come indirizzo di riserva.
cd "$(dirname "$0")"
case "$TURNOD_API" in
  https://script.google.com/macros/s/*/exec) printf "window.TURNOD_API = '%s';\n" "$TURNOD_API" > config.js ;;
  *) printf "window.TURNOD_API = '';\n" > config.js ;;
esac
echo "config.js scritto"
