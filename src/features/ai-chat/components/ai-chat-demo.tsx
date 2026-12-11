'use client';
import { useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '@/components/ui/message-scroller';
import { Message, MessageAvatar, MessageContent } from '@/components/ui/message';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
const transport = new DefaultChatTransport({
  api: '/api/ai-chat',
  fetch: async (input, init) => {
    const response = await fetch(input, init);
    if (!response.ok) {
      const value = await response.json().catch(() => ({ error: '模型服务暂不可用' }));
      throw new Error(value.error || '模型调用失败');
    }
    return response;
  }
});
export function AiChatDemo() {
  const [input, setInput] = useState('');
  const { messages, sendMessage, status, setMessages, stop, error } = useChat({ transport });
  const busy = status === 'submitted' || status === 'streaming';
  return (
    <div className='relative flex flex-1'>
      <div className='bg-card absolute inset-0 mx-auto flex w-full max-w-3xl flex-col overflow-hidden rounded-xl border'>
        <div className='flex shrink-0 items-center gap-2 border-b px-4 py-3'>
          <div className='bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg'>
            <Icons.sparkles className='size-4' />
          </div>
          <div>
            <p className='text-sm font-medium'>品牌部 AI 助手</p>
            <p className='text-muted-foreground text-xs'>使用管理员分配的模型 · 按业务额度调用</p>
          </div>
          <Badge variant='outline' className='ml-auto'>
            {
              { ready: '就绪', submitted: '正在连接', streaming: '正在回复', error: '调用失败' }[
                status
              ]
            }
          </Badge>
        </div>
        <MessageScrollerProvider defaultScrollPosition='end' scrollPreviousItemPeek={64}>
          <MessageScroller className='min-h-0 flex-1'>
            <MessageScrollerViewport>
              <MessageScrollerContent className='px-4 py-4'>
                {!messages.length && (
                  <div className='text-muted-foreground flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm'>
                    <Icons.sparkles className='size-8' />
                    <p>输入问题，开始与已配置的模型对话。</p>
                    <p>请勿输入患者隐私等敏感信息。</p>
                  </div>
                )}
                {messages.map((message) => (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={message.role === 'user'}
                  >
                    <Message align={message.role === 'user' ? 'end' : 'start'}>
                      <MessageAvatar
                        className={cn(
                          'size-8 self-start',
                          message.role === 'user'
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-primary/10 text-primary'
                        )}
                      >
                        {message.role === 'user' ? (
                          <Icons.user className='size-4' />
                        ) : (
                          <Icons.sparkles className='size-4' />
                        )}
                      </MessageAvatar>
                      <MessageContent>
                        {message.parts.map((part, i) =>
                          part.type === 'text' ? (
                            <Bubble
                              key={i}
                              variant={message.role === 'user' ? 'default' : 'muted'}
                              align={message.role === 'user' ? 'end' : 'start'}
                            >
                              <BubbleContent className='whitespace-pre-wrap'>
                                {part.text}
                              </BubbleContent>
                            </Bubble>
                          ) : null
                        )}
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ))}
                {status === 'submitted' && (
                  <p role='status' className='text-muted-foreground text-sm'>
                    正在连接模型…
                  </p>
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
        {error && (
          <p role='alert' className='text-destructive border-t px-4 py-2 text-sm'>
            {error.message}
          </p>
        )}
        <form
          className='shrink-0 space-y-3 border-t p-4'
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim() || busy) return;
            const text = input.trim();
            setInput('');
            void sendMessage({ text });
          }}
        >
          <Textarea
            aria-label='输入问题'
            placeholder='请输入问题…'
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={32000}
            disabled={busy}
            rows={3}
          />
          <div className='flex items-center justify-between gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={busy || !messages.length}
              onClick={() => setMessages([])}
            >
              新对话
            </Button>
            {busy ? (
              <Button type='button' variant='outline' onClick={() => void stop()}>
                停止生成
              </Button>
            ) : (
              <Button type='submit' disabled={!input.trim()}>
                <Icons.send className='size-4' />
                发送
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
