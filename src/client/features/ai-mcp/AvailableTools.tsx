type McpTool = {
  name: string;
  title: string;
  description: string;
};

type ToolCategory = {
  label: string;
  tools: McpTool[];
};

const toolCategories: ToolCategory[] = [
  {
    label: "项目上下文",
    tools: [
      {
        name: "get_project_context",
        title: "读取项目上下文",
        description:
          "查看项目的目标、定位、竞争对手与核心页面。",
      },
      {
        name: "update_project_context",
        title: "更新项目上下文",
        description:
          "把智能体学到的信息写回共享的项目上下文。",
      },
    ],
  },
  {
    label: "关键词",
    tools: [
      {
        name: "research_keywords",
        title: "研究关键词",
        description: "获取包含搜索量、难度和 CPC 的关键词创意。",
      },
      {
        name: "get_rank_tracker",
        title: "获取排名追踪数据",
        description: "查看已追踪关键词的排名。",
      },
      {
        name: "create_rank_tracker",
        title: "创建排名追踪",
        description: "为某个域名配置排名追踪。",
      },
      {
        name: "add_rank_tracking_keywords",
        title: "添加追踪关键词",
        description: "向已有的排名追踪任务添加关键词。",
      },
      {
        name: "remove_rank_tracking_keywords",
        title: "移除追踪关键词",
        description: "停止追踪选中的关键词 ID。",
      },
      {
        name: "estimate_rank_tracker_cost",
        title: "预估排名检查费用",
        description: "预览一次手动排名检查所需的积分。",
      },
      {
        name: "run_rank_tracker",
        title: "执行排名检查",
        description: "立即检查某个追踪任务的当前排名。",
      },
      {
        name: "get_keyword_metrics",
        title: "获取关键词指标",
        description:
          "获取任意关键词列表的搜索量、难度、意图、CPC 与趋势。",
      },
      {
        name: "list_saved_keywords",
        title: "获取已保存关键词",
        description: "读取你保存的关键词列表。",
      },
      {
        name: "save_keywords",
        title: "保存关键词",
        description: "把关键词保存回 OpenSEO。",
      },
    ],
  },
  {
    label: "竞品研究",
    tools: [
      {
        name: "get_serp_results",
        title: "获取 SERP 结果",
        description: "查看某个关键词的 Google 实时搜索结果。",
      },
      {
        name: "find_serp_competitors",
        title: "查找 SERP 竞争对手",
        description: "对比一组关键词下各域名的表现。",
      },
      {
        name: "get_ranked_keywords",
        title: "获取已排名关键词",
        description: "查找具体的关键词、页面与排名记录。",
      },
      {
        name: "get_domain_overview",
        title: "获取域名概览",
        description: "汇总某个域名的自然搜索表现。",
      },
      {
        name: "get_domain_keyword_suggestions",
        title: "获取域名关键词",
        description: "查找某个域名已有排名的关键词。",
      },
      {
        name: "get_backlinks_overview",
        title: "获取反向链接概览",
        description: "查看反向链接与引用域名统计。",
      },
      {
        name: "get_backlinks_profile",
        title: "获取反向链接明细",
        description: "分页获取链接级别的反向链接记录。",
      },
    ],
  },
  {
    label: "本地商家",
    tools: [
      {
        name: "search_local_businesses",
        title: "搜索本地商家",
        description: "查找指定坐标附近的本地商家。",
      },
      {
        name: "get_local_serp_results",
        title: "获取本地搜索结果",
        description: "获取一组 Google 地图或本地搜索结果。",
      },
      {
        name: "get_google_business_questions",
        title: "获取商家问答",
        description: "读取 Google 商家资料中的问答记录。",
      },
      {
        name: "get_business_profile",
        title: "获取商家资料",
        description:
          "查看 Google 商家资料的分类、评分、营业时间与认领状态。",
      },
      {
        name: "get_business_reviews",
        title: "获取商家评价",
        description:
          "收集 Google 评价，含商家回复与其他站点来源。",
      },
      {
        name: "get_business_updates",
        title: "获取商家动态",
        description: "查看 Google 商家资料的发布动态。",
      },
      {
        name: "list_business_categories",
        title: "获取商家分类列表",
        description: "查找有效的 Google 商家分类标识。",
      },
      {
        name: "get_local_rank_grid",
        title: "获取本地排名网格",
        description:
          "检查商家周边网格各点位的 Google 地图排名。",
      },
    ],
  },
  {
    label: "Search Console",
    tools: [
      {
        name: "get_search_console_performance",
        title: "获取 Search Console 数据",
        description:
          "读取 Search Console 的点击量、展示量、点击率与平均排名。",
      },
      {
        name: "inspect_urls",
        title: "检查 URL",
        description:
          "检查最多 10 个 URL 的收录状态、抓取与规范链接。",
      },
    ],
  },
  {
    label: "Google Analytics",
    tools: [
      {
        name: "get_google_analytics_organic_overview",
        title: "获取自然流量概览",
        description:
          "对比自然搜索的整体表现与上一周期。",
      },
      {
        name: "get_google_analytics_organic_landing_pages",
        title: "获取自然流量落地页",
        description:
          "按落地页查看自然搜索会话、互动、关键事件与收入。",
      },
      {
        name: "get_google_analytics_page_performance",
        title: "获取页面表现",
        description: "查看浏览量、用户数、互动时长与关键事件。",
      },
      {
        name: "get_google_analytics_key_events",
        title: "获取关键事件",
        description: "按事件或落地页查看关键事件结果。",
      },
      {
        name: "get_search_opportunities",
        title: "获取搜索机会",
        description:
          "结合 Search Console 的搜索需求与 Analytics 结果，找出优先优化的页面。",
      },
      {
        name: "get_google_analytics_traffic_acquisition",
        title: "获取流量来源",
        description:
          "通过会话结果对比渠道、来源/媒介或广告系列。",
      },
      {
        name: "get_google_analytics_measurement_health",
        title: "检查埋点健康度",
        description:
          "查看数据流、增强型测量、关键事件与自定义定义。",
      },
      {
        name: "get_google_analytics_ecommerce_performance",
        title: "获取电商表现",
        description:
          "查看商品漏斗或落地页的交易表现。",
      },
      {
        name: "get_google_analytics_site_search",
        title: "获取站内搜索",
        description: "查看已统计的站内搜索词与结果。",
      },
      {
        name: "get_google_analytics_audience_breakdown",
        title: "获取受众构成",
        description:
          "对比设备、国家或新老用户构成。",
      },
    ],
  },
];

export function AvailableTools() {
  return (
    <div className="grid gap-x-8 gap-y-8 md:grid-cols-2">
      {toolCategories.map((cat) => (
        <div key={cat.label}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-base-content/50">
            {cat.label}
          </h3>
          <ul className="mt-3 space-y-3">
            {cat.tools.map((tool) => (
              <li key={tool.name} className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-base-content">
                  {tool.title}
                </span>
                <p className="text-xs text-base-content/60 leading-relaxed">
                  {tool.description}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
