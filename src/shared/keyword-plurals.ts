/**
 * Singular/plural de-duplication for query lists.
 *
 * GSC reports both "bone plate" and "bone plates" as separate queries, and
 * both rank for the same page — tracking both doubles the bill for one
 * ranking. When both forms are present we keep the singular.
 *
 * The rule is deliberately conservative: a query is only dropped when
 * changing one of its words into the singular yields a query that is also in
 * the list. A word that only ever appears in plural form is kept — there is
 * nothing proving it is a duplicate, and dropping it would lose real traffic.
 *
 * The plural does not have to be the last word: "crane electric" and
 * "cranes electric" are the same query too, and GSC contains plenty of
 * keyword-expert word orders like that.
 */

/** Words that legitimately end in "s" without being plural. */
const NON_PLURAL_SUFFIX = /(ss|us|is)$/i;

function singularCandidates(word: string): string[] {
  const candidates: string[] = [];
  if (word.endsWith("s") && !NON_PLURAL_SUFFIX.test(word)) {
    candidates.push(word.slice(0, -1));
  }
  if (word.endsWith("es")) {
    candidates.push(word.slice(0, -2));
  }
  return candidates;
}

/**
 * Every singular spelling of `keyword` that differs in exactly one word.
 *
 * "bone plates" yields "bone plate" (and the noise "bone plat"); "cranes
 * electric" yields "crane electric". Only one word changes, so the result
 * keeps the query's meaning.
 */
export function singularVariants(keyword: string): string[] {
  const trimmed = keyword.trim();
  if (!trimmed) return [];

  const words = trimmed.split(" ");
  const variants: string[] = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    for (const candidate of singularCandidates(word.toLowerCase())) {
      if (candidate === word.toLowerCase()) continue;
      const alt = [...words];
      alt[index] = candidate;
      variants.push(alt.join(" "));
    }
  }
  return variants;
}

/**
 * Whether `lower` is a plural whose singular is in `present`.
 *
 * "cares" strips to both "care" (-es) and "car" (-s). When both are in the
 * set the word is ambiguous — it could be the plural of either — so it is
 * kept rather than dropped, because dropping it would silently discard a
 * query the user may genuinely want to track.
 */
function isPluralOf(lower: string, present: ReadonlySet<string>): boolean {
  const hits = singularVariants(lower).filter((v) => present.has(v));
  return hits.length === 1;
}

/**
 * Drops the plural members of a query list, keeping the singular form when
 * both are present. Case-insensitive; the original casing of the kept rows
 * is preserved.
 */
export function dedupePluralKeywords(keywords: string[]): string[] {
  const present = new Set(keywords.map((k) => k.trim().toLowerCase()));
  return keywords.filter((keyword) => {
    const lower = keyword.trim().toLowerCase();
    if (!lower) return true;
    return !isPluralOf(lower, present);
  });
}

/** How many entries {@link dedupePluralKeywords} would remove. */
export function countPluralDuplicates(keywords: string[]): number {
  return keywords.length - dedupePluralKeywords(keywords).length;
}

/**
 * The tracked keywords that are plurals of `word` — the rows that have to go
 * once `word` itself is tracked.
 *
 * A tracked keyword is only reported when it is unambiguously the plural of
 * `word`: "cares" is the plural of "care" as well as of "car", so with
 * "care" tracked it is left alone.
 */
export function findPluralFormsOf(
  word: string,
  present: ReadonlySet<string>,
): string[] {
  const base = word.trim().toLowerCase();
  if (!base) return [];
  return indexPluralForms(present).get(base) ?? [];
}

/**
 * Indexes the tracked keywords that are the plural of exactly one singular
 * word, keyed by that singular. `reconcilePluralKeywords` resolves evictions
 * through this index instead of re-scanning the whole tracked set for every
 * incoming keyword — that scan is O(batch × tracked) and takes tens of seconds
 * once a tracker holds 8k+ words.
 *
 * A tracked keyword only qualifies when none of its other singular readings is
 * also tracked — the same ambiguity rule as {@link findPluralFormsOf}.
 */
function indexPluralForms(present: ReadonlySet<string>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const candidate of present) {
    const variants = singularVariants(candidate);
    if (variants.length === 0) continue;
    const trackedVariants = new Set(variants.filter((v) => present.has(v)));
    if (trackedVariants.size > 1) continue;
    const bases =
      trackedVariants.size === 1
        ? [...trackedVariants]
        : [...new Set(variants)];
    for (const base of bases) {
      // A keyword is never reported as a plural of itself.
      if (base === candidate) continue;
      const existing = index.get(base);
      if (existing) existing.push(candidate);
      else index.set(base, [candidate]);
    }
  }
  return index;
}

/** Outcome of reconciling an incoming batch against the tracked keywords. */
export type PluralReconciliation = {
  /** Incoming keywords that should be added. */
  toAdd: string[];
  /** Tracked keywords that are plurals of an incoming keyword. */
  toRemove: string[];
  /** Incoming keywords dropped because their singular is already tracked. */
  skipped: string[];
};

/**
 * Reconciles an incoming batch of keywords against the ones already tracked
 * so a domain never carries both "electric crane" and "electric cranes".
 *
 * - a duplicate inside the batch is dropped in favour of the singular;
 * - an incoming plural whose singular is already tracked is skipped;
 * - an incoming singular evicts the plural that is currently tracked.
 *
 * All comparisons are case-insensitive; the returned keywords are lowercase.
 */
export function reconcilePluralKeywords(
  incoming: string[],
  tracked: Iterable<string>,
): PluralReconciliation {
  const trackedSet = new Set(
    [...tracked].map((k) => k.trim().toLowerCase()).filter(Boolean),
  );
  const batch = dedupePluralKeywords(
    incoming.map((k) => k.trim().toLowerCase()).filter(Boolean),
  );

  // Built once so resolving evictions is O(1) per incoming keyword rather
  // than O(tracked): the whole reconcile stays linear at 8k+ keywords.
  const pluralForms = indexPluralForms(trackedSet);

  const toAdd: string[] = [];
  const toRemove: string[] = [];
  const skipped: string[] = [];

  for (const word of batch) {
    // The singular is already tracked — this incoming word is the duplicate.
    const hits = singularVariants(word).filter((v) => trackedSet.has(v));
    if (hits.length === 1) {
      skipped.push(word);
      continue;
    }
    toAdd.push(word);
    for (const plural of pluralForms.get(word) ?? []) {
      if (!toRemove.includes(plural)) toRemove.push(plural);
    }
  }

  return { toAdd, toRemove, skipped };
}
