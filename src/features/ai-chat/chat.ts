import { createChat } from '@shadcn/helpers/ai-sdk';
import type { UIMessage } from 'ai';

type Tools = {
  getRevenue: {
    input: { period: string };
    output: {
      period: string;
      revenue: number;
      changePct: number;
      topDriver: string;
    };
  };
};

/** The message shape for this demo (typed tools, no data parts). */
export type DemoUIMessage = UIMessage<unknown, Record<string, never>, Tools>;

/**
 * A scripted AI conversation. It streams through the real `useChat` lifecycle
 * via `transport()` — no model, API route, network request, or API key. The
 * script shows off reasoning, a tool call, and streamed text across two turns.
 */
export const demoChat = createChat<DemoUIMessage>()
  .user('上个月的收入表现如何？接下来应该重点关注什么？')
  .sleep(500)
  .assistant(({ writer }) => {
    writer.reasoning('用户希望了解上月收入趋势并获得建议。我会先查询指标，再根据数据给出建议。');
    writer
      .tool('getRevenue', {
        title: '正在获取收入指标',
        input: { period: 'last-month' }
      })
      .sleep(900)
      .output({
        period: 'last-month',
        revenue: 1250,
        changePct: 12.5,
        topDriver: '回访客户'
      });
    writer.text('上个月收入为 1,250 美元，环比增长 12.5%，呈明显上升趋势。');
    writer.text('增长主要来自回访客户。');
  })
  .user('好的，接下来应该把精力放在哪里？')
  .sleep(500)
  .assistant(({ writer }) => {
    writer.reasoning('收入和留存表现良好，薄弱环节是获客。我会建议采取具体、易执行的措施。');
    writer.text(
      '目前增长主要依靠回访客户，建议重点改善新客获取，本期新增客户约下降 20%。可以尝试老带新激励或小规模定向推广，改善客户来源结构。'
    );
  });

/** Empty initial transcript — the demo streams as the user presses Send. */
export const initialMessages = demoChat.get(0);

/** Local transport that streams the scripted responses through `useChat`. */
export const chatTransport = demoChat.transport({ delayMs: 30 });
