import { buildCsv, type CsvValue } from "@/client/lib/csv";
import type { CategoryTab, LighthouseIssue } from "./types";

const ISSUE_HEADERS = [
  "分类",
  "严重级别",
  "得分",
  "标题",
  "显示值",
  "说明",
  "影响（毫秒）",
  "影响（字节）",
  "受影响项目",
];

function issuesToRows(issues: LighthouseIssue[]): CsvValue[][] {
  return issues.map((issue) => [
    issue.category,
    issue.severity,
    issue.score ?? "",
    issue.title,
    issue.displayValue ?? "",
    issue.description ?? "",
    issue.impactMs ?? "",
    issue.impactBytes ?? "",
    issue.items.length,
  ]);
}

export function issuesToTable(issues: LighthouseIssue[]) {
  return { headers: ISSUE_HEADERS, rows: issuesToRows(issues) };
}

const CATEGORY_LABELS: Record<string, string> = {
  performance: "性能",
  accessibility: "无障碍",
  "best-practices": "最佳实践",
  seo: "SEO",
  all: "全部",
};

export function categoryLabel(category: CategoryTab) {
  return CATEGORY_LABELS[category] ?? category;
}

export const SEVERITY_LABELS: Record<string, string> = {
  critical: "严重",
  warning: "警告",
  info: "提示",
};

export function issuesToCsv(issues: LighthouseIssue[]) {
  return buildCsv(ISSUE_HEADERS, issuesToRows(issues));
}
