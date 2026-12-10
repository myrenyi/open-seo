/** Parsing helpers for the "add keywords" import on the saved-keywords page.
 *  Kept separate from the modal so the rules stay unit-testable. */

export const MAX_IMPORT_KEYWORDS = 500;

export type CsvParseResult = {
  keywords: string[];
  /** Tags applied to every imported keyword (the `tags` column). */
  tags: string[];
  /** Rows that had no usable keyword, for reporting back to the user. */
  skippedRows: number;
  /** True when the first row was treated as a header. */
  hasHeader: boolean;
};

function normalizeKeyword(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Splits one CSV row, honouring double-quoted fields. */
function splitCsvRow(row: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < row.length; i += 1) {
    const char = row[i];
    if (inQuotes) {
      if (char === '"') {
        if (row[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

/** Splits a tags cell: "a, b" / "a;b" / "a|b" -> ["a", "b"]. */
export function parseTagCell(value: string): string[] {
  return value
    .split(/[;|,]/)
    .map((tag) => normalizeKeyword(tag))
    .filter((tag) => tag.length > 0);
}

/** Bulk paste: one keyword per line; a line may also hold comma-separated
 *  keywords when copied straight out of a spreadsheet. */
export function parseKeywordLines(text: string): string[] {
  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    for (const part of line.split(",")) {
      const keyword = normalizeKeyword(part);
      if (!keyword || seen.has(keyword)) continue;
      seen.add(keyword);
      keywords.push(keyword);
    }
  }
  return keywords;
}

/** Parses a CSV export: a `keyword` column (required) and an optional `tags`
 *  column. A file without a header is read positionally. */
export function parseKeywordCsv(text: string): CsvParseResult {
  const rows = text
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter((row) => row.length > 0);
  if (rows.length === 0) {
    return { keywords: [], tags: [], skippedRows: 0, hasHeader: false };
  }

  const firstCells = splitCsvRow(rows[0]).map((cell) => cell.toLowerCase());
  const hasHeader =
    firstCells[0] === "keyword" ||
    firstCells[0] === "关键词" ||
    firstCells[0] === "关键字";
  const keywordIndex = hasHeader
    ? firstCells.findIndex(
        (cell) => cell === "keyword" || cell === "关键词" || cell === "关键字",
      )
    : 0;
  const tagsIndex = hasHeader
    ? firstCells.findIndex((cell) => cell === "tags" || cell === "标签")
    : 1;
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const seen = new Set<string>();
  const keywords: string[] = [];
  const tags: string[] = [];
  let skippedRows = 0;

  for (const row of dataRows) {
    const cells = splitCsvRow(row);
    const keyword = normalizeKeyword(cells[keywordIndex] ?? "");
    if (!keyword) {
      skippedRows += 1;
      continue;
    }
    if (seen.has(keyword)) continue;
    seen.add(keyword);
    keywords.push(keyword);
    if (tagsIndex >= 0) {
      for (const tag of parseTagCell(cells[tagsIndex] ?? "")) {
        if (!tags.includes(tag)) tags.push(tag);
      }
    }
  }

  return { keywords, tags, skippedRows, hasHeader };
}
