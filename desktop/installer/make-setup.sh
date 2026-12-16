#!/bin/bash
set -e

# Builds the Windows setup (windows-setup.nsi) around a built Sonare .exe:
#
#   desktop/installer/make-setup.sh <version> <app.exe> <out-setup.exe>
#
# ../../buildFE.sh (package_windows) runs it after `neu build`. The release workflow runs it
# again around the signed .exe when Windows signing is on (.github/workflows/release.yml), so
# the Sonare.exe the setup installs is signed too, not only the setup itself.

[ $# -eq 3 ] || { echo "Usage: $0 <version> <app.exe> <out-setup.exe>"; exit 1; }
version="$1" exe="$2" out="$3"
here="$(cd "$(dirname "$0")" && pwd)"
[ -f "$exe" ] || { echo "Error: $exe not found"; exit 1; }
command -v makensis >/dev/null || { echo "Error: makensis (NSIS) is not installed"; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
node "$here/png-to-ico.mjs" "$here/../public/icons/appIcon.png" "$work/sonare.ico"
makensis -V2 -DVERSION="$version" -DAPP_EXE="$exe" -DICON="$work/sonare.ico" \
    -DOUTFILE="$out" "$here/windows-setup.nsi"
