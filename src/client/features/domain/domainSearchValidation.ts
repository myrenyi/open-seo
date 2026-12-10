import {
  parseResearchTarget,
  RESEARCH_TARGET_ERRORS,
} from "@/shared/researchScope";
import { createFormValidationErrors } from "@/client/lib/forms";
import type { DomainControlsValues } from "@/client/features/domain/types";

/** 服务端/MCP 使用英文文案，这里映射为界面展示的中文提示。 */
const RESEARCH_TARGET_ERROR_LABELS: Record<string, string> = {
  [RESEARCH_TARGET_ERRORS.emptyInput]: "请输入域名或网址",
  [RESEARCH_TARGET_ERRORS.invalidDomain]: "请输入有效域名，例如 example.com",
  [RESEARCH_TARGET_ERRORS.embeddedCredentials]: "不支持包含账号密码的网址",
  [RESEARCH_TARGET_ERRORS.subfolderNeedsPath]:
    "请添加路径以使用子目录范围（例如 example.com/blog）",
};

export function getDomainSearchValidationErrors(value: DomainControlsValues) {
  if (!value.domain.trim()) {
    return createFormValidationErrors({
      fields: {
        domain: "请输入域名",
      },
    });
  }

  const parsed = parseResearchTarget(value.domain, value.scope);
  if (!parsed.ok) {
    return createFormValidationErrors({
      fields: {
        domain:
          RESEARCH_TARGET_ERROR_LABELS[parsed.message] ?? parsed.message,
      },
    });
  }

  return null;
}

export function getDomainSearchChangeValidationErrors(
  value: DomainControlsValues,
  shouldValidateUntouchedField: boolean,
  shouldValidateFormat: boolean,
) {
  if (!value.domain.trim()) {
    if (!shouldValidateUntouchedField) {
      return null;
    }

    return createFormValidationErrors({
      fields: {
        domain: "请输入域名",
      },
    });
  }

  if (!shouldValidateFormat) {
    return null;
  }

  return getDomainSearchValidationErrors(value);
}
