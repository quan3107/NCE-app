#!/bin/bash
# deploy/rollback/verify-build.sh compares a restored, trusted static build to the saved Pages manifest.
set -euo pipefail
umask 077
[[ $# == 2 && -d $1 && ! -L $1 && -s $2 && -f $2 && ! -L $2 ]]
[[ -s "$1/index.html" && ! -e "$1/404.html" ]]
# Compare the complete inventory. Do not let paths in a manifest choose files to read.
(
  cd -- "$1"
  unexpected=$(find . ! -type d ! -type f -print -quit)
  [[ -z $unexpected ]]
  find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum
) | cmp -s -- "$2" -
