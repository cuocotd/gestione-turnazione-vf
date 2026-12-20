#!/bin/sh
# Comando di build di Cloudflare Pages: scrive config.js con l'indirizzo dell'app web di Apps Script.
# L'indirizzo sta nella variabile TURNOD_API delle impostazioni del progetto Cloudflare, non nel codice.
set -e
case "$TURNOD_API" in
  https://script.google.com/macros/s/*/exec) ;;
  *) echo "TURNOD_API mancante o sbagliata: deve essere https://script.google.com/macros/s/.../exec" >&2; exit 1 ;;
esac
cd "$(dirname "$0")"
printf "window.TURNOD_API = '%s';\n" "$TURNOD_API" > config.js
echo "config.js scritto"
