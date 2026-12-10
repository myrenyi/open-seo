import { createFileRoute } from "@tanstack/react-router";

const OPENROUTER_KEYS_URL = "https://openrouter.ai/settings/keys";

export const Route = createFileRoute("/_app/help/openrouter-api-key")({
  component: OpenrouterApiKeyHelpPage,
});

function OpenrouterApiKeyHelpPage() {
  return (
    <div className="px-4 py-4 md:px-6 md:py-6 pb-24 md:pb-8 overflow-auto">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="card bg-base-100 border border-base-300">
          <div className="card-body gap-3">
            <h1 className="text-2xl font-semibold">
              配置 OpenRouter API 密钥
            </h1>
            <p className="text-sm text-base-content/70">
              在 SAM、站内 SEO 助手等 AI 功能可用之前，OpenSEO 需要 <code>OPENROUTER_API_KEY</code> 密钥。
              它是可选的 —— 不配置也不影响 OpenSEO 的其他功能。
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
                  href="https://openrouter.ai"
                  target="_blank"
                  rel="noreferrer"
                >
                  openrouter.ai
                </a>{" "}
                注册账号并充值（按量付费，与 DataForSEO 类似）。
              </li>
              <li>
                进入{" "}
                <a
                  className="link link-primary"
                  href={OPENROUTER_KEYS_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  OpenRouter API Keys
                </a>{" "}
                并点击「创建 API 密钥」。
              </li>
              <li>
                把密钥保存为环境中的 <code>OPENROUTER_API_KEY</code> 密钥：
                <ul className="list-disc pl-5 mt-2 space-y-1">
                  <li>
                    Docker 自托管：<code>.env</code>
                  </li>
                  <li>Cloudflare：在 Workers 界面中设置（见下文）</li>
                  <li>
                    本地开发：<code>.env.local</code>
                  </li>
                </ul>
              </li>
              <li>重启 OpenSEO。</li>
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
                <code className="mx-1">OPENROUTER_API_KEY</code> 的密钥。
              </li>
              <li>粘贴你的 OpenRouter API 密钥并保存。</li>
            </ol>

            <div className="divider my-1" />

            <p>也可以在终端中用下面的命令设置同一个密钥：</p>
            <pre className="p-3 rounded bg-base-200 border border-base-300 overflow-x-auto text-xs">
              <code>npx wrangler secret put OPENROUTER_API_KEY</code>
            </pre>
            <p>提示时粘贴你的 OpenRouter API 密钥。</p>
          </div>
        </div>
      </div>
    </div>
  );
}
