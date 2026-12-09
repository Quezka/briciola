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
