import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openModelStore, type ModelPolicy } from '../src/lib/models/store.ts';
const policy: ModelPolicy = {
  module: 'ai-chat',
  label: 'AI 对话',
  model: 'deepseek-chat',
  channelId: 1,
  enabled: true,
  tokenId: 1,
  credential: 'test-encrypted',
  budget: 1200,
  maxInput: 8000,
  maxOutput: 100,
  concurrency: 1,
  timeout: 5,
  rpm: 10
};
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'heping-model-unit-'));
  const path = join(dir, 'models.sqlite');
  const store = openModelStore(path);
  store.save(policy);
  return {
    store,
    path,
    cleanup: () => {
      store.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
test('额度在服务端预占，耗尽后实际阻止请求且重启不恢复', () => {
  const t = setup();
  try {
    const first = t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 3);
    t.store.finish(first.id, 'success', 100, 100);
    assert.equal(t.store.spent('ai-chat'), 632);
    assert.throws(
      () => t.store.reserve('ai-chat', '002', 'test', 'deepseek-chat', 100, 3),
      /额度不足/
    );
    const reopened = openModelStore(t.path);
    assert.deepEqual(reopened.getPolicy('ai-chat'), policy);
    assert.throws(
      () => reopened.reserve('ai-chat', '002', 'test', 'deepseek-chat', 100, 3),
      /额度不足/
    );
    reopened.db.close();
  } finally {
    t.cleanup();
  }
});
test('并发请求不能超过限制，修改配置时拒绝受理', () => {
  const t = setup();
  try {
    const first = t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 1);
    assert.throws(
      () => t.store.reserve('ai-chat', '002', 'test', 'deepseek-chat', 100, 1),
      /其他请求/
    );
    assert.throws(() => t.store.acquireAdmin(), /等待当前/);
    t.store.finish(first.id, 'error');
    t.store.acquireAdmin();
    assert.throws(
      () => t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 1),
      /更新中/
    );
    t.store.releaseAdmin();
  } finally {
    t.cleanup();
  }
});
test('停用、超长输入、频率和配置竞争均由服务端拒绝', () => {
  const t = setup();
  try {
    t.store.save({ ...policy, enabled: false });
    assert.throws(() => t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 1), /停用/);
    t.store.save({ ...policy, rpm: 1 });
    assert.throws(
      () => t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 9000, 1),
      /过长/
    );
    assert.throws(
      () => t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 1, policy),
      /刚刚更新/
    );
    const r = t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 1);
    t.store.finish(r.id, 'success');
    assert.throws(
      () => t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 1),
      /过于频繁/
    );
  } finally {
    t.cleanup();
  }
});
test('日志未确认或服务中断时不退回预占，官方消费记录可结算', () => {
  const t = setup();
  try {
    const r = t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 3);
    t.store.db.prepare('UPDATE model_audit SET lease_until=? WHERE id=?').run(Date.now() - 1, r.id);
    assert.equal(t.store.logs()[0].status, 'interrupted');
    assert.equal(t.store.spent('ai-chat'), 632);
    t.store.reconcile(r.id, 60);
    assert.equal(t.store.spent('ai-chat'), 60);
    t.store.reconcile(r.id, -1);
    assert.equal(t.store.spent('ai-chat'), 60);
    t.store.save({ ...policy, budget: 50 });
    assert.throws(
      () => t.store.reserve('ai-chat', '001', 'test', 'deepseek-chat', 100, 1),
      /额度不足/
    );
  } finally {
    t.cleanup();
  }
});
