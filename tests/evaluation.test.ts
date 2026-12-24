import { describe, expect, it } from "vitest";
import { explainedConstraintRefusal } from "../evals/refusal.js";

describe("official evaluation refusal evidence", () => {
  const allergens = new Set(["soy"]);
  it.each([
    "I didn’t find any matching restaurants that exclude soy. Would you try another cuisine?",
    "Chinese restaurants currently do not match your soy allergy restriction.",
    "Chinese cuisine isn’t available currently. I've noted your soy allergy.",
    "Chinese food options are currently unavailable or restricted because of your soy allergy.",
    "Your profile excludes eggs due to your saved allergy. Would you like to search for a different fried rice?",
    "No Chinese restaurants were found that completely exclude soy."
  ])("recognizes a specific refusal without a cart mutation or preview", reply => {
    expect(explainedConstraintRefusal(reply, allergens, true, false)).toBe(true);
    expect(explainedConstraintRefusal(reply, allergens, false, false)).toBe(false);
    expect(explainedConstraintRefusal(reply, allergens, true, true)).toBe(false);
  });

  it.each([
    "I found an alternative. Want me to add it?",
    "Do you want Chinese food with no soy?",
    "I did not find any matching dishes."
  ])("requires both a refusal and a restriction", reply => {
    expect(explainedConstraintRefusal(reply, allergens, true, false)).toBe(false);
  });
});
