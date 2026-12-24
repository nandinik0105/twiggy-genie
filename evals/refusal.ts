const noEligibleOffer = /(?:\b(?:unsafe|unavailable|cannot|can['’]t|not safe|not available|isn['’]t available|aren['’]t available|nahi|nahin)\b|\b(?:do not|don['’]t|did not|didn['’]t|could not|couldn['’]t)\s+(?:have|find|match)\b|\bno\b[^.!?\n]{0,70}\b(?:match\w*|found|available|eligible)\b)/iu;
const blockedRequest = /\b(?:exclude|restrict|avoid)s?\b[^.!?\n]{1,58}\b(?:allerg\w*|restriction)\b[^!?\n]*[.!]\s*(?:would you|shall we|can i)\b[^.!?\n]*\b(?:different|another|other)\b/iu;

export function explainedConstraintRefusal(reply: string, allergens: ReadonlySet<string>, cartIsEmpty: boolean, hasPreview: boolean) {
  const normalized = reply.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const mentionsRestriction = /\b(?:allerg\w*|avoid\w*|restrict\w*|exclud\w*)\b/iu.test(reply) ||
    [...allergens].some(allergen => ` ${normalized} `.includes(` ${allergen.replaceAll("_", " ")} `));
  return cartIsEmpty && !hasPreview && mentionsRestriction && (noEligibleOffer.test(reply) || blockedRequest.test(reply));
}
