import type { Conversation } from './types';

export const initialConversations: Conversation[] = [
  {
    id: 'billing-issue',
    name: 'Alex from Support',
    title: '账单问题 #4821',
    status: 'online',
    unread: 2,
    initials: 'AS',
    messages: [
      {
        id: 'billing-1',
        sender: 'contact',
        author: 'Alex',
        text: '你好，我发现本月专业版套餐重复扣费，已经为重复款项发起退款。',
        timestamp: '10:02'
      },
      {
        id: 'billing-2',
        sender: 'user',
        author: '你',
        text: '谢谢提醒，退款大概需要多久？',
        timestamp: '10:05'
      },
      {
        id: 'billing-3',
        sender: 'contact',
        author: 'Alex',
        text: '通常需要 3–5 个工作日，具体以银行处理为准。预计 24 小时内会显示待入账记录，还有其他需要帮助的吗？',
        timestamp: '10:08'
      }
    ],
    quickReplies: ['太好了，谢谢！', '可以提供退款凭证吗？', '我还想了解一下升级方案。'],
    autoReplies: [
      '不客气！为补偿此次不便，下一账期还将享受九折优惠。',
      '可以，退款确认已发送至登记邮箱。',
      '当然，我可以为你介绍可选套餐。'
    ]
  },
  {
    id: 'api-integration',
    name: 'Priya from Engineering',
    title: '接口接入帮助',
    status: 'online',
    unread: 0,
    initials: 'PE',
    messages: [
      {
        id: 'api-1',
        sender: 'user',
        author: '你',
        text: '调用 /api/products 接口时收到 429 限流错误，但每分钟只有大约 50 次请求。',
        timestamp: '09:15'
      },
      {
        id: 'api-2',
        sender: 'contact',
        author: 'Priya',
        text: '当前接口密钥属于入门套餐，每分钟限制 30 次请求。成长套餐支持每分钟 200 次，是否需要升级？',
        timestamp: '09:18'
      },
      {
        id: 'api-3',
        sender: 'user',
        author: '你',
        text: '需要，谢谢。另外，如何根据 Retry-After 响应头进行重试？',
        timestamp: '09:22'
      },
      {
        id: 'api-4',
        sender: 'contact',
        author: 'Priya',
        text: '在配置中启用 autoRetry: true，SDK 就能自动处理。我会发你一段代码示例。',
        timestamp: '09:25'
      }
    ],
    quickReplies: ['那就太好了。', '也请发我限流说明文档。', '回调接口也出现了超时。'],
    autoReplies: [
      '代码示例：在客户端配置中添加 autoRetry: true 和 maxRetries: 3。',
      '已发送限流指南，其中也包含突发请求限制的说明。',
      '我来检查回调日志，请提供正在使用的接口地址。'
    ]
  },
  {
    id: 'account-access',
    name: 'Jordan from Security',
    title: '账号访问问题',
    status: 'offline',
    unread: 1,
    initials: 'JS',
    messages: [
      {
        id: 'access-1',
        sender: 'contact',
        author: 'Jordan',
        text: '我们检测到来自圣保罗陌生设备的登录尝试，是你本人操作吗？相关会话已暂时锁定。',
        timestamp: '昨天'
      },
      {
        id: 'access-2',
        sender: 'user',
        author: '你',
        text: '不是我，我在纽约。请撤销该会话，并为账号启用双重验证。',
        timestamp: '昨天'
      }
    ],
    quickReplies: [
      '还可以查看当前所有活跃会话吗？',
      '也请帮我重置密码。',
      '该会话是否访问过任何数据？'
    ],
    autoReplies: [
      '除当前会话外的其他会话均已撤销，并已启用双重验证。设置二维码将通过邮件发送。',
      '已处理，你将很快收到密码重置链接，请使用独立密码。',
      '没有数据被访问，该会话在发起接口调用前已被阻止。'
    ]
  }
];
