// italian first ; english second ; key = italian text
const EN = {
  "Oggi": "Today", "Ricette": "Recipes", "Progressi": "Progress", "Profilo": "Profile",
  "Colazione": "Breakfast", "Pranzo": "Lunch", "Cena": "Dinner", "Spuntini": "Snacks",
  "kcal rimaste": "kcal left", "kcal in più": "kcal over", "Mangiate": "Eaten", "Obiettivo": "Goal",
  "Proteine": "Protein", "Carboidrati": "Carbs", "Grassi": "Fat", "Acqua": "Water", "bicchieri": "glasses",
  "Aggiungi": "Add", "Cerca un alimento": "Search a food", "Cerca online": "Search online", "Scansiona": "Scan",
  "Grammi": "Grams", "Porzioni": "Servings", "Salva": "Save", "Annulla": "Cancel", "Elimina": "Delete", "Chiudi": "Close",
  "Nessun risultato.": "No results.", "Cerco…": "Searching…", "Catalogo non raggiungibile. Sei online?": "Can't reach the catalogue. Are you online?",
  "Alimento nuovo": "New food", "Nome": "Name", "Marca": "Brand", "Codice a barre": "Barcode", "per 100 g": "per 100 g",
  "Aggiunta veloce": "Quick add", "Solo calorie": "Calories only",
  "Ricetta nuova": "New recipe", "Modifica": "Edit", "minuti": "minutes", "Ingredienti": "Ingredients", "Preparazione": "Method",
  "Etichette": "Tags", "Foto": "Photo", "Aggiungi ingrediente": "Add ingredient", "Aggiungi passaggio": "Add step",
  "a porzione": "per serving", "Registra nel diario": "Log to diary", "Alla lista della spesa": "Add to shopping list",
  "Lista della spesa": "Shopping list", "Svuota": "Clear", "Copia": "Copy", "Copiata!": "Copied!",
  "Cucina con quello che hai": "Cook with what you have", "es. pasta, uova, spinaci": "e.g. pasta, eggs, spinach",
  "Tutte": "All", "Preferite": "Favourites", "Le mie": "Mine",
  "Peso": "Weight", "Registra il peso": "Log weight", "Giorni di fila": "Days in a row", "Media 7 giorni": "7-day average",
  "Ancora nessun peso registrato.": "No weight logged yet.",
  "Il tuo corpo": "Your body", "Altezza cm": "Height cm", "Peso kg": "Weight kg", "Età": "Age", "Donna": "Woman", "Uomo": "Man",
  "Attività": "Activity", "Quasi sempre seduta": "Mostly sitting", "Un po' di sport": "Some exercise", "Attiva": "Active", "Molto attiva": "Very active",
  "Perdere peso": "Lose weight", "Mantenere": "Keep weight", "Prendere peso": "Gain weight",
  "Calcola obiettivo": "Work out goal", "Obiettivo giornaliero": "Daily goal", "Controlla peso, altezza ed età.": "Check weight, height and age.",
  "Un'indicazione di massima, non un consiglio medico.": "A rough guide, not medical advice.",
  "Aspetto": "Look", "Automatico": "Automatic", "Chiaro": "Light", "Scuro": "Dark", "Contrasto alto": "High contrast",
  "Testo": "Text", "Normale": "Normal", "Grande": "Large", "Lingua": "Language",
  "I tuoi dati": "Your data", "Tutto resta su questo telefono.": "Everything stays on this phone.",
  "Esporta backup": "Export backup", "Importa backup": "Import backup", "Cancella tutto": "Delete everything",
  "Backup importato.": "Backup imported.", "File non valido.": "Not a valid file.",
  "Sicura? Tutti i dati verranno cancellati.": "Sure? All data will be deleted.",
  "Fotocamera non disponibile: scrivi il codice.": "Camera not available: type the code.",
  "Inquadra il codice a barre": "Point at the barcode", "Prodotto non trovato.": "Product not found.",
  "Recenti": "Recent", "Alimenti base": "Basic foods", "Dal catalogo": "From the catalogue", "Ricetta": "Recipe",
  "Niente qui. Tocca + per aggiungere.": "Nothing here. Tap + to add.", "porzione": "serving",
  "Ieri": "Yesterday", "Domani": "Tomorrow", "Imposta il tuo obiettivo nel Profilo.": "Set your goal in Profile.",
  "Aggiunto!": "Added!", "Salvata!": "Saved!", "Dai un nome.": "Give it a name.", "Numeri non validi.": "Numbers aren't valid.",
  "Pasto": "Meal", "Ciao": "Hi", "Pronta a mangiare bene?": "Ready to eat well?",
};

let lang = "it";

export function setLang(l) {
  lang = l === "en" ? "en" : "it";
  document.documentElement.lang = lang;
}

export function getLang() {
  return lang;
}

export function t(key) {
  return lang === "en" ? EN[key] || key : key;
}
