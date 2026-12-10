import { ShieldAlert } from "lucide-react";
import { isHostedClientAuthMode } from "@/lib/auth-mode";

const CLOUDFLARE_SETUP_GUIDE_URL =
  "https://github.com/every-app/open-seo/blob/main/docs/SELF_HOSTING_CLOUDFLARE.md#2-configure-authentication-and-secrets";

type AuthConfigErrorCardProps = {
  message: string;
  onRetry?: () => void;
};

export function AuthConfigErrorCard({
  message,
  onRetry,
}: AuthConfigErrorCardProps) {
  const isHostedMode = isHostedClientAuthMode();

  return (
    <div className="card w-full max-w-2xl bg-base-100 border border-base-300 shadow-xl">
      <div className="card-body gap-4">
        <h2 className="card-title gap-2">
          <ShieldAlert className="size-5 text-error" />
          需要完成认证配置
        </h2>

        <div className="alert alert-error">
          <span>{message}</span>
        </div>

        {isHostedMode ? (
          <p className="text-sm text-base-content/70">
            托管模式需要在部署中配置{" "}
            <code className="mx-1">BETTER_AUTH_SECRET</code>
            （至少 32 个字符）、<code className="mx-1">BETTER_AUTH_URL</code> 以及 Google OAuth 凭据。
          </p>
        ) : (
          <p className="text-sm text-base-content/70">
            Cloudflare Access 模式需要在部署中设置
            <code className="mx-1">TEAM_DOMAIN</code>（完整的 https URL）和
            <code className="mx-1">POLICY_AUD</code>，并用 Access 应用保护该主机名。
          </p>
        )}

        <div className="card-actions justify-end">
          {onRetry ? (
            <button className="btn btn-ghost btn-sm" onClick={onRetry}>
              重试
            </button>
          ) : null}
          <a
            className="btn btn-primary btn-sm"
            href={CLOUDFLARE_SETUP_GUIDE_URL}
            target="_blank"
            rel="noreferrer"
          >
            打开配置指南
          </a>
        </div>
      </div>
    </div>
  );
}
