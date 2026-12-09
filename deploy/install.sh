#!/bin/sh
# run as root on the server: first install and every update (pulls main from GitHub)
set -e
[ -d /opt/briciola/.git ] || git clone -q https://github.com/Quezka/briciola /opt/briciola
git -C /opt/briciola pull -q --ff-only
id briciola >/dev/null 2>&1 || useradd --system --home /var/lib/briciola --shell /usr/sbin/nologin briciola
install -d -o briciola -g briciola -m 700 /var/lib/briciola
cd /opt/briciola
rm -rf /var/www/briciola.new && mkdir /var/www/briciola.new
cp -r index.html style.css sw.js manifest.webmanifest favicon.ico js icons /var/www/briciola.new/
rm -rf /var/www/briciola && mv /var/www/briciola.new /var/www/briciola
if [ ! -f /etc/briciola.env ]; then
  # admin api for dash invites: lan address only (never through the tunnel)
  ip=$(hostname -I | awk '{print $1}')
  umask 077
  printf 'BRICIOLA_ADMIN_TOKEN=%s\nBRICIOLA_ADMIN_ARGS=--admin %s:8092\n' "$(python3 -c 'import secrets;print(secrets.token_urlsafe(32))')" "$ip" > /etc/briciola.env
  echo "admin api: http://$ip:8092 (token in /etc/briciola.env)"
fi
cp deploy/briciola.service /etc/systemd/system/briciola.service
cp deploy/apache-briciola.conf /etc/apache2/sites-available/briciola.conf
a2enmod -q proxy proxy_http headers >/dev/null
a2ensite -q briciola >/dev/null
apache2ctl configtest
systemctl daemon-reload
systemctl enable -q briciola
systemctl restart briciola
systemctl reload apache2
echo installed
