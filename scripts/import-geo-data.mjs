// Deterministic local import only: no model, browser, gateway, SQL or external requests.
import { parseArgs } from 'node:util';
import { importGeo } from '../src/lib/geo-import/store.ts';
try {
  const { values } = parseArgs({ options: {
    input: { type: 'string', multiple: true }, 'data-dir': { type: 'string' },
    'source-root': { type: 'string' }, 'dry-run': { type: 'boolean' }, apply: { type: 'boolean' }, help: { type: 'boolean' }
  }, strict: true, allowPositionals: false });
  if (values.help) {
    console.log(JSON.stringify({ usage: 'bun run geo:import -- --input FILE [--input FILE] --data-dir DIR --source-root DIR (--dry-run | --apply)', network: false, modelCalls: false }));
  } else {
    if (!values.input?.length || !values['data-dir'] || !values['source-root'] || !!values['dry-run'] === !!values.apply) throw Object.assign(new Error('需要input、data-dir、source-root及一个明确模式'), { code: 'INVALID_ARGUMENTS' });
    const result = importGeo({ inputs: values.input, dataDir: values['data-dir'], sourceRoot: values['source-root'], apply: !!values.apply });
    console.log(JSON.stringify(result));
  }
} catch (error) {
  const known = ['ENOENT', 'EACCES', 'EPERM', 'ENOTDIR', 'ENOSPC', 'EISDIR'];
  const code = error.code || 'IMPORT_FAILED';
  console.log(JSON.stringify({ ok: false, code, errors: [known.includes(code) ? '本地文件不存在、不可访问或无法写入；请检查路径和权限' : error.message], written: false }));
  process.exitCode = 1;
}
