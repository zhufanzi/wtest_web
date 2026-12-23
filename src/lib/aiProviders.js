/**
 * 平台内置的 LLM 提供商列表（兜底）。
 *
 * 为什么需要：后端 /api/ai/llm-configs/providers 是权威来源（含默认 base_url），
 * 但该路由未部署或网络不通时返回为空，会导致「提供商无法选择」。
 * 组件用这份列表兜底，接口通了再用服务端数据覆盖。
 *
 * 放在 .js 而非组件内：纯数据便于单测（Node 无法直接加载 .jsx）。
 */
export const FALLBACK_PROVIDERS = [
  { id: 'deepseek', label: 'DeepSeek', base_url: 'https://api.deepseek.com/v1' },
  { id: 'openai', label: 'OpenAI', base_url: 'https://api.openai.com/v1' },
  { id: 'qwen', label: '通义千问', base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'kimi', label: 'KIMI', base_url: 'https://api.moonshot.cn/v1' },
  { id: 'zhipu', label: '智谱 AI', base_url: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'minimax', label: 'Minimax', base_url: 'https://api.minimax.chat/v1' },
  { id: 'custom', label: '自定义兼容接口', base_url: '' },
];
