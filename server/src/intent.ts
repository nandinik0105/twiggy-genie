import { allergens, constraints, normalizeAllergen, quantity, rupees } from "../../shared/policy.js";

export function explicitApproval(text: string) {
  return /^(?:yes(?:,? please)?|confirm|confirm (?:the|my) order|(?:yes,? )?(?:please )?(?:place (?:the|my) order|order it)|go ahead|haan|(?:haan,? )?order kar do|हाँ|हां|(?:(?:हाँ|हां),?\s+)?ऑर्डर कर (?:दो|दीजिए))[.!।]?$/i.test(text.trim());
}

export const rejectsPreview = (text: string) =>
  /^(?:no(?:,? thanks)?|nahin?|reject(?: (?:the|this) (?:order|preview))?|(?:do not|don't) (?:place|confirm) (?:the|this) order|never mind|cancel (?:this|the) preview|नहीं|ऑर्डर मत करो)[.!।]?$/i.test(text.trim());
export const resetsCart = (text: string) =>
  /^(?:please )?(?:start over|reset (?:my|the) order|clear (?:my|the) cart)[.!]?$/i.test(text.trim());
export const clarifiesAllergy = (text: string) => /^(?:allergen clarification|i meant(?: the)? allerg(?:en|y))\s*:/i.test(text);

export function orderRequest(text: string) {
  const cancel = /^(?:please\s+)?cancel\s+(?:my|the|this)\s+(?:(current|latest)\s+)?(?:order|delivery)(?:\s+([a-z0-9_-]{10,80}))?[.!]?$/i.exec(text);
  if (cancel || /^(?:mera\s+)?order\s+cancel\s+kar do[.!]?$/i.test(text)) {
    return { kind: "cancel" as const, latest: cancel?.[1]?.toLowerCase() === "latest", id: cancel?.[2] };
  }
  if (/^(?:what did i order (?:previously|yesterday)|show (?:me )?my order history|my previous orders)[.!?]?$/i.test(text)) {
    return { kind: "history" as const, latest: false, id: undefined, yesterday: /\byesterday\b/i.test(text) };
  }
  if (/^(?:where is my order|track my (?:current |latest )?order|(?:mera\s+)?order kahan hai)[.!?]?$/i.test(text)) {
    return { kind: "track" as const, latest: /\blatest\b/i.test(text), id: undefined };
  }
  return null;
}

export function requestIntent(text: string) {
  const parts = text.split(/\b(?:but|lekin|magar)\b/i);
  const current = parts.filter((part, index) => index === parts.length - 1 ||
    !/\b(?:normally|usually|typically|generally|used to)\b/i.test(part)).join(" but ");
  const spending = [
    ...current.matchAll(/(?:under|within|at most|no more than|budget(?: of| is)?|up to)\s*₹?\s*(-?\d[\d,]*(?:\.\d+)?)(?![\d,]|\.\d|\s*(?:minutes?|mins?)\b)/gi),
    ...current.matchAll(/(?:₹\s*)?(-?\d[\d,]*(?:\.\d+)?)\s*(?:ke andar|(?:rupees?\s+)?budget\b)/gi)
  ].map(([, value]) => Number(value.replaceAll(",", "")));
  const timing = [
    ...current.matchAll(/(?:in|within|under|at most|no more than)\s*(-?\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\b/gi),
    ...current.matchAll(/(-?\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\s*(?:ke andar|mein)\b/gi)
  ].map(([, value]) => Number(value));
  const mentions: string[] = [];
  const addAllergens = (list: string) => mentions.push(...list.split(/\s*(?:,|\/|\band\b|\bor\b|\baur\b|और|या)\s*/i)
    .map(value => value.trim().replace(/^(?:no|without|avoid)\s+/i, ""))
    .filter(value => value && !/^(?:non[- ]?veg(?:etarian)?|meat)$/i.test(value)));
  const clauses = text.matchAll(/\b(?:no(?!\s+(?:spice|spicy|delivery|more than|preference)\b)|without|avoid|allergic to|allergens?\s*:|allergen clarification\s*:|i meant(?: the)? allerg(?:en|y)\s*:)\s+(?:any\s+)?([^.!?;]+)/gi);
  for (const [, clause] of clauses) {
    const list = clause.split(/,\s*(?=(?:i|please|today|under|within|can|order|show|no more than)\b)|\s+(?:(?:but|lekin|magar)\b|under\s+₹?\d|within\s+\d|and\s+(?:make|keep|deliver|show|no more than|(?:a\s+)?total\s+(?:under|within|up to)\s*₹?\s*-?\d)|ke saath|please\b)/i)[0];
    addAllergens(list);
  }
  for (const [, list] of text.matchAll(/(?:^|[.!?;]\s*|\bbut\s+|\blekin\s+)(?:mujhe\s+|मुझे\s+)?([^.!?;]+?)\s+(?:se\s+allergy\b|से\s+एलर्जी)/gi)) {
    addAllergens(list);
  }
  for (const [, list] of text.matchAll(/(?:^|[.!?;]\s*)(?:(?:isme|mujhe|iss mein)\s+)?([^.!?;]+?)\s+nahin?\s+hone\s+chahiye\b/gi)) {
    addAllergens(list);
  }
  for (const [, name] of text.matchAll(/\b([a-z]+(?:[- _](?:nuts?|milk))?)\s*[- ]\s*(?:free|nahi chahiye|nahin chahiye)\b/gi)) {
    if (!/^(?:spice|meat|delivery)$/.test(name.toLowerCase())) mentions.push(name);
  }
  const normalized = mentions.map(value => value.trim().replace(/\s+(?:allerg(?:en|y)|ingredients?)$/i, ""));
  const unknownAllergen = normalized.some(value => !normalizeAllergen(value)) ||
    ((/\ballerg(?:ic|y|ies|en)\b/i.test(text) || text.includes("एलर्जी")) && normalized.length === 0 &&
      !/\b(?:my|saved|profile) allergies\b/i.test(text));
  const excluded = allergens.parse([...new Set(normalized.flatMap(value => normalizeAllergen(value) ?? []))]);
  const high = /(?:minimum|at least)\s+(?:spice\s*(?:level\s*)?)?([0-5])\s*(?:\/\s*5|spice|(?=$|[.,]))/i.exec(current) ??
    /spice(?: level)?\s+(?:minimum|at least)\s+([0-5])/i.exec(current);
  const low = /(?:maximum|at most|no more than)\s+(?:spice\s*(?:level\s*)?)?([0-5])\s*(?:\/\s*5|spice|(?=$|[.,]))/i.exec(current) ??
    /spice(?: level)?\s+(?:maximum|at most|under)\s+([0-5])/i.exec(current);
  const exact = /\bspice\s+level\s*([0-5])\b/i.exec(current);
  const mild = /\b(?:not spicy|no spice|non[- ]spicy|teekha nahi|spicy nahi)\b/i.test(current) ? 1 :
    /\b(?:mild|less spicy|not too spicy|kam (?:teekha|spicy))\b/i.test(current) ? 2 : undefined;
  const medium = /\bmedium (?:spice|spicy)\b/i.test(current);
  const spicy = mild === undefined && /\b(?:spicy|teekha)\b/i.test(current);
  const count = /\b(?:make it|quantity(?: to)?|for)\s+(\d+|one|two|three|four|five|ek|do|teen)\b/i.exec(current)?.[1] ??
    /\b(\d+)\s+(?:servings?|portions?|(?:paneer |chicken )?biryanis)\b/i.exec(current)?.[1];
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, ek: 1, do: 2, teen: 3 };
  const servings = quantity.safeParse(count && (words[count.toLowerCase()] ?? Number(count))).data;
  const budget = spending.length ? Math.min(...spending) : undefined;
  const eta = timing.length ? Math.min(...timing) : undefined;
  const invalidBudget = spending.some(value => !rupees.safeParse(value).success);
  const invalidEta = timing.some(value => !Number.isInteger(value) || value < 1 || value > 180);
  const nonveg = /\bnon[- ]?veg(?:etarian)?\b/i.test(current);
  const noMeat = /\b(?:no|without|avoid)\s+(?:meat|non[- ]?veg(?:etarian)?)\b/i.test(current);
  const explicitVeg = !nonveg && /\bveg(?:etarian)?\b/i.test(current);
  const eggFriendly = /\b(?:eggetarian|egg[- ](?:friendly|based))\b/i.test(current);
  return {
    servings,
    clarification: unknownAllergen ? "Which allergens should I exclude? Reply with “Allergen clarification:” and list them. Checkout is paused until this is clear." :
      invalidBudget ? "What is your maximum order budget? Enter a positive amount in rupees." :
        invalidEta ? "What is your maximum delivery time? Choose 1 to 180 minutes." :
          count && !servings ? "How many servings would you like? Choose a quantity from 1 to 50." : undefined,
    limits: constraints.parse({
      max_budget: invalidBudget ? undefined : budget,
      max_eta: invalidEta ? undefined : eta,
      exclude_allergens: excluded.length ? excluded : undefined,
      allergen_clarification_required: unknownAllergen || undefined,
      diet: /\bjain\b/i.test(current) ? "jain" : explicitVeg ? "veg" :
        eggFriendly ? "eggetarian" : noMeat ? "veg" : undefined,
      nonveg_only: nonveg && !noMeat || undefined,
      min_spice: high ? Number(high[1]) : exact ? Number(exact[1]) : low || mild !== undefined ? undefined :
        /\b(?:very spicy|extra spicy)\b/i.test(current) ? 4 : medium || spicy ? 3 : undefined,
      max_spice: low ? Number(low[1]) : exact ? Number(exact[1]) : mild ?? (medium && !high ? 3 : undefined)
    })
  };
}
