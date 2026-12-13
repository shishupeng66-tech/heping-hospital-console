import type {
  AnalysisRequest,
  AnalysisSummary,
  ReputationDataset,
  ReputationMutation
} from './types';
export async function fetchReputation(): Promise<ReputationDataset> {
  const response = await fetch('/api/reputation', { cache: 'no-store' });
  if (!response.ok) throw new Error('口碑样本读取失败，请确认登录状态');
  return response.json();
}
export async function patchReputation(value: ReputationMutation): Promise<void> {
  const response = await fetch('/api/reputation', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value)
  });
  if (!response.ok) throw new Error('保存失败，请确认管理员权限及输入范围');
}
export async function analyzeReputation(value: AnalysisRequest): Promise<AnalysisSummary> {
  const response = await fetch('/api/reputation/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value)
  });
  if (!response.ok) throw new Error('AI 分析失败，请确认管理员权限及模型配置');
  return response.json();
}
