export type Platform = 'xiaohongshu' | 'douyin' | 'wechat' | 'channels';
export type Brand = 'hospital' | 'professor';
export type Sentiment = 'positive' | 'neutral' | 'negative' | 'unknown' | 'irrelevant' | 'pending';
export type ReviewStatus = '待关注' | '待核实' | '已核实' | '已处理';
export interface Assessment {
  id: string;
  kind: 'post' | 'comment';
  brand: Brand;
  sentiment: Sentiment;
  reason: string;
  evidence: string;
  target: string;
  mixed: boolean;
  medical: boolean;
  status: ReviewStatus;
  excluded: boolean;
  exclusionCode?: string;
  reviewMethod?: string;
  risk?: boolean;
  aiAnalyzed?: boolean;
  topic?: string;
}
export interface Post {
  id: string;
  platform: Platform;
  title: string;
  text: string;
  author: string;
  authorId: string;
  account: 'official' | 'external' | 'pending';
  url: string;
  publishedAt: string | null;
  promotion?: 'none' | 'suspected' | 'confirmed';
  titleSource?: 'source' | 'description' | 'missing';
  authorUnlisted?: boolean;
}
export interface Comment {
  id: string;
  postId: string;
  text: string;
  publishedAt: string | null;
  parentId: string | null;
  parentText: string | null;
  quoteId: string | null;
  quoteText: string | null;
}
export interface Snapshot {
  postId: string;
  batch: string;
  at: string;
  likes: number | null;
  comments: number | null;
}
export interface Tracking {
  postId: string;
  firstSeen: string;
  days: number;
  continuous: boolean;
}
export interface AlertRules {
  positiveLikes: number;
  positiveComments: number;
  positiveDailyLikes: number;
  negativeLikes: number;
  negativeComments: number;
  negativeDailyLikes: number;
  negativeCommentGrowth: number;
  medicalFeedback: boolean;
}
export interface Alert {
  id: string;
  assessment: Assessment;
  post: Post;
  text: string;
  reasons: string[];
  foundAt: string;
  type: 'positive' | 'negative';
}
export type AnalysisStatus = 'analyzed' | 'excluded' | 'failed' | 'unconfigured';
export interface AnalysisRecord {
  id: string;
  kind: 'post' | 'comment';
  targetId: string;
  status: AnalysisStatus;
  brand: Brand | 'unknown';
  valid: boolean;
  sentiment: Sentiment;
  reason: string;
  risk: boolean;
  topic?: string | null;
  fingerprint: string;
  model: string | null;
  updatedAt: string;
  thirdParty?: boolean | null;
  marketing?: boolean | null;
  evidence?: string;
}
export interface AnalysisSummary {
  configured: boolean;
  scanned: number;
  pending: number;
  analyzed: number;
  skipped: number;
  excluded: number;
  failed: number;
  reason?: string;
}
export interface AnalysisRequest {
  platform?: Platform;
  force?: boolean;
}
export interface ReputationDataset {
  asOf: string;
  posts: Post[];
  comments: Comment[];
  assessments: Assessment[];
  snapshots: Snapshot[];
  tracking: Tracking[];
  rules: AlertRules;
  importedAt: string | null;
  canManage: boolean;
  issues: string[];
  imports?: Partial<
    Record<Platform, { importedAt: string | null; report: Record<string, unknown> }>
  >;
  alertHistory?: Alert[];
  analysis?: AnalysisRecord[];
  aiStatus?: {
    configured: boolean;
    lastRunAt: string | null;
    lastSummary: AnalysisSummary | null;
  };
}
export type ReputationMutation =
  | { action: 'rules'; rules: AlertRules }
  | { action: 'status'; kind: 'post' | 'comment'; id: string; brand: Brand; status: ReviewStatus }
  | {
      action: 'classify';
      kind: 'post' | 'comment';
      id: string;
      brand: Brand;
      sentiment: Sentiment;
      reason?: string;
    }
  | { action: 'track'; postId: string; continuous: boolean };
