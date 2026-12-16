/** Shared identity metadata. Collection channels are never inferred from vendor names. */
export const AI_MODELS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    provider: 'DeepSeek',
    icon: 'deepseek',
    color: true,
    pattern: /deepseek/i
  },
  {
    id: 'doubao',
    name: '豆包',
    provider: 'ByteDance',
    icon: 'doubao',
    color: true,
    pattern: /doubao|豆包|seed-/i
  },
  {
    id: 'qwen',
    name: '千问',
    provider: 'Alibaba',
    icon: 'qwen',
    color: true,
    pattern: /qwen|qianwen|千问|通义/i
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    provider: 'OpenAI',
    icon: 'openai',
    color: false,
    pattern: /chatgpt|openai|^gpt-|^o[134](?:-|$)/i
  },
  {
    id: 'yuanbao',
    name: '腾讯元宝',
    provider: 'Tencent',
    icon: 'yuanbao',
    color: true,
    pattern: /yuanbao|元宝/i
  },
  {
    id: 'hunyuan',
    name: '腾讯混元',
    provider: 'Tencent',
    icon: 'hunyuan',
    color: true,
    pattern: /hunyuan|混元|^hy4(?:-|$)/i
  },
  {
    id: 'xiaohongshu',
    name: '小红书点点',
    provider: 'Xiaohongshu',
    icon: 'xiaohongshu',
    color: false,
    pattern: /xiaohongshu|小红书|点点/i
  },
  {
    id: 'gemini',
    name: 'Gemini',
    provider: 'Google',
    icon: 'gemini',
    color: true,
    pattern: /gemini/i
  },
  {
    id: 'claude',
    name: 'Claude',
    provider: 'Anthropic',
    icon: 'claude',
    color: true,
    pattern: /claude/i
  },
  {
    id: 'kimi',
    name: 'Kimi',
    provider: 'Moonshot',
    icon: 'kimi',
    color: true,
    pattern: /kimi|moonshot/i
  },
  {
    id: 'glm',
    name: '智谱 GLM',
    provider: 'Zhipu',
    icon: 'zhipu',
    color: true,
    pattern: /zhipu|智谱|glm/i
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    provider: 'MiniMax',
    icon: 'minimax',
    color: true,
    pattern: /minimax/i
  }
] as const;
export type AIModelDefinition = (typeof AI_MODELS)[number];
export function resolveAIModel(model: string): AIModelDefinition | undefined {
  // Match the actual model, never just its provider (Tencent ≠ Yuanbao).
  return AI_MODELS.find((entry) => entry.id === model || entry.pattern.test(model));
}
export interface AIModelIdentity {
  provider: string;
  family: string;
  version: string | null;
  channel: string;
}
