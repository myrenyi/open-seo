import { createFileRoute } from "@tanstack/react-router";

const DATAFORSEO_API_ACCESS_URL = "https://app.dataforseo.com/api-access";

export const Route = createFileRoute("/_app/help/dataforseo-api-key")({
  component: DataforseoApiKeyHelpPage,
});

function DataforseoApiKeyHelpPage() {
  return (
    <div className="px-4 py-4 md:px-6 md:py-6 pb-24 md:pb-8 overflow-auto">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="card bg-base-100 border border-base-300">
          <div className="card-body gap-3">
            <h1 className="text-2xl font-semibold">
              配置 DataForSEO API 密钥
            </h1>
            <p className="text-sm text-base-content/70">
              在关键词、域名和 SEO 数据流程可用之前，OpenSEO 需要 <code>DATAFORSEO_API_KEY</code> 密钥。
            </p>
          </div>
        </div>

        <div className="card bg-base-100 border border-base-300">
          <div className="card-body gap-4">
            <h2 className="card-title text-base">步骤</h2>
            <ol className="list-decimal pl-5 text-sm space-y-3 text-base-content/80">
              <li>
                前往{" "}
                <a
                  className="link link-primary"
                  href={DATAFORSEO_API_ACCESS_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  DataForSEO API Access
                </a>{" "}
                通过邮件申请 API 凭据。
              </li>
              <li>
                按以下格式对你的 DataForSEO 登录名和 API 密码做 Base64 编码：
                <pre className="mt-2 p-3 rounded bg-base-200 border border-base-300 overflow-x-auto text-xs">
                  <code>printf '%s' 'YOUR_LOGIN:YOUR_PASSWORD' | base64</code>
                </pre>
              </li>
              <li>
                把输出保存为环境中的 <code>DATAFORSEO_API_KEY</code> 密钥。
              </li>
            </ol>
          </div>
        </div>

        <div className="card bg-base-100 border border-base-300">
          <div className="card-body gap-2 text-sm text-base-content/75">
            <h2 className="card-title text-base">
              Cloudflare Workers（控制台界面）
            </h2>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-base-content/80">
              <li>
                在 Cloudflare 中，进入 <code>Compute</code> -&gt;{" "}
                <code>Workers &amp; Pages</code>，打开你的 OpenSEO Worker。
              </li>
              <li>
                打开 <code>Settings</code>。
              </li>
              <li>
                进入 <code>Variables &amp; Secrets</code>，新增一个名为
                <code className="mx-1">DATAFORSEO_API_KEY</code> 的密钥。
              </li>
              <li>
                粘贴上面终端命令输出的 base64 值并保存。
              </li>
            </ol>

            <div className="divider my-1" />

            <p>也可以在终端中用下面的命令设置同一个密钥：</p>
            <pre className="p-3 rounded bg-base-200 border border-base-300 overflow-x-auto text-xs">
              <code>npx wrangler secret put DATAFORSEO_API_KEY</code>
            </pre>
            <p>
              提示时，请输入 <code>login:password</code> 的 base64 值。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
