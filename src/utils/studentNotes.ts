export interface StudentFacts {
  name?: string;
  origin?: string;
  age?: string;
  job?: string;
  family?: string;
  languages?: string;
  likes?: string;
}

const NON_NAME_WORDS = new Set([
  "fine",
  "good",
  "great",
  "okay",
  "ok",
  "well",
  "happy",
  "sad",
  "tired",
  "busy",
  "hungry",
  "sick",
  "married",
  "single",
  "here",
  "ready",
  "sorry",
  "from",
  "a",
  "an",
  "the",
  "not",
  "very",
  "doing",
  "learning",
  "student",
  "teacher",
  "working",
  "years",
]);

function cleanValue(raw: string): string {
  return raw
    .replace(/[.!?,;:"']+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

export function extractStudentFactsFromMessage(
  messageText: string,
  previousModelText: string,
  existing: StudentFacts
): StudentFacts {
  const next: StudentFacts = { ...existing };
  const text = messageText.trim();
  if (!text) return next;

  // Name
  const nameMatch =
    text.match(
      /\b(?:my name is|my name's|me llamo|mi nombre es|meu nome [eé])\s+([A-Za-zÀ-ÿ'-]{2,30}(?:\s+[A-Za-zÀ-ÿ'-]{2,30})?)/i
    ) ??
    text.match(
      /\b(?:i am|i'm|soy|eu sou)\s+([A-ZÀ-Ý][a-zà-ÿ'-]{1,25})\b/
    );
  if (nameMatch?.[1]) {
    const candidate = cleanValue(nameMatch[1]);
    if (!NON_NAME_WORDS.has(candidate.toLowerCase())) {
      next.name = candidate;
    }
  } else if (
    /what(?:'s| is) your name/i.test(previousModelText) &&
    /^[A-Za-zÀ-ÿ'-]{2,25}$/.test(text) &&
    !NON_NAME_WORDS.has(text.toLowerCase())
  ) {
    next.name = cleanValue(text);
  }

  // Origin / Country / City
  const originMatch = text.match(
    /\b(?:i am from|i'm from|i come from|from|soy de|sou de)\s+([A-Za-zÀ-ÿ\s,'-]{2,40}?)(?:[.!?;]|$|\band\b|\bbut\b)/i
  );
  if (originMatch?.[1]) {
    const candidate = cleanValue(originMatch[1]);
    if (candidate.length >= 2) {
      next.origin = candidate;
    }
  }

  // Age
  const ageMatch = text.match(
    /\b(?:i am|i'm|i have|tengo|tenho)\s+(\d{1,2})\s*(?:years old|years|años|anos)\b/i
  );
  if (ageMatch?.[1]) {
    next.age = `${ageMatch[1]} years old`;
  }

  // Job / Occupation
  const jobMatch = text.match(
    /\b(?:i work (?:as|at|in|for)|my job is|i am a|i am an|i'm a|i'm an|trabajo (?:de|como|en)|trabalho (?:como|em))\s+([A-Za-zÀ-ÿ\s,'-]{2,45}?)(?:[.!?;]|$|\band\b|\bbut\b)/i
  );
  if (jobMatch?.[1]) {
    const candidate = cleanValue(jobMatch[1]);
    if (candidate.length >= 2 && !/^\d+$/.test(candidate)) {
      next.job = candidate;
    }
  }

  // Family
  const familyParts: string[] = existing.family
    ? existing.family.split(", ").filter(Boolean)
    : [];
  const addFamilyFact = (fact: string) => {
    const cleaned = cleanValue(fact);
    if (
      cleaned &&
      !familyParts.some((f) => f.toLowerCase() === cleaned.toLowerCase())
    ) {
      familyParts.push(cleaned);
    }
  };

  if (/\b(?:i am|i'm|estoy|soy|sou)\s+married\b|\bcasad[oa]\b/i.test(text)) {
    addFamilyFact("married");
  } else if (/\b(?:i am|i'm|soy|sou)\s+single\b|\bsolter[oa]\b/i.test(text)) {
    addFamilyFact("single");
  }

  const familyDetailRegex =
    /\b(?:i have|we have|my|tengo|tenho)\s+(?:a|an|one|two|three|four|five|six|\d+)?\s*(?:wife|husband|spouse|son|sons|daughter|daughters|child|children|kid|kids|brother|brothers|sister|sisters|mother|mom|father|dad|baby|grandchild|grandchildren|esposa|esposo|hijo|hijos|hija|hijas|hermano|hermana|filho|filha)\b[^.!?;]*/gi;
  const familyMatches = text.match(familyDetailRegex);
  if (familyMatches) {
    for (const match of familyMatches.slice(0, 2)) {
      addFamilyFact(match);
    }
  }
  if (familyParts.length > 0) {
    next.family = familyParts.slice(0, 3).join(", ").slice(0, 110);
  }

  // Languages
  const langMatch = text.match(
    /\b(?:i speak|hablo|falo)\s+([A-Za-zÀ-ÿ\s,]{2,40}?)(?:[.!?;]|$)/i
  );
  if (langMatch?.[1]) {
    next.languages = cleanValue(langMatch[1]);
  }

  // Likes / Hobbies
  const likesMatch = text.match(
    /\b(?:i like|i love|my hobby is|me gusta|eu gosto de)\s+([A-Za-zÀ-ÿ\s,'-]{2,40}?)(?:[.!?;]|$|\band\b|\bbut\b)/i
  );
  if (likesMatch?.[1]) {
    next.likes = cleanValue(likesMatch[1]);
  }

  return next;
}

export function formatStudentFactsNote(facts: StudentFacts): string {
  const parts: string[] = [];
  if (facts.name) parts.push(`Name: ${facts.name}`);
  if (facts.origin) parts.push(`From: ${facts.origin}`);
  if (facts.age) parts.push(`Age: ${facts.age}`);
  if (facts.job) parts.push(`Job/School: ${facts.job}`);
  if (facts.family) parts.push(`Family: ${facts.family}`);
  if (facts.languages) parts.push(`Languages: ${facts.languages}`);
  if (facts.likes) parts.push(`Likes: ${facts.likes}`);
  return parts.join("; ").slice(0, 400);
}
