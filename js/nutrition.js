// pure maths: no dom, no storage => node --test tests/
// values per 100 g in foods ; absolute in diary entries

export const ZERO = Object.freeze({ kcal: 0, protein: 0, carbs: 0, fat: 0 });

export function forGrams(per100, grams) {
  const k = grams / 100;
  return { kcal: per100.kcal * k, protein: per100.protein * k, carbs: per100.carbs * k, fat: per100.fat * k };
}

export function plus(a, b) {
  return { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat };
}

export function times(m, n) {
  return { kcal: m.kcal * n, protein: m.protein * n, carbs: m.carbs * n, fat: m.fat * n };
}

export function sum(list) {
  return list.reduce((acc, m) => plus(acc, m), { ...ZERO });
}

export function round(m) {
  const r = (v) => Math.round(v * 10) / 10;
  return { kcal: Math.round(m.kcal), protein: r(m.protein), carbs: r(m.carbs), fat: r(m.fat) };
}

// mifflin-st jeor ; activity 1.2..1.9 ; aim lose|keep|gain ; never < 1200 kcal
export function dailyKcal({ weight, height, age, sex, activity, aim }) {
  const bmr = 10 * weight + 6.25 * height - 5 * age + (sex === "m" ? 5 : -161);
  const adjust = aim === "lose" ? -400 : aim === "gain" ? 300 : 0;
  return Math.max(1200, Math.round(bmr * activity + adjust));
}

// fat 30 % of kcal, protein given (g), carbs = rest
export function goalFor(kcal, protein) {
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein: Math.round(protein), carbs, fat };
}

export function goalFromBody(body) {
  const kcal = dailyKcal(body);
  return goalFor(kcal, body.weight * (body.aim === "lose" ? 1.6 : 1.2));
}

export function validBody(b) {
  return b.weight >= 25 && b.weight <= 350 && b.height >= 100 && b.height <= 250 && b.age >= 12 && b.age <= 110;
}

// recipe: ingredients [{per100, grams}] -> whole pot + one serving
export function recipeTotals(recipe) {
  const whole = sum(recipe.ingredients.map((i) => forGrams(i.per100, i.grams)));
  const servings = Math.max(1, recipe.servings || 1);
  return { whole, serving: times(whole, 1 / servings), grams: recipe.ingredients.reduce((g, i) => g + i.grams, 0) };
}

// "cook with what I have": share of a recipe's ingredients found in the pantry words
export function pantryMatch(recipe, pantryText) {
  const words = pantryText.toLowerCase().split(/[,\n;]+/).map((w) => w.trim()).filter(Boolean);
  if (!words.length || !recipe.ingredients.length) return 0;
  const have = recipe.ingredients.filter((i) => {
    const name = i.name.toLowerCase();
    return words.some((w) => name.includes(w) || w.includes(name));
  });
  return have.length / recipe.ingredients.length;
}

// every ingredient once, grams added up ; order of first use
export function shoppingList(recipes) {
  const out = new Map();
  for (const { recipe, servings } of recipes) {
    const k = servings / Math.max(1, recipe.servings || 1);
    for (const i of recipe.ingredients) {
      const key = i.name.trim().toLowerCase();
      const row = out.get(key) || { name: i.name.trim(), grams: 0 };
      row.grams += i.grams * k;
      out.set(key, row);
    }
  }
  return [...out.values()].map((r) => ({ ...r, grams: Math.round(r.grams) }));
}

// consecutive days with at least one entry, ending today (or yesterday)
export function streak(daysWithEntries, today) {
  const set = new Set(daysWithEntries);
  let d = new Date(today + "T12:00:00");
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(iso(d))) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function iso(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(day, n) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + n);
  return iso(d);
}

// open food facts product json -> food | null
export function parseProduct(p) {
  if (!p) return null;
  const text = (k) => (typeof p[k] === "string" && p[k].trim()) || "";
  const name = text("product_name_it") || text("product_name") || text("product_name_en");
  const n = p.nutriments || {};
  const num = (k) => {
    const v = n[k];
    if (typeof v === "number") return v;
    if (typeof v === "string") {
      const f = parseFloat(v.replace(",", "."));
      return Number.isFinite(f) ? f : null;
    }
    return null;
  };
  let kcal = num("energy-kcal_100g");
  if (kcal == null && num("energy_100g") != null) kcal = num("energy_100g") / 4.184;
  if (!name || kcal == null) return null;
  const serving = typeof p.serving_quantity === "number" ? p.serving_quantity : parseFloat(p.serving_quantity);
  return {
    name,
    brand: (text("brands").split(",")[0] || "").trim(),
    barcode: text("code"),
    per100: round({ kcal, protein: num("proteins_100g") || 0, carbs: num("carbohydrates_100g") || 0, fat: num("fat_100g") || 0 }),
    serving: serving > 0 && serving < 2000 ? serving : null,
  };
}
