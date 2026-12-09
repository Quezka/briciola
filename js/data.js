// built-in basic foods (approx. per 100 g, raw unless said) + starter recipes (original, home cooking)
// values: rounded typical figures ; a guide, not a lab analysis

const F = (it, en, kcal, protein, carbs, fat) => ({ name: { it, en }, per100: { kcal, protein, carbs, fat } });

export const BASIC = {
  pasta: F("Pasta secca", "Dry pasta", 359, 12.5, 72, 1.5),
  rice: F("Riso", "Rice", 332, 6.7, 80, 0.4),
  bread: F("Pane", "Bread", 265, 9, 49, 3.2),
  oats: F("Fiocchi d'avena", "Rolled oats", 389, 16.9, 66, 6.9),
  flour: F("Farina 00", "Plain flour", 364, 10, 76, 1),
  potato: F("Patate", "Potatoes", 77, 2, 17, 0.1),
  tomato: F("Pomodori", "Tomatoes", 18, 0.9, 3.9, 0.2),
  passata: F("Passata di pomodoro", "Tomato passata", 36, 1.6, 7, 0.2),
  zucchini: F("Zucchine", "Courgettes", 17, 1.2, 3.1, 0.3),
  spinach: F("Spinaci", "Spinach", 23, 2.9, 3.6, 0.4),
  onion: F("Cipolla", "Onion", 40, 1.1, 9.3, 0.1),
  garlic: F("Aglio", "Garlic", 149, 6.4, 33, 0.5),
  basil: F("Basilico", "Basil", 23, 3.2, 2.7, 0.6),
  pepper: F("Peperoni", "Peppers", 26, 1, 6, 0.3),
  aubergine: F("Melanzane", "Aubergine", 25, 1, 6, 0.2),
  mushroom: F("Funghi champignon", "Mushrooms", 22, 3.1, 3.3, 0.3),
  lemon: F("Limone (succo)", "Lemon juice", 22, 0.4, 6.9, 0.2),
  oil: F("Olio extravergine", "Extra virgin olive oil", 884, 0, 0, 100),
  parmesan: F("Parmigiano", "Parmesan", 392, 33, 0, 28),
  mozzarella: F("Mozzarella", "Mozzarella", 253, 18.7, 0.7, 19.5),
  ricotta: F("Ricotta", "Ricotta", 146, 8.8, 3.5, 10.9),
  egg: F("Uova", "Eggs", 143, 12.6, 0.7, 9.5),
  chicken: F("Petto di pollo", "Chicken breast", 110, 23, 0, 1.2),
  tuna: F("Tonno al naturale", "Tuna in water", 103, 25, 0, 0.3),
  salmon: F("Salmone", "Salmon", 208, 20, 0, 13),
  chickpeas: F("Ceci cotti", "Cooked chickpeas", 164, 8.9, 27, 2.6),
  lentils: F("Lenticchie cotte", "Cooked lentils", 116, 9, 20, 0.4),
  milk: F("Latte parz. scremato", "Semi-skimmed milk", 46, 3.4, 4.9, 1.6),
  yogurt: F("Yogurt greco 0%", "Greek yoghurt 0%", 59, 10, 3.6, 0.4),
  banana: F("Banana", "Banana", 89, 1.1, 23, 0.3),
  apple: F("Mela", "Apple", 52, 0.3, 14, 0.2),
  strawberry: F("Fragole", "Strawberries", 32, 0.7, 7.7, 0.3),
  almonds: F("Mandorle", "Almonds", 579, 21, 22, 50),
  honey: F("Miele", "Honey", 304, 0.3, 82, 0),
  cocoa: F("Cacao amaro", "Cocoa powder", 228, 19.6, 58, 13.7),
};

const I = (key, grams) => ({ key, grams });

// steps in both languages ; ingredients by BASIC key
const R = (id, it, en, servings, minutes, tags, ingredients, stepsIt, stepsEn) =>
  ({ id: "starter-" + id, builtin: true, name: { it, en }, servings, minutes, tags, ingredients, steps: { it: stepsIt, en: stepsEn } });

export const STARTERS = [
  R("pomodoro", "Pasta al pomodoro e basilico", "Pasta with tomato and basil", 2, 20, ["pranzo", "veg"],
    [I("pasta", 160), I("passata", 300), I("oil", 15), I("garlic", 5), I("basil", 5), I("parmesan", 20)],
    ["Scalda l'olio con l'aglio schiacciato, poi aggiungi la passata e un pizzico di sale.", "Cuoci il sugo 10 minuti a fuoco basso.", "Scola la pasta al dente, mescola col sugo e finisci con basilico e parmigiano."],
    ["Warm the oil with the crushed garlic, add the passata and a pinch of salt.", "Simmer the sauce for 10 minutes.", "Drain the pasta al dente, toss with the sauce, finish with basil and parmesan."]),
  R("ceci", "Pasta e ceci", "Pasta with chickpeas", 2, 30, ["pranzo", "veg", "legumi"],
    [I("pasta", 120), I("chickpeas", 240), I("passata", 100), I("onion", 50), I("oil", 15)],
    ["Rosola la cipolla tritata nell'olio.", "Aggiungi ceci e passata, copri con acqua e cuoci 10 minuti.", "Frulla metà dei ceci, butta la pasta corta nel brodo e cuoci finché è cremosa."],
    ["Soften the chopped onion in the oil.", "Add chickpeas and passata, cover with water, cook 10 minutes.", "Blend half the chickpeas, cook short pasta in the pot until creamy."]),
  R("oats", "Avena della notte ai frutti rossi", "Overnight oats with berries", 1, 5, ["colazione", "veg"],
    [I("oats", 50), I("milk", 120), I("yogurt", 100), I("strawberry", 80), I("honey", 10)],
    ["Mescola avena, latte e yogurt in un barattolo.", "Lascia in frigo tutta la notte.", "Al mattino aggiungi fragole e un filo di miele."],
    ["Stir oats, milk and yoghurt in a jar.", "Leave in the fridge overnight.", "In the morning top with strawberries and a little honey."]),
  R("pollo", "Pollo al limone con zucchine", "Lemon chicken with courgettes", 2, 25, ["cena", "proteico"],
    [I("chicken", 300), I("zucchini", 300), I("oil", 15), I("garlic", 5), I("lemon", 20)],
    ["Taglia il pollo a straccetti e le zucchine a rondelle.", "Salta le zucchine con olio e aglio per 8 minuti.", "Aggiungi il pollo, cuoci 6-8 minuti e sfuma col limone."],
    ["Slice the chicken into strips and the courgettes into rounds.", "Fry the courgettes with oil and garlic for 8 minutes.", "Add the chicken, cook 6-8 minutes, finish with lemon juice."]),
  R("insalata-riso", "Insalata di riso con tonno", "Rice salad with tuna", 2, 25, ["pranzo", "freddo"],
    [I("rice", 160), I("tuna", 120), I("tomato", 150), I("mozzarella", 100), I("oil", 15)],
    ["Cuoci il riso, scolalo e raffreddalo sotto l'acqua.", "Taglia pomodori e mozzarella a cubetti.", "Unisci tutto col tonno sgocciolato e l'olio."],
    ["Cook the rice, drain and cool it under the tap.", "Dice the tomatoes and mozzarella.", "Mix everything with the drained tuna and the oil."]),
  R("frittata", "Frittata di spinaci", "Spinach frittata", 2, 20, ["cena", "veg", "proteico"],
    [I("egg", 240), I("spinach", 200), I("parmesan", 20), I("oil", 10)],
    ["Appassisci gli spinaci in padella e strizzali.", "Sbatti le uova col parmigiano e unisci gli spinaci.", "Cuoci a fuoco basso coperto, poi gira la frittata con un piatto."],
    ["Wilt the spinach in a pan and squeeze it dry.", "Beat the eggs with the parmesan, stir in the spinach.", "Cook covered on low heat, then flip it with a plate."]),
  R("salmone", "Salmone e patate al forno", "Baked salmon and potatoes", 2, 40, ["cena", "proteico"],
    [I("salmon", 300), I("potato", 400), I("oil", 15), I("lemon", 10)],
    ["Taglia le patate a spicchi, condiscile con metà olio e inforna a 200 °C per 20 minuti.", "Aggiungi il salmone con l'olio rimasto.", "Cuoci altri 12-15 minuti e servi col limone."],
    ["Cut the potatoes into wedges, toss with half the oil, bake at 200 °C for 20 minutes.", "Add the salmon with the rest of the oil.", "Bake 12-15 minutes more, serve with lemon."]),
  R("lenticchie", "Lenticchie in umido", "Stewed lentils", 3, 30, ["pranzo", "veg", "legumi"],
    [I("lentils", 450), I("passata", 200), I("onion", 60), I("oil", 15)],
    ["Rosola la cipolla nell'olio.", "Aggiungi lenticchie, passata e un bicchiere d'acqua.", "Cuoci 15 minuti finché il sugo si stringe."],
    ["Soften the onion in the oil.", "Add lentils, passata and a glass of water.", "Simmer 15 minutes until the sauce thickens."]),
  R("pancake", "Pancake di banana e avena", "Banana oat pancakes", 1, 15, ["colazione", "veg"],
    [I("banana", 120), I("egg", 120), I("oats", 40)],
    ["Schiaccia la banana con una forchetta.", "Unisci uova e avena e mescola.", "Cuoci piccoli dischi in padella antiaderente, 2 minuti per lato."],
    ["Mash the banana with a fork.", "Mix in the eggs and oats.", "Cook small rounds in a non-stick pan, 2 minutes a side."]),
  R("caprese", "Caprese", "Caprese salad", 1, 5, ["pranzo", "freddo", "veg"],
    [I("tomato", 200), I("mozzarella", 125), I("oil", 10), I("basil", 5)],
    ["Taglia pomodori e mozzarella a fette.", "Alternali nel piatto con il basilico.", "Condisci con olio e un pizzico di sale."],
    ["Slice the tomatoes and mozzarella.", "Lay them out in turns with the basil.", "Dress with oil and a pinch of salt."]),
];

// starter -> stored recipe shape in the chosen language
export function starterRecipe(s, lang) {
  return {
    id: s.id, builtin: true, name: s.name[lang] || s.name.it, servings: s.servings, minutes: s.minutes, tags: s.tags, photo: null,
    ingredients: s.ingredients.map((i) => ({ name: BASIC[i.key].name[lang] || BASIC[i.key].name.it, grams: i.grams, per100: BASIC[i.key].per100 })),
    steps: s.steps[lang] || s.steps.it,
  };
}

export function basicFoods(lang) {
  return Object.entries(BASIC).map(([key, f]) => ({ id: "basic-" + key, basic: true, name: f.name[lang] || f.name.it, brand: "", barcode: "", per100: f.per100, serving: null }));
}
