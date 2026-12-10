import { FREE_MAX_AUDIT_PAGES } from "@/shared/audit-limits";
import { isErrorCode, type ErrorCode } from "@/shared/error-codes";

const STANDARD_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "请登录后再试。",
  AUTH_CONFIG_MISSING:
    "OpenSEO 尚未完成认证配置。请按 README 中的 Cloudflare Access 配置步骤操作。",
  PAYMENT_REQUIRED:
    "使用 OpenSEO 前需要开通有效的托管订阅。",
  INSUFFICIENT_CREDITS:
    "你的额度已用完。请购买额度或升级套餐后继续使用。",
  FORBIDDEN: "你没有访问该资源的权限。",
  NOT_FOUND: "未找到请求的资源。",
  AUDIT_CAPACITY_REACHED:
    "你的账号已达到审计容量上限。请从项目中删除旧审计后再发起新的审计。",
  AUDIT_PAGE_LIMIT_EXCEEDED: `免费版审计最多抓取 ${FREE_MAX_AUDIT_PAGES} 个页面。升级后可运行更大规模的审计。`,
  AUDIT_ALREADY_RUNNING:
    "已有审计正在运行。请等待其完成或先删除，再发起新的审计。",
  VALIDATION_ERROR: "请检查输入内容后重试。",
  CRAWL_TARGET_BLOCKED: "该抓取目标被安全策略拦截。",
  BACKLINKS_BILLING_ISSUE:
    "已连接的 DataForSEO 账号存在账单或余额问题。",
  AI_SEARCH_BILLING_ISSUE:
    "已连接的 DataForSEO 账号存在账单或余额问题。",
  DATAFORSEO_AUTH_FAILED:
    "DataForSEO 拒绝了该 API 密钥。请确认 DATAFORSEO_API_KEY 是 DataForSEO 登录名:密码的 base64 值。",
  RATE_LIMITED: "请求过于频繁，请稍后重试。",
  UPSTREAM_UNAVAILABLE:
    "数据提供方暂时不可用，请稍后重试。",
  CONFLICT: "该请求与现有数据冲突。",
  INTERNAL_ERROR:
    "发生了意外错误，请查看服务器日志后重试。",
};

// Setup errors cross the wire as "CODE: detail" (see toClientError) so the
// user sees the server's specific guidance while code-driven UI (error cards,
// redirects) still keys off the code.
function splitCodedMessage(
  message: string,
): { code: ErrorCode; detail: string } | null {
  const separatorIndex = message.indexOf(": ");
  if (separatorIndex === -1) return null;
  const code = message.slice(0, separatorIndex);
  if (!isErrorCode(code)) return null;
  return { code, detail: message.slice(separatorIndex + 2) };
}

export function getStandardErrorMessage(
  error: unknown,
  fallback: string = STANDARD_MESSAGES.INTERNAL_ERROR,
): string {
  if (!(error instanceof Error)) return fallback;
  if (isErrorCode(error.message)) return STANDARD_MESSAGES[error.message];
  const coded = splitCodedMessage(error.message);
  if (coded) return coded.detail;
  if (error.message) return error.message;
  return fallback;
}

export function getErrorCode(error: unknown): ErrorCode | null {
  if (!(error instanceof Error)) return null;
  if (isErrorCode(error.message)) return error.message;
  return splitCodedMessage(error.message)?.code ?? null;
}
