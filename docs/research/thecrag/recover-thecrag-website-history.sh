#!/usr/bin/env bash
# Ripristino LOCALE e riproducibile di theCrag/website (documentazione storica).
# Non eseguire in CI/Actions né copiare il contenuto in Cima Becco:
# i documenti non hanno una licenza globale verificata, e il file
# MixedCopyright parla di diritti misti e autorizzazione preventiva.
set -euo pipefail

SOURCE="https://github.com/theCrag/website.git"
PRE_CLEANUP="a37acde75626b6c3b51ef537e1543301dc393b44"
CLEANUP="7dd56cd1d3c3200c08d751249e2d841ed50ea73b"
OUT="$PWD/thecrag-website-history-2021"
if [[ $# -ge 1 ]]; then OUT="$1"; fi

if [[ -e "$OUT" ]]; then
  printf 'Percorso gia esistente, non sovrascrivo: %s\n' "$OUT" >&2
  exit 2
fi
mkdir -p "$OUT"
git clone --quiet --no-single-branch "$SOURCE" "$OUT/repository"
git -C "$OUT/repository" cat-file -e "$PRE_CLEANUP^{commit}"
git -C "$OUT/repository" cat-file -e "$CLEANUP^{commit}"
git -C "$OUT/repository" switch --quiet -c recovered-precleanup-2021 "$PRE_CLEANUP"

# Stesso inventario delle cancellazioni di massa verificato nell'API GitHub.
git -C "$OUT/repository" diff --name-only "$PRE_CLEANUP" "$CLEANUP" \
  > "$OUT/deleted-in-cleanup-2021.txt"

# Tutti gli eventi di cancellazione raggiungibili nell'intera storia pubblica
# (inclusi documenti eliminati PRIMA del grande cleanup).
git -C "$OUT/repository" log -m --all --diff-filter=D \
  --format='COMMIT %H %aI %s' --name-status \
  > "$OUT/all-deletion-events.txt"
git -C "$OUT/repository" log -m --all --diff-filter=D --format= --name-only \
  | sed '/^$/d' | LC_ALL=C sort -u \
  > "$OUT/all-ever-deleted-paths.txt"

count="$(wc -l < "$OUT/deleted-in-cleanup-2021.txt" | tr -d ' ')"
if [[ "$count" != "78" ]]; then
  printf 'Anomalia: attesi 78 file eliminati in cleanup, trovati %s\n' "$count" >&2
  exit 3
fi

printf '\nRipristino storico pronto in: %s/repository\n' "$OUT"
printf 'Commit recuperato: %s (branch: recovered-precleanup-2021)\n' "$PRE_CLEANUP"
printf '78 file antecedenti al cleanup, con la loro cronologia Git.\n'
printf 'Inventario completi eventi eliminazione: %s/all-deletion-events.txt\n' "$OUT"
printf 'Percorsi unici eliminati almeno una volta: %s/all-ever-deleted-paths.txt\n' "$OUT"
printf '\nPer consultazione/studio. NON ripubblicare o integrare file in Cima Becco senza verifica permessi/licenze.\n'
