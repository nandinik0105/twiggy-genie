import { allergens, constraints, normalizeAllergen, quantity } from "../../shared/policy.js";

export function explicitApproval(text: string) {
  return /^(?:yes(?:,? please)?|confirm|confirm (?:the|my) order|(?:yes,? )?(?:please )?(?:place (?:the|my) order|order it)|haan|(?:haan,? )?order kar do)[.!]?$/i.test(text.trim());
}

export const rejectsPreview = (text: string) =>
  /^(?:no(?:,? thanks)?|nahin?|reject(?: (?:the|this) (?:order|preview))?|(?:do not|don't) (?:place|confirm) (?:the|this) order|never mind|cancel (?:this|the) preview)[.!]?$/i.test(text.trim());
export const resetsCart = (text: string) =>
  /^(?:please )?(?:start over|reset (?:my|the) order|clear (?:my|the) cart)[.!]?$/i.test(text.trim());
export const clarifiesAllergy = (text: string) => /^(?:allergen clarification|i meant(?: the)? allerg(?:en|y))\s*:/i.test(text);

export function orderRequest(text: string) {
  const cancel = /^(?:please\s+)?cancel\s+(?:my|the|this)\s+(?:(current|latest)\s+)?(?:order|delivery)(?:\s+([a-z0-9_-]{10,80}))?[.!]?$/i.exec(text);
  if (cancel || /^(?:mera\s+)?order\s+cancel\s+kar do[.!]?$/i.test(text)) {
    return { kind: "cancel" as const, latest: cancel?.[1]?.toLowerCase() === "latest", id: cancel?.[2] };
  }
  if (/^(?:what did i order previously|show (?:me )?my order history|my previous orders)[.!?]?$/i.test(text)) {
    return { kind: "history" as const, latest: false, id: undefined };
  }
  if (/^(?:where is my order|track my (?:current |latest )?order|(?:mera\s+)?order kahan hai)[.!?]?$/i.test(text)) {
    return { kind: "track" as const, latest: /\blatest\b/i.test(text), id: undefined };
  }
  return null;
}

export function requestIntent(text: string) {
  const current = text.split(/\b(?:but|lekin|magar)\b/i).at(-1) ?? text;
  const spending = /(?:under|within|at most|budget(?: of| is)?|up to)\s*₹?\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d,]|\.\d|\s*(?:minutes?|mins?)\b)/i.exec(current) ??
    /(?:₹\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:ke andar|(?:rupees?\s+)?budget\b)/i.exec(current);
  const timing = /(?:in|within|under|at most)\s*(\d+)\s*(?:minutes?|mins?)\b/i.exec(current) ??
    /(\d+)\s*(?:minutes?|mins?)\s*(?:ke andar|mein)\b/i.exec(current);
  const mentions: string[] = [];
  const clauses = current.matchAll(/\b(no|without|avoid|allergic to|allergens?\s*:|allergen clarification\s*:|i meant(?: the)? allerg(?:en|y)\s*:)\s+(?:any\s+)?([^.!?;]+)/gi);
  for (const [, marker, clause] of clauses) {
    const list = clause.split(/,\s*(?=(?:i|please|today|under|within|can|order|show)\b)|\s+(?:under\s+₹?\d|within\s+\d|and\s+(?:make|keep|deliver|show)|ke saath|please\b)/i)[0];
    if (marker.toLowerCase() === "no" && /^(?:spice|spicy|meat|non[- ]?veg|delivery|more|preference)\b/i.test(list)) continue;
    mentions.push(...list.split(/\s*(?:,|\/|\band\b|\bor\b|\baur\b)\s*/i).map(value => value.trim()).filter(Boolean));
  }
  for (const [, name] of current.matchAll(/\b([a-z]+(?:[- _](?:nuts?|milk))?)\s*[- ]\s*(?:free|nahi chahiye|nahin chahiye)\b/gi)) {
    if (!/^(?:spice|meat|delivery)$/.test(name.toLowerCase())) mentions.push(name);
  }
  const normalized = mentions.map(value => value.trim().replace(/\s+(?:allerg(?:en|y)|ingredients?)$/i, ""));
  const unknownAllergen = normalized.some(value => !normalizeAllergen(value)) ||
    (/\ballerg(?:ic|y|ies|en)\b/i.test(current) && normalized.length === 0 &&
      !/\b(?:my|saved|profile) allergies\b/i.test(current));
  const excluded = allergens.parse(normalized.filter(value => normalizeAllergen(value)));
  const high = /(?:minimum|at least)\s+(?:spice\s*(?:level\s*)?)?([0-5])\s*(?:\/\s*5|spice|(?=$|[.,]))/i.exec(current) ??
    /spice(?: level)?\s+(?:minimum|at least)\s+([0-5])/i.exec(current);
  const low = /(?:maximum|at most|no more than)\s+(?:spice\s*(?:level\s*)?)?([0-5])\s*(?:\/\s*5|spice|(?=$|[.,]))/i.exec(current) ??
    /spice(?: level)?\s+(?:maximum|at most|under)\s+([0-5])/i.exec(current);
  const exact = /\bspice\s+level\s*([0-5])\b/i.exec(current);
  const count = /\b(?:make it|quantity(?: to)?|for)\s+(\d+|one|two|three|four|five|ek|do|teen)\b/i.exec(current)?.[1] ??
    /\b(\d+)\s+(?:servings?|portions?|(?:paneer |chicken )?biryanis)\b/i.exec(current)?.[1];
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, ek: 1, do: 2, teen: 3 };
  const servings = quantity.safeParse(count && (words[count.toLowerCase()] ?? Number(count))).data;
  const budget = spending ? Number(spending[1].replaceAll(",", "")) : undefined;
  const eta = timing ? Number(timing[1]) : undefined;
  const nonveg = /\bnon[- ]?veg(?:etarian)?\b/i.test(current);
  return {
    servings,
    clarification: unknownAllergen ? "Which allergens should I exclude? Reply with “Allergen clarification:” and list them. Checkout is paused until this is clear." :
      count && !servings ? "How many servings would you like? Choose a quantity from 1 to 50." : undefined,
    limits: constraints.parse({
      max_budget: budget && budget <= 100000 ? budget : undefined,
      max_eta: eta && eta <= 180 ? eta : undefined,
      exclude_allergens: excluded.length ? excluded : undefined,
      allergen_clarification_required: unknownAllergen || undefined,
      diet: /\bjain\b/i.test(current) ? "jain" : /\b(?:eggetarian|egg[- ]friendly)\b/i.test(current) ? "eggetarian" :
        !nonveg && /\bveg(?:etarian)?\b/i.test(current) ? "veg" : undefined,
      nonveg_only: nonveg && !/\b(?:no|without|avoid)\s+non[- ]?veg/i.test(current) || undefined,
      min_spice: high ? Number(high[1]) : exact ? Number(exact[1]) : /\b(?:very spicy|extra spicy)\b/i.test(current) ? 4 : undefined,
      max_spice: low ? Number(low[1]) : exact ? Number(exact[1]) :
        /\b(?:not spicy|no spice|non[- ]spicy|teekha nahi)\b/i.test(current) ? 1 : /\b(?:mild|less spicy|kam teekha)\b/i.test(current) ? 2 : undefined
    })
  };
}
