#!/bin/bash
# deploy/rollback/verify-build.sh compares a restored, trusted static build to the saved Pages manifest.
set -euo pipefail
umask 077
export LC_ALL=C
[[ $# == 3 && -d $1 && ! -L $1 && -s $2 && -f $2 && ! -L $2 ]]
[[ $3 =~ ^sha256:[a-f0-9]{64}$ ]]
[[ -s "$1/index.html" && ! -e "$1/404.html" ]]
# Pin original bytes first. Older builds sorted filenames in the builder's locale.
work=$(mktemp -d)
trap 'rm -f -- "$work/manifest" "$work/sorted"; rmdir -- "$work"' EXIT
cp -- "$2" "$work/manifest"
actual=$(sha256sum < "$work/manifest")
[[ sha256:${actual%% *} == "$3" ]]
[[ $(tail -c 1 "$work/manifest" | wc -l) == 1 ]]
sort -- "$work/manifest" > "$work/sorted"
# Compare the complete inventory. Do not let paths in a manifest choose files to read.
(
  cd -- "$1"
  unexpected=$(find . ! -type d ! -type f -print -quit)
  [[ -z $unexpected ]]
  find . -type f -print0 | xargs -0 -r sha256sum
) | sort | cmp -s -- "$work/sorted" -
