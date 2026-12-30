#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
{
  printf '%s\n' 'OpenGemStudio includes the following third-party software and fonts.'
  for p in react react-dom scheduler lucide-react gifenc @fontsource-variable/inter @fontsource-variable/jetbrains-mono; do
    printf '\n--- %s ---\n\n' "$p"
    cat "node_modules/$p"/LICENSE*
  done
} | sed 's/[[:blank:]]*$//' > public/THIRD_PARTY_NOTICES.txt
