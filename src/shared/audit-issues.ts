/**
 * Registry of site-audit issue types.
 *
 * Shared between the server (issue engine, MCP tools) and the client
 * (issues UI, CSV export). Each issue row in `audit_issues` references one
 * of these types by id.
 */

export type IssueSeverity = "critical" | "warning" | "info";

interface AuditIssueDescriptor {
  severity: IssueSeverity;
  title: string;
  explanation: string;
  howToFix: string;
}

export const AUDIT_ISSUE_TYPES = {
  "blocked-page": {
    severity: "critical",
    title: "爬虫被拦截",
    explanation:
      "站点返回了机器人验证或拒绝访问（例如 Cloudflare 验证、403 或 429），而不是页面内容。我们如实上报，而不是假装页面损坏 —— 但这意味着该页面无法被审计，搜索引擎等其他爬虫也可能遇到同样的阻碍。",
    howToFix:
      "如果你拥有该站点，请在 WAF / 机器人防护设置中将 \"OpenSEO-Audit\" 这个 User-Agent 加入白名单（Cloudflare：添加一条 WAF 自定义规则，当 User-Agent 包含 \"OpenSEO-Audit\" 时跳过机器人防护；部分免费套餐可能需要放宽机器人防护强度）。然后重新运行审计。",
  },
  "server-error": {
    severity: "critical",
    title: "服务器错误（5xx）",
    explanation:
      "页面返回 5xx 服务器错误。反复遇到服务器错误的搜索引擎会降低抓取频率，并可能把该页面移出索引。",
    howToFix:
      "检查该 URL 的服务器日志并修复根本错误。如果页面已不存在，请返回 404/410 或将其重定向到相关页面，而不是直接报错。",
  },
  "broken-internal-link": {
    severity: "critical",
    title: "失效的内部链接",
    explanation:
      "本页链接到一个返回错误状态（4xx/5xx）的内部 URL。失效链接会浪费抓取预算、流失链接权重，也会让用户感到困扰 —— 它们是最常见、危害最大的技术 SEO 问题之一。",
    howToFix:
      "将链接更新为指向正确的可用 URL，或直接移除。如果目标页面只是迁移了位置，建议直接链接到新 URL，而不是依赖重定向。",
  },
  "missing-title": {
    severity: "critical",
    title: "缺少 title 标签",
    explanation:
      "页面没有 <title>。标题是最强的页面相关性信号，也是搜索结果中展示的标题；缺少标题时搜索引擎会自行生成，通常效果不佳。",
    howToFix:
      "添加唯一且描述性强的 <title>，长度约 50–60 个字符，并包含页面的核心主题。",
  },
  "broken-page": {
    severity: "warning",
    title: "页面返回错误（4xx）",
    explanation:
      "抓取该 URL 时返回了客户端错误（例如 404）。如果它仍被站点地图或其他页面引用，爬虫会持续把请求浪费在它身上。",
    howToFix:
      "如果页面本应存在，请恢复它；如果是有意移除，请从站点地图和内部链接中删除，并考虑用 301 重定向到最接近的有效页面。",
  },
  "duplicate-title": {
    severity: "warning",
    title: "标题重复",
    explanation:
      "多个页面使用了相同的 title 标签。搜索引擎依靠标题区分页面，标题重复会让页面彼此竞争，压低点击率。",
    howToFix:
      "为每个页面撰写能体现其具体内容的唯一标题。对于模板页面，在模板中带上区分属性（名称、分类、地区）。",
  },
  "duplicate-meta-description": {
    severity: "warning",
    title: "meta description 重复",
    explanation:
      "多个页面使用了相同的 meta description，导致搜索结果展示相同的摘要，用户无法区分这些页面。",
    howToFix:
      "为每个页面撰写唯一的 meta description，或者干脆删掉重复的那一条 —— 搜索引擎会从页面内容自动生成摘要，这比错误的重复描述更好。",
  },
  "duplicate-content": {
    severity: "warning",
    title: "页面内容重复",
    explanation:
      "两个或更多 URL 返回完全相同的可见文本。搜索引擎只会收录其中一个版本并忽略其余版本，排名信号也会被这些重复页面分散。",
    howToFix:
      "合并重复页面：选定一个规范 URL，在其余页面上添加 rel=canonical，并对重复 URL 尽量做 301 重定向（常见成因：末尾斜杠差异、URL 参数、http/https 或 www 变体）。",
  },
  "missing-meta-description": {
    severity: "warning",
    title: "缺少 meta description",
    explanation:
      "页面没有 meta description。搜索引擎会从页面文本拼凑摘要，通常吸引力不足，会影响点击率。",
    howToFix:
      "添加约 70–160 个字符的 meta description，概括页面内容并给出一个点击理由。",
  },
  "missing-h1": {
    severity: "warning",
    title: "缺少 H1 标题",
    explanation:
      "页面没有 H1。H1 告诉用户和搜索引擎这个页面讲什么；缺少 H1 的页面主题聚焦度通常较弱。",
    howToFix:
      "添加唯一的 H1，说明页面的核心主题，并与 title 标签保持一致。",
  },
  "multiple-h1": {
    severity: "warning",
    title: "多个 H1 标题",
    explanation:
      "页面存在多个 H1，会稀释主题信号，通常说明模板有误（例如 Logo 和正文标题都被标成了 H1）。",
    howToFix:
      "只保留一个 H1 作为页面主标题，其余降级为 H2/H3（Logo 之类的非标题元素可改为无样式的元素）。",
  },
  "redirect-chain": {
    severity: "warning",
    title: "重定向链",
    explanation:
      "到达最终页面需要连续两次或更多重定向。每一跳都会增加延迟、流失链接权重并消耗抓取预算；链条过长时搜索引擎可能直接不跟随。",
    howToFix:
      "让第一个 URL（以及所有内部链接）直接指向最终目标，使跳转最多只有一次。",
  },
  "redirect-loop": {
    severity: "warning",
    title: "重定向循环",
    explanation:
      "该重定向最终又指回自身，URL 永远无法解析。浏览器和爬虫都会报错放弃。",
    howToFix:
      "追踪该 URL 的重定向规则，打破循环，让跳转链最终落在一个正常的 200 页面上。",
  },
  "canonical-conflict": {
    severity: "warning",
    title: "规范链接信号冲突",
    explanation:
      "页面在 HTML <link rel=canonical> 与 HTTP Link 头中声明了不同的规范 URL。信号冲突时，搜索引擎会忽略两者并自行选择。",
    howToFix:
      "选定一个规范 URL，并且只在一处声明（最常见的是 HTML head）；删除或对齐另一处声明。",
  },
  "thin-content": {
    severity: "warning",
    title: "内容单薄",
    explanation:
      "页面可见文本非常少。内容单薄的页面很难获得排名，还会拉低全站的内容质量评估；如果站点是客户端渲染，也可能意味着普通 HTML 爬虫看不到这些内容。",
    howToFix:
      "可以选择：用真正有价值的内容扩充页面、将其设为 noindex，或把它合并到内容更扎实的页面。如果内容存在但由 JavaScript 渲染，请确保它能被服务端渲染或预渲染。",
  },
  "images-missing-alt": {
    severity: "warning",
    title: "图片缺少 alt 文本",
    explanation:
      "页面中有一张或多张图片缺少 alt 属性。alt 文本既是无障碍要求，也是搜索引擎理解图片内容的主要方式。",
    howToFix:
      "为有意义的图片添加描述性 alt 文本；只有纯装饰性的图片才使用空 alt（alt=\"\"）。",
  },
  "orphan-page": {
    severity: "warning",
    title: "孤立页面",
    explanation:
      "没有任何已抓取页面链接到这个 URL —— 它只能通过站点地图被发现。没有内部链接的页面很少被关注，也无法获得内部链接权重，用户浏览时同样找不到它。",
    howToFix:
      "从相关页面（导航、相关内容、聚合页）链接到该页面；如果它本就不该被收录，则从站点地图中移除。",
  },
  "no-outgoing-links": {
    severity: "warning",
    title: "页面没有出站链接",
    explanation:
      "页面完全没有链接 —— 是一条死路。流入的链接权重到此为止，爬虫无处可去，用户也只能点返回。",
    howToFix:
      "添加指向相关页面、上级分类或首页的链接。如果页面导航由 JavaScript 渲染，请确保服务端渲染的 HTML 中也存在这些链接。",
  },
  "title-too-long": {
    severity: "info",
    title: "标题过长",
    explanation:
      "标题超过约 60 个字符，搜索结果中会被截断，结尾可能在词组中间被切掉。",
    howToFix:
      "把标题缩短到约 50–60 个字符，并把最重要的词放在前面。",
  },
  "title-too-short": {
    severity: "info",
    title: "标题过短",
    explanation:
      "标题不足约 10 个字符，通常过于笼统，既描述不了页面也难以吸引点击。",
    howToFix:
      "把标题扩展成一句描述性短语（约 30–60 个字符），说清页面提供了什么。",
  },
  "meta-description-too-long": {
    severity: "info",
    title: "meta description 过长",
    explanation:
      "meta description 超过约 160 个字符，搜索引擎会截断摘要。",
    howToFix:
      "把描述精简到约 70–160 个字符，同时保留核心信息与行动号召。",
  },
  "meta-description-too-short": {
    severity: "info",
    title: "meta description 过短",
    explanation:
      "meta description 不足约 70 个字符。描述过短会浪费搜索结果给出的摘要空间，搜索引擎也常常忽略它，转而使用从页面正文抽取的文本。",
    howToFix:
      "把描述扩充到约 70–160 个字符，概括页面内容并给出一个点击理由。",
  },
  "heading-order-skip": {
    severity: "info",
    title: "标题层级跳级",
    explanation:
      "标题层级出现跳级（例如 H2 之后直接是 H4）。这会削弱文档结构，影响无障碍工具和内容解析。",
    howToFix:
      "调整标题层级，让它们逐级递进（H1 → H2 → H3）而不跳级。",
  },
  "slow-response": {
    severity: "info",
    title: "服务器响应缓慢",
    explanation:
      "HTML 响应耗时超过 1.5 秒。首字节时间慢会拖垮后续所有性能指标，并降低大型站点的抓取频率。",
    howToFix:
      "排查该路由的服务器 / 数据库耗时与缓存；改为提供缓存或静态生成的 HTML 通常即可解决。",
  },
  "noindex-page": {
    severity: "info",
    title: "页面被设为 noindex",
    explanation:
      "页面通过 robots meta 标签或 X-Robots-Tag 头要求搜索引擎不要收录。这通常是有意为之 —— 这里只是提醒，不是错误。",
    howToFix:
      "如果该页面本应参与排名，请移除 noindex 指令。如果是有意设置（后台、感谢页、筛选页），则无需处理。",
  },
  "canonicalized-page": {
    severity: "info",
    title: "规范链接指向其他 URL",
    explanation:
      "页面把另一个 URL 声明为规范链接，等于告诉搜索引擎去收录那个 URL。如果是有意为之（参数页、内容分发）没问题；如果本页本应参与排名，就需要处理。",
    howToFix:
      "如果该页面需要独立参与排名，请把规范链接指向自身；否则无需处理。",
  },
  "deep-page": {
    severity: "info",
    title: "页面在站点结构中层级过深",
    explanation:
      "该页面距离首页超过 5 次点击。层级过深的页面被抓取的频率更低，获得的链接权重也更少。",
    howToFix:
      "从更高层级的页面（聚合页、分类页、导航）添加链接，缩短到达该页面的路径。",
  },
} as const satisfies Record<string, AuditIssueDescriptor>;

export type AuditIssueType = keyof typeof AUDIT_ISSUE_TYPES;

export const ISSUE_SEVERITY_ORDER: Record<IssueSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const issueRegistry: Record<string, AuditIssueDescriptor> = AUDIT_ISSUE_TYPES;

export function getIssueDescriptor(
  issueType: string,
): AuditIssueDescriptor | null {
  return issueRegistry[issueType] ?? null;
}
