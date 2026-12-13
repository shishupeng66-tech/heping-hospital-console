import 'server-only';
import { z } from 'zod';
import { localAuth } from '@/lib/auth';
import { getIdentity, AccessError } from '@/lib/auth/access';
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
    return { ...readDataset(db), canManage: user.role === 'admin' };
  } finally {
    db.close();
  }
}
export async function updateReputation(headers: Headers, input: unknown) {
  const { user } = await getIdentity(localAuth, headers);
  if (user.role !== 'admin') throw new AccessError(403, '仅管理员可修改预警规则及处理状态');
  const body = mutationSchema.parse(input);
  const db = openReputation();
  try {
    mutateDataset(db, body, user.id);
    return { ok: true };
  } finally {
    db.close();
  }
}
