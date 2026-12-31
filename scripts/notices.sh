#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
{
  printf '%s\n' 'OpenGemStudio includes the following third-party software and fonts.'
  for p in react react-dom scheduler manifold-3d fflate lucide-react gifenc pdf-lib @pdf-lib/standard-fonts @pdf-lib/upng pako tslib @fontsource-variable/inter @fontsource-variable/jetbrains-mono; do
    printf '\n--- %s ---\n\n' "$p"
    cat "node_modules/$p"/LICENSE*
  done
  cat node_modules/tslib/CopyrightNotice.txt
  printf '\n'
  cat optics/NOTICES.txt
} | tr -d '\r' | sed 's/[[:blank:]]*$//' > public/THIRD_PARTY_NOTICES.txt
