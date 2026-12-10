/**
 * Keyword length guard.
 *
 * The tracker rejects keywords longer than MAX_TRACKED_KEYWORD_LENGTH, and a
 * single over-long row used to fail the whole batch. Filtering at the source
 * (the GSC list, the saved list, pasted text) keeps one bad row from blocking
 * the rest.
 */
import { MAX_TRACKED_KEYWORD_LENGTH } from "@/shared/rank-tracking";

export { MAX_TRACKED_KEYWORD_LENGTH };

export function isKeywordTooLong(keyword: string): boolean {
  return keyword.trim().length > MAX_TRACKED_KEYWORD_LENGTH;
}

/** Splits keywords into the ones the tracker accepts and the ones it rejects. */
export function partitionByKeywordLength(keywords: string[]): {
  valid: string[];
  tooLong: string[];
} {
  const valid: string[] = [];
  const tooLong: string[] = [];
  for (const keyword of keywords) {
    const trimmed = keyword.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_TRACKED_KEYWORD_LENGTH) tooLong.push(trimmed);
    else valid.push(trimmed);
  }
  return { valid, tooLong };
}
