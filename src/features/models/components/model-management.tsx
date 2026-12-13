'use client';
import { useState } from 'react';
import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAppForm } from '@/lib/form';
import PageContainer from '@/components/layout/page-container';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from '@/components/ui/dialog';
import { modelQueries, modelMutations } from '../api/queries';
import type { Provider, PublicPolicy, ModelOverview } from '../api/types';
const money = (units: number) => `$${(units / 500000).toFixed(6)}`;
const modelModules = ['ai-chat', 'connection-test', 'reputation-analysis'] as const;
const moduleNames: Record<(typeof modelModules)[number], string> = {
  'ai-chat': 'AI 对话',
  'connection-test': '连接测试',
  'reputation-analysis': '口碑模型分析'
};
type Editor =
  | { kind: 'pricing' }
  | { kind: 'provider'; provider?: Provider }
  | { kind: 'policy'; policy?: PublicPolicy; module: (typeof modelModules)[number] };
export function ModelManagement() {
  const [page, setPage] = useState(1);
  const { data } = useSuspenseQuery(modelQueries.list(page));
  const [editor, setEditor] = useState<Editor | null>(null);
  const client = useQueryClient();
  const mutation = useMutation({
    ...modelMutations.update(),
    onSuccess: (result) => {
      toast.success(result.text || '操作完成');
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => client.invalidateQueries({ queryKey: modelQueries.all() })
  });
  const act = (action: string, value?: unknown) => mutation.mutate({ action, value });
  return (
    <PageContainer
      pageTitle='模型管理'
      pageDescription='品牌部内部模型网关 · 密钥仅在服务端保存'
      pageHeaderAction={
        <div className='flex gap-2'>
          <Button
            variant='outline'
            disabled={!data.ready}
            onClick={() => setEditor({ kind: 'pricing' })}
          >
            模型计费
          </Button>
          <Button disabled={!data.ready} onClick={() => setEditor({ kind: 'provider' })}>
            添加供应商
          </Button>
        </div>
      }
    >
      {!data.ready && (
        <div role='alert' className='bg-muted mb-4 rounded-lg border p-4 text-sm'>
          {data.error}。网关初始化完成后点击刷新。
          <Button
            variant='outline'
            size='sm'
            className='ml-3'
            onClick={() => void client.invalidateQueries({ queryKey: modelQueries.all() })}
          >
            刷新
          </Button>
        </div>
      )}
      <div className='mb-6 grid gap-4 md:grid-cols-3'>
        {[
          ['累计计费与预占', money(data.billing.quota)],
          ['已确认 Token', data.billing.tokens.toLocaleString('zh-CN')],
          ['调用记录数', String(data.billing.requests)]
        ].map(([title, value]) => (
          <Card key={title}>
            <CardHeader>
              <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent className='text-2xl font-semibold'>{value}</CardContent>
          </Card>
        ))}
      </div>
      <p className='text-muted-foreground mb-4 text-sm'>
        金额为网关配置倍率下的美元计费，不等同供应商最终账单。超时、中断或日志尚未到达时保留预占；点击「核对账单」后按网关消费日志结算。默认模型：
        {data.defaultModel || '未设置'}（新业务配置默认选用，已配置业务保持自己的模型）。
      </p>
      <Card className='mb-6'>
        <CardHeader>
          <CardTitle>模型供应商</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>供应商 / 地址</TableHead>
                <TableHead>已配置模型</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.channels.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <p className='font-medium'>{p.name}</p>
                    <p className='text-muted-foreground text-xs'>{p.base_url}</p>
                  </TableCell>
                  <TableCell>
                    <div className='flex flex-wrap gap-2'>
                      {p.models.split(',').map((m) => (
                        <Button
                          key={m}
                          size='sm'
                          variant={data.defaultModel === m ? 'secondary' : 'outline'}
                          disabled={mutation.isPending || p.status !== 1}
                          onClick={() => act('default', m)}
                          title='设为新业务配置的默认模型'
                        >
                          {m}
                          {data.defaultModel === m ? ' · 默认' : ''}
                        </Button>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.status === 1 ? 'outline' : 'secondary'}>
                      {p.status === 1 ? '已启用' : '已停用'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className='flex flex-wrap gap-2'>
                      <Button
                        size='sm'
                        variant='outline'
                        onClick={() => setEditor({ kind: 'provider', provider: p })}
                      >
                        编辑模型与密钥
                      </Button>
                      <Button
                        size='sm'
                        variant='outline'
                        disabled={mutation.isPending}
                        onClick={() => act('status', { id: p.id, enabled: p.status !== 1 })}
                      >
                        {p.status === 1 ? '停用' : '启用'}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!data.channels.length && (
                <TableRow>
                  <TableCell colSpan={4} className='py-8 text-center'>
                    尚未配置供应商。先添加 DeepSeek，再为业务分配模型。
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card className='mb-6'>
        <CardHeader>
          <CardTitle>业务模型与调用限制</CardTitle>
        </CardHeader>
        <CardContent>
          <div className='grid gap-4 md:grid-cols-2'>
            {modelModules.map((module) => {
              const policy = data.policies.find((p) => p.module === module);
              return (
                <div key={module} className='rounded-lg border p-4'>
                  <p className='mb-2 font-medium'>
                    {moduleNames[module]}{' '}
                    <Badge variant='outline'>{policy?.enabled ? '已启用' : '未启用'}</Badge>
                  </p>
                  {policy ? (
                    <p className='text-muted-foreground mb-3 text-sm'>
                      {policy.model} · 已计费与预占 {money(policy.spent)} / 总额度{' '}
                      {money(policy.budget)}
                      <br />
                      网关剩余额度 {money(policy.gatewayRemaining)}
                      <br />
                      输入上限 {policy.maxInput} · 输出上限 {policy.maxOutput} · 并发{' '}
                      {policy.concurrency} · 每分钟 {policy.rpm} 次 · 超时 {policy.timeout} 秒 ·
                      重试 0 次
                    </p>
                  ) : (
                    <p className='text-muted-foreground mb-3 text-sm'>
                      使用独立、有限额度且限制模型的网关凭证。
                    </p>
                  )}
                  <Button
                    variant='outline'
                    disabled={!data.ready || !data.channels.length}
                    onClick={() => setEditor({ kind: 'policy', module, policy })}
                  >
                    配置{moduleNames[module]}
                  </Button>
                  {module === 'connection-test' && (
                    <Button
                      className='ml-2'
                      disabled={!policy?.enabled || mutation.isPending}
                      onClick={() => act('test')}
                    >
                      测试模型连接
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          <p className='text-muted-foreground mt-4 text-xs'>
            总额度为该业务的累计上限，保存配置不会清空已用额度。修改配置时暂停受理新调用。模型列表只保留需要启用的模型；移除模型后，已有业务调用会立即被拒绝。
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle>调用日志与费用</CardTitle>
          <Button
            variant='outline'
            disabled={!data.ready || mutation.isPending}
            onClick={() => act('reconcile')}
          >
            核对账单
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                {[
                  '时间 / 请求',
                  '员工',
                  '来源',
                  '模型',
                  '输入 / 输出 Token',
                  '计费或预占',
                  '状态'
                ].map((x) => (
                  <TableHead key={x}>{x}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell>
                    {new Date(log.started).toLocaleString('zh-CN')}
                    <p
                      className='text-muted-foreground max-w-40 truncate text-xs'
                      title={log.gateway_id || log.id}
                    >
                      {log.gateway_id || log.id}
                    </p>
                  </TableCell>
                  <TableCell>{log.employee}</TableCell>
                  <TableCell>{log.source}</TableCell>
                  <TableCell>{log.model}</TableCell>
                  <TableCell>
                    {log.input_tokens ?? '待确认'} / {log.output_tokens ?? '待确认'}
                  </TableCell>
                  <TableCell>{money(log.charged)}</TableCell>
                  <TableCell>
                    {{
                      success: '成功',
                      error: '失败',
                      aborted: '已中断',
                      interrupted: '服务中断',
                      running: '进行中',
                      rejected: '已拒绝'
                    }[log.status] || log.status}
                  </TableCell>
                </TableRow>
              ))}
              {!data.logs.length && (
                <TableRow>
                  <TableCell colSpan={7} className='py-8 text-center'>
                    暂无调用记录
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <div className='mt-4 flex justify-end gap-2'>
            <Button variant='outline' disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <Button
              variant='outline'
              disabled={page * 30 >= data.total}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        </CardContent>
      </Card>
      <Dialog
        open={!!editor}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        <DialogContent className='max-h-[85vh] overflow-y-auto sm:max-w-xl'>
          {editor?.kind === 'pricing' ? (
            <PricingForm prices={data.prices} onDone={() => setEditor(null)} />
          ) : editor?.kind === 'provider' ? (
            <ProviderForm provider={editor.provider} onDone={() => setEditor(null)} />
          ) : editor?.kind === 'policy' ? (
            <PolicyForm
              editor={editor}
              channels={data.channels}
              defaultModel={data.defaultModel}
              onDone={() => setEditor(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
function ProviderForm({ provider, onDone }: { provider?: Provider; onDone: () => void }) {
  const [error, setError] = useState('');
  const client = useQueryClient();
  const mutation = useMutation(modelMutations.update());
  const discover = useMutation(modelMutations.update());
  const form = useAppForm({
    defaultValues: {
      name: provider?.name || 'DeepSeek',
      type: String(provider?.type || 43),
      base_url: provider?.base_url || 'https://api.deepseek.com',
      key: '',
      models: provider?.models || 'deepseek-flash'
    },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        await mutation.mutateAsync({
          action: 'provider',
          value: {
            ...value,
            id: provider?.id,
            type: Number(value.type),
            key: value.key || undefined,
            models: value.models
              .split(/[,，\n]/)
              .map((s) => s.trim())
              .filter(Boolean)
          }
        });
        await client.invalidateQueries({ queryKey: modelQueries.all() });
        toast.success('供应商已保存');
        onDone();
      } catch (e) {
        setError(e instanceof Error ? e.message : '保存失败');
      }
    }
  });
  return (
    <>
      <DialogHeader>
        <DialogTitle>{provider ? '编辑供应商' : '添加供应商'}</DialogTitle>
        <DialogDescription>
          密钥提交后不可回读；编辑时留空保留原密钥。模型列表支持逗号分隔，移除即可停用该渠道中的模型。
        </DialogDescription>
      </DialogHeader>
      <form
        className='space-y-4'
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name='name' children={(f) => <f.TextField label='供应商名称' required />} />
        <form.AppField
          name='type'
          children={(f) => (
            <f.SelectField
              label='接口类型'
              options={[
                { value: '43', label: 'DeepSeek' },
                { value: '1', label: 'OpenAI 兼容接口' }
              ]}
            />
          )}
        />
        <form.AppField
          name='base_url'
          children={(f) => (
            <f.TextField
              label='Base URL'
              description='供应商官方 HTTPS 地址，例如 https://api.deepseek.com'
              required
            />
          )}
        />
        <form.AppField
          name='key'
          children={(f) => (
            <f.TextField
              label={provider ? '新 API Key（留空保留）' : 'API Key'}
              type='password'
              autoComplete='new-password'
              required={!provider}
            />
          )}
        />
        <form.AppField
          name='models'
          children={(f) => <f.TextField label='启用的模型列表' required />}
        />
        {provider && (
          <Button
            type='button'
            variant='outline'
            disabled={discover.isPending}
            onClick={async () => {
              setError('');
              try {
                const result = await discover.mutateAsync({
                  action: 'discover',
                  value: provider.id
                });
                form.setFieldValue('models', result.models?.join(',') || '');
              } catch (e) {
                setError(e instanceof Error ? e.message : '获取失败，可手动输入');
              }
            }}
          >
            从供应商获取模型列表
          </Button>
        )}
        {error && (
          <p role='alert' className='text-destructive text-sm'>
            {error}
          </p>
        )}
        <div className='flex justify-end gap-2'>
          <Button type='button' variant='outline' onClick={onDone}>
            取消
          </Button>
          <form.AppForm>
            <form.SubmitButton>保存供应商</form.SubmitButton>
          </form.AppForm>
        </div>
      </form>
    </>
  );
}
function PolicyForm({
  editor,
  channels,
  defaultModel,
  onDone
}: {
  editor: Extract<Editor, { kind: 'policy' }>;
  channels: Provider[];
  defaultModel: string;
  onDone: () => void;
}) {
  const p = editor.policy;
  const [error, setError] = useState('');
  const client = useQueryClient();
  const mutation = useMutation(modelMutations.update());
  const form = useAppForm({
    defaultValues: {
      channelId: String(p?.channelId || channels[0]?.id || ''),
      model: p?.model || defaultModel || channels[0]?.models.split(',')[0] || 'deepseek-flash',
      enabled: p?.enabled === false ? 'false' : 'true',
      budget: String((p?.budget ?? 500000) / 500000),
      maxInput: String(p?.maxInput ?? 8000),
      maxOutput: String(
        p?.maxOutput ??
          (editor.module === 'connection-test'
            ? 64
            : editor.module === 'reputation-analysis'
              ? 4096
              : 1024)
      ),
      concurrency: String(p?.concurrency ?? 1),
      timeout: String(p?.timeout ?? 60),
      rpm: String(p?.rpm ?? 10)
    },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        const numbers = Object.fromEntries(
          ['channelId', 'maxInput', 'maxOutput', 'concurrency', 'timeout', 'rpm'].map((key) => [
            key,
            Number(value[key as keyof typeof value])
          ])
        );
        await mutation.mutateAsync({
          action: 'policy',
          value: {
            ...value,
            ...numbers,
            module: editor.module,
            label: moduleNames[editor.module],
            budget: Math.round(Number(value.budget) * 500000),
            enabled: value.enabled === 'true'
          }
        });
        await client.invalidateQueries({ queryKey: modelQueries.all() });
        toast.success('业务模型配置已保存');
        onDone();
      } catch (e) {
        setError(e instanceof Error ? e.message : '保存失败');
      }
    }
  });
  return (
    <>
      <DialogHeader>
        <DialogTitle>配置{moduleNames[editor.module]}</DialogTitle>
        <DialogDescription>
          每个业务使用独立凭证。额度是累计上限，以美元计；耗尽后拒绝新的请求。
        </DialogDescription>
      </DialogHeader>
      <form
        className='space-y-4'
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField
          name='channelId'
          children={(f) => (
            <f.SelectField
              label='模型供应商'
              options={channels.map((c) => ({ value: String(c.id), label: c.name }))}
            />
          )}
        />
        <form.AppField name='model' children={(f) => <f.TextField label='模型名称' required />} />
        <form.AppField
          name='enabled'
          children={(f) => (
            <f.SelectField
              label='调用状态'
              options={[
                { value: 'true', label: '启用' },
                { value: 'false', label: '停用' }
              ]}
            />
          )}
        />
        <div className='grid grid-cols-2 gap-4'>
          <form.AppField
            name='budget'
            children={(f) => (
              <f.TextField label='累计额度（美元）' type='number' step='0.000002' required />
            )}
          />
          <form.AppField
            name='maxInput'
            children={(f) => (
              <f.TextField label='最大输入 Token（保守估算）' type='number' required />
            )}
          />
          <form.AppField
            name='maxOutput'
            children={(f) => <f.TextField label='最大输出 Token' type='number' required />}
          />
          <form.AppField
            name='concurrency'
            children={(f) => <f.TextField label='并发上限（1–4）' type='number' required />}
          />
          <form.AppField
            name='timeout'
            children={(f) => <f.TextField label='请求超时（5–90 秒）' type='number' required />}
          />
          <form.AppField
            name='rpm'
            children={(f) => <f.TextField label='每分钟调用次数' type='number' required />}
          />
        </div>
        {error && (
          <p role='alert' className='text-destructive text-sm'>
            {error}
          </p>
        )}
        <div className='flex justify-end gap-2'>
          <Button type='button' variant='outline' onClick={onDone}>
            取消
          </Button>
          <form.AppForm>
            <form.SubmitButton>保存业务配置</form.SubmitButton>
          </form.AppForm>
        </div>
      </form>
    </>
  );
}

function PricingForm({ onDone, prices }: { onDone: () => void; prices: ModelOverview['prices'] }) {
  const [error, setError] = useState('');
  const client = useQueryClient();
  const mutation = useMutation(modelMutations.update());
  const form = useAppForm({
    defaultValues: { model: 'deepseek-flash', input: 0.3, output: 1.2, cache: 0.006 },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        await mutation.mutateAsync({
          action: 'pricing',
          value: {
            model: value.model,
            input: Number(value.input),
            output: Number(value.output),
            cache: Number(value.cache)
          }
        });
        await client.invalidateQueries({ queryKey: modelQueries.all() });
        toast.success('网关计费单价已保存');
        onDone();
      } catch (e) {
        setError(e instanceof Error ? e.message : '保存失败');
      }
    }
  });
  return (
    <>
      <DialogHeader>
        <DialogTitle>模型计费</DialogTitle>
        <DialogDescription>
          配置 New API 官方计费倍率，单位为美元 / 百万 Token。默认值为 DeepSeek Flash
          高峰单价的保守标准；实际供应商费用可能更低。改价不会清空已有用量。
        </DialogDescription>
      </DialogHeader>
      <form
        className='space-y-4'
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField
          name='model'
          children={(f) => <f.TextField label='计费模型名称' required />}
        />
        <Button
          type='button'
          variant='outline'
          onClick={() => {
            const price = prices[form.state.values.model];
            if (!price) {
              setError('该模型尚未配置单价，请手动输入');
              return;
            }
            setError('');
            form.setFieldValue('input', price.input);
            form.setFieldValue('output', price.output);
            form.setFieldValue('cache', price.cache);
          }}
        >
          读取当前网关单价
        </Button>
        <form.AppField
          name='input'
          children={(f) => (
            <f.TextField
              label='输入单价（缓存未命中）'
              type='number'
              step='any'
              min='0.000001'
              required
            />
          )}
        />
        <form.AppField
          name='output'
          children={(f) => (
            <f.TextField label='输出单价' type='number' step='any' min='0.000001' required />
          )}
        />
        <form.AppField
          name='cache'
          children={(f) => (
            <f.TextField
              label='输入单价（缓存命中）'
              type='number'
              step='any'
              min='0.000001'
              required
            />
          )}
        />
        {error && (
          <p role='alert' className='text-destructive text-sm'>
            {error}
          </p>
        )}
        <div className='flex justify-end gap-2'>
          <Button variant='outline' type='button' onClick={onDone}>
            取消
          </Button>
          <form.AppForm>
            <form.SubmitButton>保存计费单价</form.SubmitButton>
          </form.AppForm>
        </div>
      </form>
    </>
  );
}
