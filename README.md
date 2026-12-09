# Briciola

A food diary and recipe book that lives on your phone. Italian first, English too.

- **Diary**: breakfast, lunch, dinner and snacks, with a calorie ring and protein, carbs and fat against your daily goal.
- **Foods**: search basic foods, your recent ones, or the [Open Food Facts](https://world.openfoodfacts.org) catalogue
  by name or barcode (the camera scans barcodes where the browser supports it). Add your own foods or a quick entry.
- **Recipes**: ten starter recipes, plus your own with photo, servings, ingredients and steps. Calories per serving are
  worked out from the ingredients. Log servings to the diary, add recipes to a shopping list, or find what to cook
  with what you have.
- **Progress**: days in a row, the week's calories, a weight chart.
- **Goal**: typed in, or worked out from weight, height, age and activity (Mifflin-St Jeor). A rough guide, not
  medical advice.
- **Private**: everything stays in the browser on this device (IndexedDB). Export and import a backup file.
  Only food searches go to Open Food Facts; nothing about you is sent.

It's a static web app (no build step, no framework) and installs as an app from the browser menu
("Add to home screen"). It works offline once opened.

## Run it

```sh
python3 -m http.server 8137      # then open http://localhost:8137
npm test                          # the maths (node --test)
```

## Deploy

Any static host with HTTPS. `deploy/Caddyfile` is a site block for Caddy; `deploy/deploy.sh` copies the files to
the server.

## Licence

GPL-3.0-only. Food data from Open Food Facts is under the Open Database Licence.


## Accounts and sync

Briciola keeps each person's data in their own account on a small server (`server/`, Python standard library only, SQLite),
with an offline copy on the phone that syncs when there is a connection. New accounts need an invite code.

On the server (as root):

```
sh /opt/briciola/deploy/install.sh                                   # install or update
cd /opt/briciola/server && sudo -u briciola BRICIOLA_DB=/var/lib/briciola/briciola.db python3 -m briciola_server invite "for Luky"
... python3 -m briciola_server users | reset-password <name>     (invite takes --days N)
```

Invites can also be made, listed and cancelled from dash.quezka.uk: the server offers a small admin API on the
home network only (`/etc/briciola.env`: `BRICIOLA_ADMIN_TOKEN`, `BRICIOLA_ADMIN_ARGS=--admin <lan ip>:8092`).

Passwords are stored with scrypt; sessions are HttpOnly cookies. Tests: `cd server && python3 -m unittest`.
Local try-out: `cd server && python3 -m briciola_server --db /tmp/b.db serve --port 8138 --insecure-cookie --static ..`
