import { test } from "node:test";
import assert from "node:assert/strict";
import * as n from "../js/nutrition.js";

test("grams scale per 100 g", () => {
  assert.deepEqual(n.forGrams({ kcal: 120, protein: 10, carbs: 4, fat: 7 }, 150), { kcal: 180, protein: 15, carbs: 6, fat: 10.5 });
});

test("mifflin-st jeor + goal", () => {
  const b = { weight: 60, height: 165, age: 25, sex: "f", activity: 1.375, aim: "keep" };
  assert.equal(n.dailyKcal(b), 1850);
  const g = n.goalFromBody(b);
  assert.equal(g.protein, 72);
  assert.equal(g.fat, 62);
  assert.ok(n.dailyKcal({ ...b, weight: 40, aim: "lose" }) >= 1200);
});

test("recipe per serving", () => {
  const r = { servings: 2, ingredients: [{ name: "pasta", per100: { kcal: 350, protein: 12, carbs: 70, fat: 1.5 }, grams: 200 }] };
  const t = n.recipeTotals(r);
  assert.equal(t.whole.kcal, 700);
  assert.equal(t.serving.kcal, 350);
});

test("pantry match + shopping list", () => {
  const r = { servings: 2, ingredients: [{ name: "Pasta", grams: 200 }, { name: "Pomodori", grams: 300 }] };
  assert.equal(n.pantryMatch(r, "pasta, uova"), 0.5);
  assert.deepEqual(n.shoppingList([{ recipe: r, servings: 4 }, { recipe: r, servings: 2 }]), [{ name: "Pasta", grams: 600 }, { name: "Pomodori", grams: 900 }]);
});

test("streak", () => {
  assert.equal(n.streak(["2026-12-07", "2026-12-08", "2026-12-09"], "2026-12-09"), 3);
  assert.equal(n.streak(["2026-12-07", "2026-12-08"], "2026-12-09"), 2);
  assert.equal(n.streak(["2026-12-06"], "2026-12-09"), 0);
});

test("open food facts product", () => {
  const f = n.parseProduct({ code: "8001", product_name: "Yogurt greco", brands: "Fage, Total",
    nutriments: { energy_100g: 418.4, proteins_100g: "10,3", carbohydrates_100g: 4, fat_100g: 5 }, serving_quantity: 170 });
  assert.equal(f.per100.kcal, 100);
  assert.equal(f.per100.protein, 10.3);
  assert.equal(f.brand, "Fage");
  assert.equal(n.parseProduct({ product_name: "x", nutriments: {} }), null);
});
