// briciola: ui ; one module, hash pages, event delegation on data-act
import { db, uid, useAccount, whenWritten } from "./db.js?v=5";
import { account, startSync, syncNow, syncSoon, syncEvents } from "./sync.js?v=5";
import { t, setLang, getLang } from "./i18n.js?v=5";
import * as N from "./nutrition.js?v=5";
import { STARTERS, starterRecipe, basicFoods } from "./data.js?v=5";
import { searchOnline, byBarcode } from "./off.js?v=5";

const MEALS = [["colazione", "Colazione"], ["pranzo", "Pranzo"], ["cena", "Cena"], ["spuntini", "Spuntini"]];
const ACTIVITY = [[1.2, "Quasi sempre seduta"], [1.375, "Un po' di sport"], [1.55, "Attiva"], [1.725, "Molto attiva"]];

const S = {
  day: N.iso(new Date()),
  settings: {},
  query: "",
  online: [],
  searching: false,
  searchError: "",
  recipeQuery: "",
  recipeTag: "",
  pantry: "",
  pick: null, // food picker target: {mode: 'diary', meal} | {mode: 'recipe'}
  draft: null, // recipe being edited
  stream: null,
};

const $ = (sel, root = document) => root.querySelector(sel);
const main = () => $("#main");

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function fmt(v, digits = 0) {
  const n = Number(v) || 0;
  const d = Math.abs(n - Math.round(n)) < 0.05 ? 0 : digits;
  return n.toLocaleString(getLang() === "en" ? "en-GB" : "it-IT", { maximumFractionDigits: d, minimumFractionDigits: 0 });
}

function num(v) {
  const f = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(f) ? f : null;
}

function today() {
  return N.iso(new Date());
}

// empty state = icon + one line + main action (suite rule)
const ICON = {
  search: "M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z",
  book: "M6 2h11a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm1 4v2h10V6zm0 4v2h10v-2zm0 4v2h6v-2z",
  basket: "M5.5 9 10 3.2l1.6 1.2L8 9h8l-3.6-4.6L14 3.2 18.5 9H22v2h-1.2l-1.6 9.1A2 2 0 0 1 17.2 22H6.8a2 2 0 0 1-2-1.9L3.2 11H2V9zm3.5 4v6h2v-6zm4 0v6h2v-6z",
  scale: "M12 3a9 9 0 0 0-9 9v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a9 9 0 0 0-9-9zm0 3a6 6 0 0 1 5.9 5h-2.1a4 4 0 0 0-2.8-2.9V10h-2V8.1A4 4 0 0 0 8.2 11H6.1A6 6 0 0 1 12 6z",
};

function empty(icon, line, action = "") {
  return `<div class="empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[icon]}"/></svg>
    <p>${line}</p>${action}</div>`;
}

function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 1800);
}

// ---- settings ----

async function loadSettings() {
  S.settings = {
    lang: await db.kv("lang", (navigator.language || "it").startsWith("it") ? "it" : "it"),
    theme: await db.kv("theme", "auto"),
    contrast: await db.kv("contrast", false),
    big: await db.kv("big", false),
    goal: await db.kv("goal", null),
    body: await db.kv("body", null),
    waterTarget: await db.kv("waterTarget", 8),
  };
  applyLook();
}

function applyLook() {
  const s = S.settings;
  setLang(s.lang);
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.classList.toggle("contrast", !!s.contrast);
  root.classList.toggle("big", !!s.big);
  document.querySelectorAll("[data-nav]").forEach((a) => (a.querySelector("span").textContent = t(a.dataset.label)));
  document.querySelector("#sheet .close")?.setAttribute("aria-label", t("Chiudi"));
}

async function setSetting(key, value) {
  S.settings[key] = value;
  await db.setKv(key, value);
  applyLook();
}

// ---- recipes + foods ----

async function allRecipes() {
  const own = await db.all("recipes");
  const hidden = new Set(await db.kv("hiddenStarters", []));
  const ownIds = new Set(own.map((r) => r.id));
  const starters = STARTERS.filter((s) => !hidden.has(s.id) && !ownIds.has(s.id)).map((s) => starterRecipe(s, getLang()));
  return [...own, ...starters];
}

async function recipe(id) {
  return (await allRecipes()).find((r) => r.id === id);
}

async function recentFoods() {
  return (await db.all("foods")).sort((a, b) => (b.used || "").localeCompare(a.used || "")).slice(0, 30);
}

async function keepFood(food) {
  const foods = await db.all("foods");
  const same = foods.find((f) => (food.barcode && f.barcode === food.barcode) || (!food.barcode && f.name === food.name && f.brand === food.brand));
  const row = { ...food, id: same ? same.id : food.id && !food.basic ? food.id : uid(), basic: false, used: new Date().toISOString() };
  await db.put("foods", row);
  return row;
}

// ---- router ----

function page() {
  const h = location.hash.replace(/^#/, "");
  const [name, arg] = h.split("/");
  return { name: name || "oggi", arg: arg ? decodeURIComponent(arg) : "" };
}

async function render() {
  const { name, arg } = page();
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === (name === "ricetta" || name === "spesa" ? "ricette" : name)));
  const views = { oggi: viewToday, ricette: viewRecipes, ricetta: viewRecipe, spesa: viewShopping, progressi: viewProgress, profilo: viewProfile };
  main().innerHTML = await (views[name] || viewToday)(arg);
  main().focus({ preventScroll: true });
}

// ---- today ----

function ring(eaten, goal) {
  const frac = goal ? Math.min(1, eaten / goal) : 0;
  const r = 52;
  const c = 2 * Math.PI * r;
  const over = goal && eaten > goal;
  return `<svg class="ring" viewBox="0 0 128 128" role="img" aria-label="${fmt(eaten)} / ${fmt(goal)} kcal">
    <circle cx="64" cy="64" r="${r}" class="track"/>
    <circle cx="64" cy="64" r="${r}" class="arc ${over ? "over" : ""}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}" transform="rotate(-90 64 64)"/>
    <text x="64" y="60" class="big">${fmt(Math.abs((goal || 0) - eaten))}</text>
    <text x="64" y="82" class="small">${goal ? t(over ? "kcal in più" : "kcal rimaste") : "kcal"}</text>
  </svg>`;
}

function bar(label, have, want, cls) {
  const pct = want ? Math.min(100, (have / want) * 100) : 0;
  return `<div class="macro"><div class="row"><b>${t(label)}</b><span>${fmt(have)} / ${fmt(want)} g</span></div>
    <div class="bar"><i class="${cls}" style="width:${pct}%"></i></div></div>`;
}

function dayName(day) {
  const now = today();
  if (day === now) return t("Oggi");
  if (day === N.addDays(now, -1)) return t("Ieri");
  if (day === N.addDays(now, 1)) return t("Domani");
  return new Date(day + "T12:00:00").toLocaleDateString(getLang() === "en" ? "en-GB" : "it-IT", { weekday: "long", day: "numeric", month: "long" });
}

async function viewToday() {
  const entries = await db.diaryOn(S.day);
  const eaten = N.sum(entries.map((e) => e.nutr));
  const goal = S.settings.goal;
  const water = (await db.kv("water:" + S.day, 0)) || 0;
  const target = S.settings.waterTarget || 8;
  const meals = MEALS.map(([key, label]) => {
    const list = entries.filter((e) => e.meal === key);
    const kcal = N.sum(list.map((e) => e.nutr)).kcal;
    const rows = list.map((e) => `<li><div><b>${esc(e.name)}</b><small>${esc(e.amount || "")}</small></div>
        <span class="kcal">${fmt(e.nutr.kcal)}</span>
        <button class="icon" data-act="del-entry" data-id="${esc(e.id)}" aria-label="${t("Elimina")}">✕</button></li>`).join("");
    return `<section class="card meal"><header><h3>${t(label)}</h3><span class="kcal">${fmt(kcal)} kcal</span></header>
      <ul class="entries">${rows}</ul>
      <button class="tonal" data-act="add" data-meal="${key}">+ ${t("Aggiungi")}</button></section>`;
  }).join("");
  const glasses = Array.from({ length: Math.max(target, water) }, (_, i) =>
    `<button class="glass ${i < water ? "full" : ""}" data-act="water" data-n="${i < water ? i : i + 1}" aria-label="${i + 1} ${t("bicchieri")}" aria-pressed="${i < water}"></button>`).join("");
  return `<header class="top"><button class="icon" data-act="day" data-d="-1" aria-label="${t("Giorno prima")}">‹</button>
      <h1>${esc(dayName(S.day))}</h1><button class="icon" data-act="day" data-d="1" aria-label="${t("Giorno dopo")}">›</button></header>
    <section class="card summary">
      ${ring(eaten.kcal, goal && goal.kcal)}
      <div class="macros">
        ${goal ? "" : `<p class="hint"><a href="#profilo">${t("Imposta il tuo obiettivo nel Profilo.")}</a></p>`}
        <div class="row"><span>${t("Mangiate")}</span><b>${fmt(eaten.kcal)} kcal</b></div>
        ${goal ? `<div class="row"><span>${t("Obiettivo")}</span><b>${fmt(goal.kcal)} kcal</b></div>` : ""}
        ${bar("Proteine", eaten.protein, goal ? goal.protein : 0, "p")}
        ${bar("Carboidrati", eaten.carbs, goal ? goal.carbs : 0, "c")}
        ${bar("Grassi", eaten.fat, goal ? goal.fat : 0, "f")}
      </div>
    </section>
    ${meals}
    <section class="card"><header><h3>${t("Acqua")}</h3><span>${water} / ${target} ${t("bicchieri")}</span></header>
      <div class="glasses">${glasses}</div></section>`;
}

// ---- food search sheet ----

function sheet(html, onClose) {
  const d = $("#sheet");
  $("#sheet-body").innerHTML = html;
  d.onclose = () => {
    stopCamera();
    if (onClose) onClose();
  };
  if (!d.open) d.showModal();
  const first = d.querySelector("input, select, textarea");
  if (first && !matchMedia("(pointer: coarse)").matches) first.focus();
}

function closeSheet() {
  const d = $("#sheet");
  if (d.open) d.close();
}

function foodRow(f, src) {
  return `<li><button class="food" data-act="pick-food" data-src="${src}" data-id="${esc(f.id || f.barcode || f.name)}">
    <b>${esc(f.name)}</b><small>${esc(f.brand || "")}${f.brand ? " · " : ""}${fmt(f.per100.kcal)} kcal ${t("per 100 g")}</small></button></li>`;
}

async function searchSheetHtml() {
  const q = S.query.trim().toLowerCase();
  const recent = (await recentFoods()).filter((f) => !q || f.name.toLowerCase().includes(q) || (f.brand || "").toLowerCase().includes(q) || f.barcode === q);
  const basics = basicFoods(getLang()).filter((f) => !q || f.name.toLowerCase().includes(q));
  S.lastLists = { recent, basics, online: S.online };
  const diary = S.pick && S.pick.mode === "diary";
  const recipes = diary ? (await allRecipes()).filter((r) => !q || r.name.toLowerCase().includes(q)) : [];
  const section = (title, rows) => (rows ? `<h4>${t(title)}</h4><ul class="list">${rows}</ul>` : "");
  return `<h2>${diary ? t(MEALS.find((m) => m[0] === S.pick.meal)[1]) : t("Aggiungi ingrediente")}</h2>
    <div class="search"><input id="q" type="search" inputmode="search" placeholder="${t("Cerca un alimento")}" value="${esc(S.query)}" autocomplete="off">
      <button class="tonal" data-act="online">${t("Cerca online")}</button>
      <button class="tonal" data-act="scan">${t("Scansiona")}</button></div>
    <div id="camera"></div>
    <div class="chips"><button class="chip" data-act="new-food">+ ${t("Alimento nuovo")}</button>
      ${diary ? `<button class="chip" data-act="quick">${t("Aggiunta veloce")}</button>` : ""}</div>
    ${S.searching ? `<p class="hint">${t("Cerco…")}</p>` : ""}
    ${S.searchError ? `<p class="hint err">${esc(S.searchError)}</p>` : ""}
    ${section("Dal catalogo", S.online.map((f, i) => foodRow({ ...f, id: "online-" + i }, "online")).join(""))}
    ${section("Ricette", recipes.map((r) => `<li><button class="food" data-act="pick-recipe" data-id="${esc(r.id)}"><b>${esc(r.name)}</b>
      <small>${fmt(N.recipeTotals(r).serving.kcal)} kcal ${t("a porzione")}</small></button></li>`).join(""))}
    ${section("Recenti", recent.map((f) => foodRow(f, "recent")).join(""))}
    ${section("Alimenti base", basics.map((f) => foodRow(f, "basic")).join(""))}
    ${!S.online.length && !recent.length && !basics.length && !recipes.length ? empty("search", t("Nessun risultato."),
      `<button class="filled" data-act="new-food">+ ${t("Alimento nuovo")}</button>`) : ""}`;
}

async function openSearch(pick) {
  S.pick = pick;
  S.query = "";
  S.online = [];
  S.searchError = "";
  sheet(await searchSheetHtml());
}

async function refreshSearch(keepFocus) {
  const pos = $("#q") ? $("#q").selectionStart : null;
  $("#sheet-body").innerHTML = await searchSheetHtml();
  if (keepFocus && $("#q")) {
    $("#q").focus();
    if (pos != null) $("#q").setSelectionRange(pos, pos);
  }
}

async function runOnline() {
  const q = S.query.trim();
  if (!q) return;
  S.searching = true;
  S.searchError = "";
  await refreshSearch();
  try {
    S.online = /^\d{6,}$/.test(q) ? [await byBarcode(q)].filter(Boolean) : await searchOnline(q);
    if (!S.online.length) S.searchError = t("Nessun risultato.");
  } catch {
    S.searchError = t("Catalogo non raggiungibile. Sei online?");
  }
  S.searching = false;
  if ($("#sheet").open) await refreshSearch();
}

function findPicked(src, id) {
  const lists = S.lastLists || {};
  if (src === "online") return S.online[Number(id.replace("online-", ""))];
  if (src === "recent") return lists.recent.find((f) => f.id === id);
  return lists.basics.find((f) => f.id === id);
}

function amountHtml(food) {
  const grams = food.serving || 100;
  return `<h2>${esc(food.name)}</h2><p class="hint">${esc(food.brand || "")}</p>
    <label>${t("Grammi")}<input id="grams" type="number" inputmode="decimal" min="1" step="any" value="${grams}"></label>
    <div id="preview" class="preview">${previewHtml(food.per100, grams)}</div>
    <div class="actions"><button class="text" data-act="back-search">${t("Annulla")}</button>
      <button class="filled" data-act="confirm-food">${t("Aggiungi")}</button></div>`;
}

function previewHtml(per100, grams) {
  const m = N.forGrams(per100, grams || 0);
  return `<b>${fmt(m.kcal)} kcal</b><span>P ${fmt(m.protein, 1)} g</span><span>C ${fmt(m.carbs, 1)} g</span><span>G ${fmt(m.fat, 1)} g</span>`;
}

async function addEntry(entry) {
  await db.put("diary", { id: uid(), day: S.day, ...entry, nutr: N.round(entry.nutr) });
}

// ---- camera barcode ----

async function startCamera() {
  const box = $("#camera");
  if (!("BarcodeDetector" in window) || !navigator.mediaDevices) {
    box.innerHTML = `<p class="hint">${t("Fotocamera non disponibile: scrivi il codice.")}</p>`;
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    S.stream = stream;
    box.innerHTML = `<video playsinline muted></video><p class="hint">${t("Inquadra il codice a barre")}</p>`;
    const video = box.querySelector("video");
    video.srcObject = stream;
    await video.play();
    const detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
    const tick = async () => {
      if (!S.stream) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) {
          const code = codes[0].rawValue;
          stopCamera();
          S.query = code;
          if (navigator.vibrate) navigator.vibrate(60);
          await runOnline();
          return;
        }
      } catch { /* frame not ready */ }
      setTimeout(tick, 250);
    };
    tick();
  } catch {
    box.innerHTML = `<p class="hint">${t("Fotocamera non disponibile: scrivi il codice.")}</p>`;
  }
}

function stopCamera() {
  if (S.stream) S.stream.getTracks().forEach((tr) => tr.stop());
  S.stream = null;
  const box = $("#camera");
  if (box) box.innerHTML = "";
}

// ---- custom food + quick add ----

function foodFormHtml() {
  return `<h2>${t("Alimento nuovo")}</h2>
    <label>${t("Nome")}<input id="f-name"></label>
    <label>${t("Marca")}<input id="f-brand"></label>
    <label>${t("Codice a barre")}<input id="f-code" inputmode="numeric" value="${/^\d+$/.test(S.query) ? esc(S.query) : ""}"></label>
    <p class="hint">${t("per 100 g")}</p>
    <div class="grid4">
      <label>kcal<input id="f-kcal" type="number" inputmode="decimal" step="any"></label>
      <label>${t("Proteine")}<input id="f-p" type="number" inputmode="decimal" step="any"></label>
      <label>${t("Carboidrati")}<input id="f-c" type="number" inputmode="decimal" step="any"></label>
      <label>${t("Grassi")}<input id="f-f" type="number" inputmode="decimal" step="any"></label></div>
    <p class="hint err" id="f-err"></p>
    <div class="actions"><button class="text" data-act="back-search">${t("Annulla")}</button><button class="filled" data-act="save-food">${t("Salva")}</button></div>`;
}

function quickHtml() {
  return `<h2>${t("Aggiunta veloce")}</h2>
    <label>${t("Nome")}<input id="k-name" value="${esc(S.query)}"></label>
    <div class="grid4">
      <label>kcal<input id="k-kcal" type="number" inputmode="decimal" step="any"></label>
      <label>${t("Proteine")}<input id="k-p" type="number" inputmode="decimal" step="any"></label>
      <label>${t("Carboidrati")}<input id="k-c" type="number" inputmode="decimal" step="any"></label>
      <label>${t("Grassi")}<input id="k-f" type="number" inputmode="decimal" step="any"></label></div>
    <p class="hint err" id="k-err"></p>
    <div class="actions"><button class="text" data-act="back-search">${t("Annulla")}</button><button class="filled" data-act="save-quick">${t("Aggiungi")}</button></div>`;
}

// ---- recipes ----

async function viewRecipes() {
  const all = await allRecipes();
  const q = S.recipeQuery.trim().toLowerCase();
  const tags = [...new Set(all.flatMap((r) => r.tags || []))].sort();
  let list = all.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.ingredients.some((i) => i.name.toLowerCase().includes(q)))
    && (!S.recipeTag || (S.recipeTag === "__mine" ? !r.builtin : (r.tags || []).includes(S.recipeTag))));
  const pantry = S.pantry.trim();
  if (pantry) list = list.map((r) => ({ r, m: N.pantryMatch(r, pantry) })).filter((x) => x.m > 0).sort((a, b) => b.m - a.m).map((x) => ({ ...x.r, match: x.m }));
  const cards = list.map((r) => {
    const per = N.recipeTotals(r).serving;
    const pic = r.photo ? `<img src="${esc(r.photo)}" alt="">` : `<div class="pic">${esc(r.name.slice(0, 1).toUpperCase())}</div>`;
    return `<li><a class="recipe" href="#ricetta/${encodeURIComponent(r.id)}">${pic}<div><b>${esc(r.name)}</b>
      <small>${r.minutes ? fmt(r.minutes) + " " + t("minuti") + " · " : ""}${fmt(per.kcal)} kcal ${t("a porzione")}</small>
      ${r.match != null ? `<small class="match">${Math.round(r.match * 100)}%</small>` : ""}</div></a></li>`;
  }).join("");
  const chip = (value, label) => `<button class="chip ${S.recipeTag === value ? "on" : ""}" data-act="tag" data-tag="${esc(value)}">${esc(label)}</button>`;
  return `<header class="top"><h1>${t("Ricette")}</h1><a class="tonal" href="#spesa">${t("Lista della spesa")}</a></header>
    <div class="search"><input id="rq" type="search" placeholder="${t("Ricette")}…" value="${esc(S.recipeQuery)}"></div>
    <label class="pantry">${t("Cucina con quello che hai")}<input id="pantry" placeholder="${t("es. pasta, uova, spinaci")}" value="${esc(S.pantry)}"></label>
    <div class="chips">${chip("", t("Tutte"))}${chip("__mine", t("Le mie"))}${tags.map((tg) => chip(tg, tg)).join("")}</div>
    ${cards ? `<ul class="recipes">${cards}</ul>` : empty("book", t("Nessuna ricetta trovata."),
      `<button class="filled" data-act="new-recipe">+ ${t("Ricetta nuova")}</button>`)}
    <button class="fab" data-act="new-recipe" aria-label="${t("Ricetta nuova")}">+</button>`;
}

async function viewRecipe(id) {
  const r = await recipe(id);
  if (!r) return empty("book", t("Ricetta non trovata."), `<a class="filled" href="#ricette">${t("Tutte le ricette")}</a>`);
  const tot = N.recipeTotals(r);
  const per = tot.serving;
  const ing = r.ingredients.map((i) => `<li><span>${esc(i.name)}</span><b>${fmt(i.grams)} g</b></li>`).join("");
  const steps = (r.steps || []).map((s) => `<li>${esc(s)}</li>`).join("");
  return `<header class="top"><a class="icon" href="#ricette" aria-label="${t("Indietro")}">‹</a><h1>${esc(r.name)}</h1></header>
    ${r.photo ? `<img class="hero" src="${esc(r.photo)}" alt="">` : ""}
    <section class="card summary-line"><b>${fmt(per.kcal)} kcal</b><span>${t("a porzione")}</span>
      <span>P ${fmt(per.protein, 1)} g · C ${fmt(per.carbs, 1)} g · G ${fmt(per.fat, 1)} g</span>
      <span>${fmt(r.servings)} ${t("Porzioni").toLowerCase()}${r.minutes ? " · " + fmt(r.minutes) + " " + t("minuti") : ""}</span></section>
    <section class="card"><h3>${t("Ingredienti")}</h3><ul class="ingredients">${ing}</ul></section>
    ${steps ? `<section class="card"><h3>${t("Preparazione")}</h3><ol class="steps">${steps}</ol></section>` : ""}
    <section class="card">
      <div class="grid2"><label>${t("Porzioni")}<input id="r-serv" type="number" inputmode="decimal" min="0.25" step="0.25" value="1"></label>
      <label>${t("Pasto")}<select id="r-meal">${MEALS.map(([k, l]) => `<option value="${k}">${t(l)}</option>`).join("")}</select></label></div>
      <div class="actions wrap"><button class="filled" data-act="log-recipe" data-id="${esc(r.id)}">${t("Registra nel diario")}</button>
      <button class="tonal" data-act="shop-recipe" data-id="${esc(r.id)}">${t("Alla lista della spesa")}</button>
      <button class="text" data-act="edit-recipe" data-id="${esc(r.id)}">${t("Modifica")}</button>
      <button class="text danger" data-act="del-recipe" data-id="${esc(r.id)}">${t("Elimina")}</button></div></section>`;
}

function recipeFormHtml() {
  const r = S.draft;
  const ing = r.ingredients.map((i, n) => `<li><span>${esc(i.name)}</span>
      <input class="g" data-ing="${n}" type="number" inputmode="decimal" step="any" value="${fmt(i.grams)}" aria-label="${t("Grammi")}"> g
      <button class="icon" data-act="del-ing" data-n="${n}" aria-label="${t("Elimina")}">✕</button></li>`).join("");
  const per = N.recipeTotals(r).serving;
  return `<h2>${r.isNew ? t("Ricetta nuova") : t("Modifica")}</h2>
    <label>${t("Nome")}<input id="r-name" value="${esc(r.name)}"></label>
    <div class="grid2"><label>${t("Porzioni")}<input id="r-servings" type="number" inputmode="numeric" min="1" value="${r.servings}"></label>
      <label>${t("minuti")}<input id="r-min" type="number" inputmode="numeric" min="0" value="${r.minutes || ""}"></label></div>
    <label>${t("Etichette")}<input id="r-tags" value="${esc((r.tags || []).join(", "))}" placeholder="pranzo, veg"></label>
    <label>${t("Foto")}<input id="r-photo" type="file" accept="image/*"></label>
    ${r.photo ? `<img class="thumb" src="${esc(r.photo)}" alt="">` : ""}
    <h4>${t("Ingredienti")} · ${fmt(per.kcal)} kcal ${t("a porzione")}</h4>
    <ul class="ingredients edit">${ing}</ul>
    <button class="tonal" data-act="add-ing">+ ${t("Aggiungi ingrediente")}</button>
    <label>${t("Preparazione")}<textarea id="r-steps" rows="6">${esc((r.steps || []).join("\n"))}</textarea></label>
    <p class="hint err" id="r-err"></p>
    <div class="actions"><button class="text" data-act="close">${t("Annulla")}</button><button class="filled" data-act="save-recipe">${t("Salva")}</button></div>`;
}

function readRecipeForm() {
  const r = S.draft;
  if (!$("#r-name")) return;
  r.name = $("#r-name").value;
  r.servings = Math.max(1, Math.round(num($("#r-servings").value) || 1));
  r.minutes = Math.round(num($("#r-min").value) || 0);
  r.tags = $("#r-tags").value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  r.steps = $("#r-steps").value.split("\n").map((s) => s.trim()).filter(Boolean);
  document.querySelectorAll("[data-ing]").forEach((el) => {
    const g = num(el.value);
    if (g != null && g > 0) r.ingredients[Number(el.dataset.ing)].grams = g;
  });
}

function openRecipeForm() {
  sheet(recipeFormHtml());
}

function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 900;
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// ---- shopping ----

async function viewShopping() {
  const items = await db.kv("shopping", []);
  const ticks = new Set(await db.kv("shoppingTicks", []));
  const recipes = await allRecipes();
  const resolved = items.map((it) => ({ recipe: recipes.find((r) => r.id === it.id), servings: it.servings })).filter((x) => x.recipe);
  const list = N.shoppingList(resolved);
  const rows = list.map((i) => `<li><label class="check"><input type="checkbox" data-act="tick" data-name="${esc(i.name)}" ${ticks.has(i.name) ? "checked" : ""}>
    <span>${esc(i.name)}</span><b>${fmt(i.grams)} g</b></label></li>`).join("");
  const from = resolved.map((x) => `<li>${esc(x.recipe.name)} · ${fmt(x.servings)} ${t("Porzioni").toLowerCase()}</li>`).join("");
  return `<header class="top"><a class="icon" href="#ricette" aria-label="${t("Indietro")}">‹</a><h1>${t("Lista della spesa")}</h1></header>
    ${rows ? `<section class="card"><ul class="shopping">${rows}</ul>
      <div class="actions"><button class="text" data-act="shop-clear">${t("Svuota")}</button><button class="tonal" data-act="shop-copy">${t("Copia")}</button></div></section>`
    : `<section class="card">${empty("basket", t("La lista è vuota. Aggiungi gli ingredienti da una ricetta."),
      `<a class="filled" href="#ricette">${t("Scegli una ricetta")}</a>`)}</section>`}
    ${from ? `<section class="card"><h3>${t("Ricette")}</h3><ul class="plain">${from}</ul></section>` : ""}`;
}

// ---- progress ----

async function viewProgress() {
  const weights = (await db.all("weights")).sort((a, b) => a.day.localeCompare(b.day));
  const diary = await db.all("diary");
  const days = [...new Set(diary.map((e) => e.day))];
  const now = today();
  const streak = N.streak(days, now);
  const week = Array.from({ length: 7 }, (_, i) => N.addDays(now, i - 6));
  const perDay = week.map((d) => N.sum(diary.filter((e) => e.day === d).map((e) => e.nutr)).kcal);
  const logged = perDay.filter((k) => k > 0);
  const avg = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : 0;
  const goal = S.settings.goal ? S.settings.goal.kcal : 0;
  const top = Math.max(goal, ...perDay, 1);
  const bars = week.map((d, i) => {
    const h = (perDay[i] / top) * 100;
    const label = new Date(d + "T12:00:00").toLocaleDateString(getLang() === "en" ? "en-GB" : "it-IT", { weekday: "narrow" });
    return `<div class="col"><div class="b ${goal && perDay[i] > goal ? "over" : ""}" style="height:calc((100% - 22px) * ${(h / 100).toFixed(3)})"></div><small>${label}</small></div>`;
  }).join("");
  const goalLine = goal ? `<div class="goal-line" style="bottom:calc(22px + (100% - 30px) * ${(goal / top).toFixed(3)})"></div>` : "";
  const last = weights[weights.length - 1];
  return `<header class="top"><h1>${t("Progressi")}</h1></header>
    <section class="card stats"><div><b>${streak}</b><small>${t("Giorni di fila")}</small></div>
      <div><b>${fmt(avg)}</b><small>${t("Media 7 giorni")} kcal</small></div></section>
    <section class="card"><h3>kcal</h3><div class="week">${goalLine}${bars}</div></section>
    <section class="card"><h3>${t("Peso")}</h3>
      ${weights.length > 1 ? weightChart(weights.slice(-60)) : weights.length ? "" : empty("scale", t("Ancora nessun peso registrato."))}
      <div class="search"><input id="w-kg" type="number" inputmode="decimal" step="0.1" placeholder="${t("Peso kg")}" value="${last && last.day === now ? fmt(last.kg, 1) : ""}">
      <button class="filled" data-act="save-weight">${t("Registra il peso")}</button></div>
      ${last ? `<p class="hint">${fmt(last.kg, 1)} kg · ${esc(dayName(last.day))}</p>` : ""}</section>`;
}

function weightChart(points) {
  const w = 320, h = 140, pad = 24;
  const kgs = points.map((p) => p.kg);
  const lo = Math.min(...kgs) - 0.5, hi = Math.max(...kgs) + 0.5;
  const x = (i) => pad + (i * (w - 2 * pad)) / Math.max(1, points.length - 1);
  const y = (kg) => h - pad - ((kg - lo) / (hi - lo)) * (h - 2 * pad);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(" ");
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="3"/>`).join("");
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${t("Peso")}">
    <text x="4" y="${y(hi - 0.5) + 4}">${fmt(hi - 0.5, 1)}</text><text x="4" y="${y(lo + 0.5) + 4}">${fmt(lo + 0.5, 1)}</text>
    <path d="${path}"/>${dots}</svg>`;
}

// ---- profile ----

async function viewProfile() {
  const s = S.settings;
  const b = s.body || { height: "", weight: "", age: "", sex: "f", activity: 1.375, aim: "keep" };
  const g = s.goal || { kcal: "", protein: "", carbs: "", fat: "" };
  const seg = (name, value, options) => `<div class="seg" role="radiogroup">${options.map(([v, l]) =>
    `<button role="radio" aria-checked="${String(value) === String(v)}" class="${String(value) === String(v) ? "on" : ""}" data-act="set" data-key="${name}" data-value="${v}">${t(l)}</button>`).join("")}</div>`;
  return `<header class="top"><h1>${t("Profilo")}</h1></header>
    <section class="card"><h3>${t("Il tuo corpo")}</h3>
      <div class="grid3"><label>${t("Peso kg")}<input id="b-w" type="number" inputmode="decimal" step="0.1" value="${esc(b.weight)}"></label>
      <label>${t("Altezza cm")}<input id="b-h" type="number" inputmode="numeric" value="${esc(b.height)}"></label>
      <label>${t("Età")}<input id="b-a" type="number" inputmode="numeric" value="${esc(b.age)}"></label></div>
      <div class="seg" id="b-sex">${[["f", "Donna"], ["m", "Uomo"]].map(([v, l]) => `<button class="${b.sex === v ? "on" : ""}" data-act="pick" data-group="b-sex" data-value="${v}">${t(l)}</button>`).join("")}</div>
      <label>${t("Attività")}<select id="b-act">${ACTIVITY.map(([v, l]) => `<option value="${v}" ${Number(b.activity) === v ? "selected" : ""}>${t(l)}</option>`).join("")}</select></label>
      <div class="seg" id="b-aim">${[["lose", "Perdere peso"], ["keep", "Mantenere"], ["gain", "Prendere peso"]].map(([v, l]) => `<button class="${b.aim === v ? "on" : ""}" data-act="pick" data-group="b-aim" data-value="${v}">${t(l)}</button>`).join("")}</div>
      <p class="hint err" id="b-err"></p>
      <button class="tonal" data-act="calc-goal">${t("Calcola obiettivo")}</button></section>
    <section class="card"><h3>${t("Obiettivo giornaliero")}</h3>
      <div class="grid4"><label>kcal<input id="g-k" type="number" inputmode="numeric" value="${esc(g.kcal)}"></label>
      <label>${t("Proteine")}<input id="g-p" type="number" inputmode="numeric" value="${esc(g.protein)}"></label>
      <label>${t("Carboidrati")}<input id="g-c" type="number" inputmode="numeric" value="${esc(g.carbs)}"></label>
      <label>${t("Grassi")}<input id="g-f" type="number" inputmode="numeric" value="${esc(g.fat)}"></label></div>
      <label>${t("Acqua")} (${t("bicchieri")})<input id="g-water" type="number" inputmode="numeric" min="1" max="20" value="${s.waterTarget}"></label>
      <p class="hint">${t("Un'indicazione di massima, non un consiglio medico.")}</p>
      <button class="filled" data-act="save-goal">${t("Salva")}</button></section>
    <section class="card"><h3>${t("Aspetto")}</h3>
      ${seg("theme", s.theme, [["auto", "Automatico"], ["light", "Chiaro"], ["dark", "Scuro"]])}
      <h4>${t("Testo")}</h4>${seg("big", s.big, [[false, "Normale"], [true, "Grande"]])}
      <label class="check"><input type="checkbox" data-act="contrast" ${s.contrast ? "checked" : ""}><span>${t("Contrasto alto")}</span></label>
      <h4>${t("Lingua")}</h4>${seg("lang", s.lang, [["it", "Italiano"], ["en", "English"]])}</section>
    <section class="card"><h3>${t("Account")}</h3>
      <p>${t("Accesso come")} <strong>${esc(account.remembered() || "")}</strong></p>
      <p class="hint">${t("I dati sono salvati nel tuo account e su questo telefono, anche offline.")}</p>
      <details><summary>${t("Cambia password")}</summary>
        <label>${t("Password attuale")}<input id="p-old" type="password" autocomplete="current-password"></label>
        <label>${t("Nuova password")}<input id="p-new" type="password" autocomplete="new-password" minlength="10"></label>
        <p class="hint err" id="p-err"></p>
        <button class="tonal" data-act="password">${t("Cambia password")}</button></details>
      <button class="text danger" data-act="logout">${t("Esci")}</button></section>
    <section class="card"><h3>${t("I tuoi dati")}</h3>
      <div class="actions wrap"><button class="tonal" data-act="export">${t("Esporta backup")}</button>
      <label class="tonal file">${t("Importa backup")}<input id="import" type="file" accept="application/json,.json" hidden></label>
      <button class="text danger" data-act="wipe">${t("Cancella tutto")}</button></div></section>
    <p class="foot">Briciola · <a href="https://world.openfoodfacts.org" rel="noopener" target="_blank">Open Food Facts</a> (ODbL)</p>
    ${signHtml()}`;
}

function readBody() {
  const pick = (id) => ($("#" + id + " .on") || {}).dataset?.value;
  return { weight: num($("#b-w").value), height: num($("#b-h").value), age: num($("#b-a").value), sex: pick("b-sex") || "f",
    activity: Number($("#b-act").value), aim: pick("b-aim") || "keep" };
}

// ---- actions ----

const actions = {
  async day(el) {
    S.day = N.addDays(S.day, Number(el.dataset.d));
    render();
  },
  async water(el) {
    const n = Number(el.dataset.n);
    await db.setKv("water:" + S.day, n);
    render();
  },
  async add(el) {
    await openSearch({ mode: "diary", meal: el.dataset.meal });
  },
  async "del-entry"(el) {
    await db.del("diary", el.dataset.id);
    render();
  },
  async online() {
    S.query = $("#q").value;
    await runOnline();
  },
  async scan() {
    await startCamera();
  },
  async "pick-food"(el) {
    const f = findPicked(el.dataset.src, el.dataset.id);
    if (!f) return;
    S.picked = f;
    $("#sheet-body").innerHTML = amountHtml(f);
    $("#grams").select();
  },
  async "back-search"() {
    stopCamera();
    await refreshSearch(true);
  },
  async "confirm-food"() {
    const grams = num($("#grams").value);
    if (!grams || grams <= 0) return;
    const f = await keepFood(S.picked);
    if (S.pick.mode === "diary") {
      await addEntry({ meal: S.pick.meal, name: f.name, amount: `${fmt(grams)} g`, nutr: N.forGrams(f.per100, grams), food: f.id });
      closeSheet();
      toast(t("Aggiunto!"));
      render();
    } else {
      S.draft.ingredients.push({ name: f.name, grams, per100: f.per100 });
      openRecipeForm();
    }
  },
  async "pick-recipe"(el) {
    const r = await recipe(el.dataset.id);
    S.picked = r;
    const per = N.recipeTotals(r).serving;
    $("#sheet-body").innerHTML = `<h2>${esc(r.name)}</h2>
      <label>${t("Porzioni")}<input id="servings" type="number" inputmode="decimal" min="0.25" step="0.25" value="1"></label>
      <div class="preview"><b>${fmt(per.kcal)} kcal</b><span>${t("a porzione")}</span></div>
      <div class="actions"><button class="text" data-act="back-search">${t("Annulla")}</button><button class="filled" data-act="confirm-recipe">${t("Aggiungi")}</button></div>`;
  },
  async "confirm-recipe"() {
    const n = num($("#servings").value);
    if (!n || n <= 0) return;
    const per = N.recipeTotals(S.picked).serving;
    await addEntry({ meal: S.pick.meal, name: S.picked.name, amount: `${fmt(n, 2)} ${t("porzione")}`, nutr: N.times(per, n), recipe: S.picked.id });
    closeSheet();
    toast(t("Aggiunto!"));
    render();
  },
  async "new-food"() {
    $("#sheet-body").innerHTML = foodFormHtml();
    $("#f-name").focus();
  },
  async "save-food"() {
    const name = $("#f-name").value.trim();
    const v = ["#f-kcal", "#f-p", "#f-c", "#f-f"].map((id) => num($(id).value) ?? (id === "#f-kcal" ? null : 0));
    if (!name) return ($("#f-err").textContent = t("Dai un nome."));
    if (v.some((x) => x == null || x < 0)) return ($("#f-err").textContent = t("Numeri non validi."));
    const food = { name, brand: $("#f-brand").value.trim(), barcode: $("#f-code").value.replace(/\D/g, ""),
      per100: { kcal: v[0], protein: v[1], carbs: v[2], fat: v[3] }, serving: null };
    S.picked = await keepFood(food);
    $("#sheet-body").innerHTML = amountHtml(S.picked);
  },
  async quick() {
    $("#sheet-body").innerHTML = quickHtml();
    $("#k-name").focus();
  },
  async "save-quick"() {
    const name = $("#k-name").value.trim() || t("Solo calorie");
    const v = ["#k-kcal", "#k-p", "#k-c", "#k-f"].map((id) => num($(id).value) ?? (id === "#k-kcal" ? null : 0));
    if (v.some((x) => x == null || x < 0)) return ($("#k-err").textContent = t("Numeri non validi."));
    await addEntry({ meal: S.pick.meal, name, amount: "", nutr: { kcal: v[0], protein: v[1], carbs: v[2], fat: v[3] } });
    closeSheet();
    toast(t("Aggiunto!"));
    render();
  },
  async tag(el) {
    S.recipeTag = el.dataset.tag;
    render();
  },
  async "new-recipe"() {
    S.draft = { id: uid(), isNew: true, name: "", servings: 2, minutes: 0, tags: [], photo: null, ingredients: [], steps: [] };
    openRecipeForm();
  },
  async "edit-recipe"(el) {
    const r = await recipe(el.dataset.id);
    S.draft = JSON.parse(JSON.stringify({ ...r, builtin: false }));
    openRecipeForm();
  },
  async "add-ing"() {
    readRecipeForm();
    await openSearch({ mode: "recipe" });
  },
  async "del-ing"(el) {
    readRecipeForm();
    S.draft.ingredients.splice(Number(el.dataset.n), 1);
    openRecipeForm();
  },
  async "save-recipe"() {
    readRecipeForm();
    const r = S.draft;
    if (!r.name.trim()) return ($("#r-err").textContent = t("Dai un nome."));
    const { isNew, match, ...row } = r;
    await db.put("recipes", { ...row, name: r.name.trim() });
    closeSheet();
    toast(t("Salvata!"));
    location.hash = "#ricetta/" + encodeURIComponent(r.id);
    render();
  },
  async "del-recipe"(el) {
    const id = el.dataset.id;
    if (!confirm(t("Elimina") + "?")) return;
    await db.del("recipes", id);
    if (id.startsWith("starter-")) {
      const hidden = await db.kv("hiddenStarters", []);
      await db.setKv("hiddenStarters", [...new Set([...hidden, id])]);
    }
    location.hash = "#ricette";
  },
  async "log-recipe"(el) {
    const r = await recipe(el.dataset.id);
    const n = num($("#r-serv").value);
    if (!n || n <= 0) return;
    const per = N.recipeTotals(r).serving;
    await db.put("diary", { id: uid(), day: today(), meal: $("#r-meal").value, name: r.name, amount: `${fmt(n, 2)} ${t("porzione")}`,
      nutr: N.round(N.times(per, n)), recipe: r.id });
    S.day = today();
    toast(t("Aggiunto!"));
  },
  async "shop-recipe"(el) {
    const n = num($("#r-serv").value) || 1;
    const items = await db.kv("shopping", []);
    items.push({ id: el.dataset.id, servings: n });
    await db.setKv("shopping", items);
    toast(t("Aggiunto!"));
  },
  async tick(el) {
    const ticks = new Set(await db.kv("shoppingTicks", []));
    if (el.checked) ticks.add(el.dataset.name); else ticks.delete(el.dataset.name);
    await db.setKv("shoppingTicks", [...ticks]);
  },
  async "shop-clear"() {
    await db.setKv("shopping", []);
    await db.setKv("shoppingTicks", []);
    render();
  },
  async "shop-copy"() {
    const lines = [...document.querySelectorAll(".shopping li")].filter((li) => !li.querySelector("input").checked)
      .map((li) => `- ${li.querySelector("span").textContent} ${li.querySelector("b").textContent}`);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast(t("Copiata!"));
    } catch { /* no clipboard on http */ }
  },
  async "save-weight"() {
    const kg = num($("#w-kg").value);
    if (!kg || kg < 25 || kg > 350) return;
    await db.put("weights", { day: today(), kg });
    if (S.settings.body) await setSetting("body", { ...S.settings.body, weight: kg });
    render();
  },
  async pick(el) {
    document.querySelectorAll(`#${el.dataset.group} button`).forEach((b) => b.classList.toggle("on", b === el));
  },
  async "calc-goal"() {
    const b = readBody();
    if (!N.validBody(b)) return ($("#b-err").textContent = t("Controlla peso, altezza ed età."));
    $("#b-err").textContent = "";
    await setSetting("body", b);
    const g = N.goalFromBody(b);
    $("#g-k").value = g.kcal;
    $("#g-p").value = g.protein;
    $("#g-c").value = g.carbs;
    $("#g-f").value = g.fat;
  },
  async "save-goal"() {
    const v = ["#g-k", "#g-p", "#g-c", "#g-f"].map((id) => num($(id).value));
    if (v[0] && v.every((x) => x != null && x >= 0)) await setSetting("goal", { kcal: v[0], protein: v[1], carbs: v[2], fat: v[3] });
    else if (!v[0]) await setSetting("goal", null);
    const water = Math.round(num($("#g-water").value) || 8);
    await setSetting("waterTarget", Math.min(20, Math.max(1, water)));
    toast(t("Salvata!"));
  },
  async set(el) {
    const raw = el.dataset.value;
    const value = raw === "true" ? true : raw === "false" ? false : raw;
    await setSetting(el.dataset.key, value);
    render();
  },
  async contrast(el) {
    await setSetting("contrast", el.checked);
  },
  async export() {
    const data = await db.dump();
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `briciola-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  async wipe() {
    if (!confirm(t("Sicura? Tutti i dati verranno cancellati."))) return;
    await db.wipe();
    await loadSettings();
    render();
  },
  async close() {
    closeSheet();
  },
  async "toggle-signup"() {
    S.signingUp = !S.signingUp;
    showLogin();
  },
  async password() {
    const err = $("#p-err");
    err.textContent = "";
    try {
      await account.changePassword($("#p-old").value, $("#p-new").value);
      toast(t("Password cambiata."));
      render();
    } catch (e) {
      err.textContent = t(e.message);
    }
  },
  async logout() {
    if (!confirm(t("Uscire? I dati restano nel tuo account."))) return;
    await syncNow();
    await db.forget();
    await account.logOut();
    location.reload();
  },
};

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.tagName !== "INPUT") ev.preventDefault();
  await fn(el);
});

document.addEventListener("input", async (ev) => {
  const el = ev.target;
  if (el.id === "q") {
    S.query = el.value;
    clearTimeout(S.qTimer);
    S.qTimer = setTimeout(() => refreshSearch(true), 120);
  } else if (el.id === "grams" && S.picked) {
    $("#preview").innerHTML = previewHtml(S.picked.per100, num(el.value));
  } else if (el.id === "rq" || el.id === "pantry") {
    if (el.id === "rq") S.recipeQuery = el.value; else S.pantry = el.value;
    clearTimeout(S.rTimer);
    S.rTimer = setTimeout(async () => {
      const pos = el.selectionStart;
      await render();
      const again = $("#" + el.id);
      again.focus();
      again.setSelectionRange(pos, pos);
    }, 200);
  }
});

document.addEventListener("keydown", async (ev) => {
  if (ev.key === "Enter" && ev.target.id === "q") {
    ev.preventDefault();
    S.query = ev.target.value;
    await runOnline();
  }
});

document.addEventListener("change", async (ev) => {
  const el = ev.target;
  if (el.id === "r-photo" && el.files[0]) {
    readRecipeForm();
    S.draft.photo = await resizePhoto(el.files[0]);
    openRecipeForm();
  } else if (el.id === "import" && el.files[0]) {
    try {
      await db.restore(JSON.parse(await el.files[0].text()));
      await loadSettings();
      toast(t("Backup importato."));
      render();
    } catch {
      toast(t("File non valido."));
    }
  }
});

window.addEventListener("hashchange", () => {
  closeSheet();
  render();
  window.scrollTo(0, 0);
});

document.addEventListener("visibilitychange", () => {
  // past midnight: back on today
  if (!document.hidden && page().name === "oggi" && S.lastSeen && S.lastSeen !== today() && S.day === S.lastSeen) {
    S.day = today();
    render();
  }
  S.lastSeen = today();
});

// ---- account ----

function loginHtml() {
  const up = S.signingUp;
  return `<section class="login"><img src="icons/icon.svg" alt="" width="72" height="72"><h1>Briciola</h1>
    <p class="hint">${t(up ? "Crea il tuo account con il codice invito." : "Accedi al tuo account.")}</p>
    <form id="login" class="card">
      ${up ? `<label>${t("Codice invito")}<input id="l-invite" autocomplete="off" autocapitalize="none" required></label>` : ""}
      <label>${t("Nome utente")}<input id="l-user" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label>${t("Password")}<input id="l-pass" type="password" autocomplete="${up ? "new-password" : "current-password"}" required minlength="${up ? 10 : 1}"></label>
      <p class="hint err" id="l-err"></p>
      <button class="filled" type="submit">${t(up ? "Crea account" : "Entra")}</button>
    </form>
    <button class="text" data-act="toggle-signup">${t(up ? "Ho già un account" : "Ho un codice invito")}</button>
    ${signHtml()}</section>`;
}

function signHtml() {
  return `<p class="sign">${t("Fatto da")} <a href="https://signetstudio.quezka.uk" rel="noopener" target="_blank">Signet Studio</a></p>`;
}

function showLogin() {
  document.body.classList.add("signed-out");
  main().innerHTML = loginHtml();
  $("#l-user")?.focus();
}

async function enter(username) {
  useAccount(username);
  whenWritten(syncSoon);
  syncEvents(async () => { await loadSettings(); render(); }, (state) => {
    if (state === "login") { account.logOut().then(() => location.reload()); }
    document.body.dataset.sync = state;
  });
  document.body.classList.remove("signed-out");
  await loadSettings();
  S.lastSeen = today();
  await render();
  startSync();
}

document.addEventListener("submit", async (ev) => {
  if (ev.target.id !== "login") return;
  ev.preventDefault();
  const user = $("#l-user").value.trim();
  const pass = $("#l-pass").value;
  const err = $("#l-err");
  err.textContent = "";
  try {
    const name = S.signingUp ? await account.signUp($("#l-invite").value.trim(), user, pass) : await account.logIn(user, pass);
    await enter(name);
    await syncNow();
  } catch (e) {
    err.textContent = navigator.onLine ? t(e.message) : t("Sei offline. Collegati per accedere.");
  }
});

async function start() {
  const user = await account.check();
  if (user) await enter(user);
  else showLogin();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    // a new version took over: reload once so this page runs it too
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !S.reloaded) { S.reloaded = true; location.reload(); } });
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

start();
