#!/usr/bin/env bash
# copy the app to the web server: ./deploy/deploy.sh user@host
set -euo pipefail
cd "$(dirname "$0")/.."
host="${1:?usage: deploy.sh user@host}"
files=(index.html style.css sw.js manifest.webmanifest js icons)
rsync -av --delete "${files[@]}" "$host:/var/www/briciola/"
