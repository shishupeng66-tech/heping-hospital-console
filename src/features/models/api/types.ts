export interface Provider {
  id: number;
  name: string;
  type: number;
  status: number;
  models: string;
  base_url: string;
}
export interface PolicyInput {
  module: 'ai-chat' | 'connection-test' | 'reputation-analysis';
  label: string;
  channelId: number;
  model: string;
  enabled: boolean;
  budget: number;
  maxInput: number;
  maxOutput: number;
  concurrency: number;
  timeout: number;
  rpm: number;
}
export interface PublicPolicy extends PolicyInput {
  spent: number;
  gatewayRemaining: number;
}
export interface ModelAudit {
  id: string;
  employee: string;
  module: string;
  source: string;
  model: string;
  status: string;
  started: number;
  ended: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  reserved: number;
  charged: number;
  gateway_id: string | null;
}
export interface ModelOverview {
  ready: boolean;
  error?: string;
  channels: Provider[];
  policies: PublicPolicy[];
  defaultModel: string;
  prices: Record<string, { input: number; output: number; cache: number }>;
  logs: ModelAudit[];
  total: number;
  billing: { quota: number; tokens: number; requests: number };
}
