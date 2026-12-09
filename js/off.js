// open food facts: free open data, no key ; nothing about the user is sent
import { parseProduct } from "./nutrition.js?v=4";

const BASE = "https://world.openfoodfacts.org";
const FIELDS = "code,product_name,product_name_it,product_name_en,brands,nutriments,serving_quantity";

async function get(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export async function searchOnline(text) {
  const q = encodeURIComponent(text.trim());
  const data = await get(`${BASE}/cgi/search.pl?search_terms=${q}&search_simple=1&action=process&json=1&page_size=24&lc=it&fields=${FIELDS}`);
  return ((data && data.products) || []).map(parseProduct).filter(Boolean);
}

export async function byBarcode(code) {
  const digits = String(code).replace(/\D/g, "");
  if (digits.length < 6) return null;
  const data = await get(`${BASE}/api/v2/product/${digits}?fields=${FIELDS}`);
  return data && data.product ? parseProduct({ ...data.product, code: digits }) : null;
}
