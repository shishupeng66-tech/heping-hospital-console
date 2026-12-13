import 'server-only';
import { z } from 'zod';
import { localAuth } from '@/lib/auth';
import { getIdentity, getAdministrator, AccessError } from '@/lib/auth/access';
import { modelStore } from '@/lib/models/store';
import { analyzeReputation as runAnalysis } from '@/lib/reputation/ai';
import { openReputation, readDataset, mutateDataset } from '@/lib/reputation/store';
const limit = z.number().int().min(1).max(100000000);
export const mutationSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('rules'),
      rules: z
        .object({
          positiveLikes: limit,
          positiveComments: limit,
          positiveDailyLikes: limit,
          negativeLikes: limit,
          negativeComments: limit,
          negativeDailyLikes: limit,
          negativeCommentGrowth: limit,
          medicalFeedback: z.boolean()
        })
        .strict()
    })
    .strict(),
  z
    .object({
      action: z.literal('status'),
      kind: z.enum(['post', 'comment']),
      id: z.string().min(1).max(100),
      brand: z.enum(['hospital', 'professor']),
      status: z.enum(['待关注', '待核实', '已核实', '已处理'])
    })
    .strict(),
  z
    .object({
      action: z.literal('classify'),
      kind: z.enum(['post', 'comment']),
      id: z.string().min(1).max(100),
      brand: z.enum(['hospital', 'professor']),
      sentiment: z.enum(['positive', 'neutral', 'negative', 'unknown']),
      reason: z.string().trim().min(1).max(400).optional()
    })
    .strict(),
  z
    .object({
      action: z.literal('track'),
      postId: z.string().min(1).max(100),
      continuous: z.boolean()
    })
    .strict()
]);
export async function getReputation(headers: Headers) {
  const { user } = await getIdentity(localAuth, headers);
  const db = openReputation();
  try {
    const data = readDataset(db);
    let configured = false;
    try {
      configured = modelStore().getPolicy('reputation-analysis').enabled;
    } catch {
      configured = false;
    }
    return {
      ...data,
      canManage: user.role === 'admin',
      aiStatus: {
        configured,
        lastRunAt: data.aiStatus?.lastRunAt ?? null,
        lastSummary: data.aiStatus?.lastSummary ?? null
      }
    };
  } finally {
    db.close();
  }
}
export async function updateReputation(headers: Headers, input: unknown) {
  const { user } = await getIdentity(localAuth, headers);
  if (user.role !== 'admin') throw new AccessError(403, '仅管理员可修改分类、规则及处理状态');
  const body = mutationSchema.parse(input);
  const db = openReputation();
  try {
    mutateDataset(db, body, user.id);
    return { ok: true };
  } finally {
    db.close();
  }
}
export async function analyzeReputationData(headers: Headers, input: unknown) {
  const { user } = await getAdministrator(localAuth, headers);
  const body = z
    .object({
      platform: z.enum(['xiaohongshu', 'douyin', 'wechat', 'channels']).optional(),
      force: z.boolean().optional()
    })
    .strict()
    .parse(input ?? {});
  return runAnalysis(body, user.id);
}
