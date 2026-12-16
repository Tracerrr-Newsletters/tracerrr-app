// crm/options.ts — dropdown options shared across CRM screens.
export const LIFECYCLE_OPTS = [
  { value: "lead", label: "Lead" }, { value: "prospect", label: "Prospect" },
  { value: "customer", label: "Customer" }, { value: "partner", label: "Partner" },
  { value: "disqualified", label: "Disqualified" },
];
export const FIT_OPTS = [{ value: "Direct", label: "Direct" }, { value: "Likely", label: "Likely" }, { value: "Unlikely", label: "Unlikely" }];

// Company categories, grouped so the Companies list can filter by segment.
export const CATEGORY_GROUPS: { group: string; categories: string[] }[] = [
  { group: "Golf equipment", categories: ["Club manufacturer", "Golf balls", "Shafts & grips", "Bags, carts & trolleys", "Training aids & accessories", "Club fitting"] },
  { group: "Golf apparel", categories: ["Golf apparel", "Golf footwear"] },
  { group: "Golf tech", categories: ["Launch monitors & simulators", "Rangefinders & GPS", "Golf apps & software"] },
  { group: "Golf retail & services", categories: ["Golf retailer", "Golf services & media", "Golf carts & vehicles"] },
  { group: "Golf venues & travel", categories: ["Golf resort", "Premium golf course", "Golf entertainment venue", "Golf travel", "Golf course & club management"] },
  { group: "Non-golf", categories: ["Cricket", "Food, drink & nutrition", "Lifestyle & consumer brands", "Betting & gaming", "Finance", "Travel & tourism", "Software & media"] },
];
export const CATEGORY_OPTS = CATEGORY_GROUPS.flatMap(g => g.categories.map(c => ({ value: c, label: c })));
export const groupOf = (category: string | null | undefined) =>
  CATEGORY_GROUPS.find(g => category && g.categories.includes(category))?.group ?? null;
export const GOLF_BRAND_GROUPS = ["Golf equipment", "Golf apparel", "Golf tech", "Golf retail & services"];
const EUROPE = new Set(["United Kingdom", "Ireland", "Germany", "France", "Spain", "Italy", "Portugal", "Netherlands", "Belgium",
  "Luxembourg", "Sweden", "Denmark", "Norway", "Finland", "Iceland", "Switzerland", "Austria", "Poland", "Czechia", "Czech Republic",
  "Slovakia", "Hungary", "Greece", "Cyprus", "Malta", "Slovenia", "Croatia", "Estonia", "Latvia", "Lithuania", "Romania", "Bulgaria", "Monaco"]);
export const regionOf = (country: string | null | undefined) =>
  !country ? null : country === "United States" ? "US" : country === "Canada" ? "Canada" : EUROPE.has(country) ? "Europe" : "Other";
