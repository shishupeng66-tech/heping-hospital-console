import 'server-only';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { localAuth } from '@/lib/auth';
import { getIdentity } from '@/lib/auth/access';
import type { BrandDataset } from './types';
export async function getBrandDataset(headers: Headers): Promise<BrandDataset> {
  await getIdentity(localAuth, headers);
  const root = resolve(
    /* turbopackIgnore: true */ process.env.BRAND_DATA_DIR || 'data/brand-influence'
  );
  try {
    const value = JSON.parse(await readFile(join(root, 'normalized.json'), 'utf8')) as BrandDataset;
    if (value.version !== 1 || !Array.isArray(value.samples)) throw new Error('品牌样本格式不兼容');
    // Keep the server-side import ledger and private evidence locations out of the DTO.
    return {
      version: value.version,
      importedAt: value.importedAt,
      fingerprint: value.fingerprint,
      targets: value.targets,
      platforms: value.platforms,
      samples: value.samples,
      limitations: value.limitations
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      const { targets, platforms } = await import('@/lib/brand-influence/config');
      return {
        version: 1,
        importedAt: '',
        fingerprint: '',
        targets: targets.map(({ id, name, keyword, question }) => ({
          id,
          name,
          keyword,
          question
        })),
        platforms: [...platforms],
        samples: [],
        limitations: ['本地真实样本尚未导入；请在服务器运行 bun run brand:import。']
      };
    }
    throw error;
  }
}
