// Exact TypeScript mirrors of daily-expense-manager-backend API_CONTRACT.md.

export type TransactionType = "in" | "out";
export type ThemePreference = "light" | "dark" | "system";
export type TransactionSort = "date_desc" | "date_asc" | "amount_desc" | "amount_asc";
export type AnalysisDuration = "weekly" | "rolling7" | "monthly" | "yearly" | "custom";
export type AnalysisGranularity = "day" | "week" | "month";
export type ExportFormat = "csv" | "json";
export type SpendingStatus = "ok" | "warning" | "exceeded" | "no_limit";

export interface ApiPagination {
  limit: number;
  count: number;
  hasMore: boolean;
  nextCursor?: string | null;
  totalCount?: number;
  offset?: number;
}

export interface TransactionSummary {
  totalIn: number;
  totalOut: number;
  net: number;
  inCount: number;
  outCount: number;
  totalCount: number;
}

export interface ApiMeta {
  pagination?: ApiPagination;
  summary?: TransactionSummary;
  exportedAt?: number;
  total?: number;
  chunkSize?: number;
}

export interface ApiErrorDetail {
  path: string;
  message: string;
  code: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
  requestId?: string;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: ApiErrorBody;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string | null;
  currency: string;
  themePreference: ThemePreference;
  createdAt: number;
  updatedAt: number;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: string;
}

export interface AuthSessionResponse {
  user: UserProfile;
  tokens: AuthTokens;
}

export interface RefreshResponse {
  tokens: AuthTokens;
}

export interface MessageResponse {
  message: string;
}

export interface MonthlySpendingInfo {
  year: number;
  month: number;
  spent: number;
  limit: number;
  remaining: number | null;
  percentUsed: number | null;
  status: SpendingStatus;
}

export interface TransactionMode {
  id: string;
  name: string;
  initialBalance: number;
  currentBalance: number;
  color: string;
  icon: string;
  createdAt: number;
  updatedAt: number;
  synced: boolean;
  spendLimit: number;
  isExcludedFromTotal: boolean;
  monthlySpending?: MonthlySpendingInfo;
}

export interface Transaction {
  id: string;
  modeId: string;
  amount: number;
  type: TransactionType;
  category: string | null;
  note: string | null;
  date: number;
  createdAt: number;
  updatedAt: number;
  synced: boolean;
  isExcluded: boolean;
  transferId: string | null;
  transferRole: "source" | "target" | null;
}

export interface DashboardTransaction extends Transaction {
  modeName: string | null;
  modeColor: string | null;
}

export interface SpendLimitAlert {
  type: "spend_limit_warning" | "spend_limit_exceeded";
  modeId: string;
  modeName: string;
  year: number;
  month: number;
  spent: number;
  limit: number;
  remaining: number;
  percentUsed: number;
  message: string;
}

export interface DashboardData {
  totalBalance: number;
  totalExcludedBalance: number;
  accountCount: number;
  monthlySummary: {
    income: number;
    expense: number;
    net: number;
    previousNet: number;
    previousExpense: number;
    deltaPercent: number;
    expenseDeltaPercent: number;
    transactionCount: number;
  };
  spendingInsight: {
    currentWeekExpense: number;
    previousWeekExpense: number;
    diff: number;
    percentChange: number;
    direction: "up" | "down" | "flat";
    message: string;
    progressPercent: number;
  };
  accounts: TransactionMode[];
  recentTransactions: DashboardTransaction[];
  alerts: SpendLimitAlert[];
  generatedAt: number;
}

export interface TransactionSection {
  date: string;
  dayIncome: number;
  dayExpense: number;
  net: number;
  items: Transaction[];
}

export interface GroupedTransactionsData {
  items: Transaction[];
  sections: TransactionSection[];
}

export interface CreateTransactionResponse {
  transaction: Transaction;
  updatedMode: TransactionMode;
  alerts: SpendLimitAlert[];
}

export interface UpdateTransactionResponse {
  transaction: Transaction;
  updatedModes: TransactionMode[];
  alerts: SpendLimitAlert[];
}

export interface DeleteTransactionResponse {
  deleted: Transaction;
  updatedMode: TransactionMode | null;
}

export interface TransferResponse {
  outgoing: Transaction;
  incoming: Transaction;
  sourceMode: TransactionMode;
  targetMode: TransactionMode;
}

export interface FrequentNote {
  note: string;
  count: number;
  lastUsedAt: number;
}

export interface RecalculateModeResponse {
  mode: TransactionMode;
  previousBalance: number;
  recalculatedBalance: number;
  corrected: boolean;
}

export interface RecalculateAllResultItem {
  modeId: string;
  modeName: string;
  previousBalance: number;
  recalculatedBalance: number;
  corrected: boolean;
}

export interface RecalculateAllResponse {
  checked: number;
  corrected: number;
  results: RecalculateAllResultItem[];
}

export interface AnalysisByMode {
  modeId: string;
  modeName: string;
  income: number;
  expense: number;
  balance: number;
  count: number;
  color: string;
  shareOfExpensePercent: number;
}

export interface AnalysisByDate {
  date: string;
  income: number;
  expense: number;
  net: number;
}

export interface AnalysisByCategory {
  category: string;
  income: number;
  expense: number;
  count: number;
  shareOfExpensePercent: number;
}

export interface AnalysisData {
  period: {
    durationType: AnalysisDuration;
    startDate: number;
    endDate: number;
    dayCount: number;
    granularity: AnalysisGranularity;
  };
  totalIncome: number;
  totalExpense: number;
  balance: number;
  transactionCount: number;
  averageDailyExpense: number;
  savingsRate: number;
  transactionsByMode: AnalysisByMode[];
  transactionsByDate: AnalysisByDate[];
  transactionsByCategory: AnalysisByCategory[];
}

export interface AccountInsightItem {
  modeId: string;
  modeName: string;
  color: string;
  icon: string;
  curSpend: number;
  prevSpend: number;
  diff: number;
  percentChange: number;
  shareOfCurrentSpendPercent: number;
  isTopAccount: boolean;
}

export interface AccountInsightsData {
  currentPeriod: { startDate: number; endDate: number };
  previousPeriod: { startDate: number; endDate: number };
  totalCurrentSpend: number;
  totalPreviousSpend: number;
  topAccountId: string | null;
  topAccountName: string | null;
  insights: AccountInsightItem[];
}

export interface HealthReadyData {
  status: "ready" | "degraded";
  store: "memory" | "firebase";
  database: "connected" | "unreachable";
  timestamp: number;
}

// Strict request body types (no extra keys allowed by backend Zod `.strict()`).

export interface RegisterBody {
  email: string;
  password: string;
  displayName?: string;
  currency?: string;
}

export interface LoginBody {
  email: string;
  password: string;
}

export interface ForgotPasswordBody {
  email: string;
}

export interface UpdateMeBody {
  displayName?: string | null;
  currency?: string;
  themePreference?: ThemePreference;
}

export interface CreateModeBody {
  id?: string;
  name: string;
  initialBalance: number;
  color?: string;
  icon?: string;
  spendLimit?: number;
  isExcludedFromTotal?: boolean;
}

export interface UpdateModeBody {
  name?: string;
  initialBalance?: number;
  currentBalance?: number;
  color?: string;
  icon?: string;
  spendLimit?: number;
  isExcludedFromTotal?: boolean;
  adjustBalanceForInitialDelta?: boolean;
}

export interface CreateTransactionBody {
  id?: string;
  modeId: string;
  amount: number;
  type: TransactionType;
  category?: string | null;
  note?: string | null;
  date?: number;
  isExcluded?: boolean;
  tzOffsetMinutes?: number;
}

export interface UpdateTransactionBody {
  modeId?: string;
  amount?: number;
  type?: TransactionType;
  category?: string | null;
  note?: string | null;
  date?: number;
  isExcluded?: boolean;
  tzOffsetMinutes?: number;
}

export interface TransferBody {
  sourceModeId: string;
  targetModeId: string;
  amount: number;
  note?: string | null;
  date?: number;
}

export interface BulkTransactionItem {
  id?: string;
  modeId: string;
  amount: number;
  type: TransactionType;
  category?: string | null;
  note?: string | null;
  date?: number;
  isExcluded?: boolean;
}

export interface ExportTransactionsParams {
  format?: ExportFormat;
  startDate?: number;
  endDate?: number;
  modeId?: string;
  type?: TransactionType;
  includeExcluded?: boolean;
}

export interface ListModesParams {
  search?: string;
  includeExcluded?: boolean;
  includeSpending?: boolean;
  tzOffsetMinutes?: number;
  offset?: number;
  limit?: number;
}

export interface ListTransactionsParams {
  modeId?: string;
  modeIds?: string;
  type?: TransactionType;
  category?: string;
  search?: string;
  startDate?: number;
  endDate?: number;
  includeExcluded?: boolean;
  sort?: TransactionSort;
  cursor?: string;
  limit?: number;
  groupByDate?: boolean;
  tzOffsetMinutes?: number;
}

export interface AnalysisParams {
  durationType?: AnalysisDuration;
  startDate?: number;
  endDate?: number;
  modeIds?: string;
  type?: TransactionType;
  category?: string;
  includeExcluded?: boolean;
  granularity?: AnalysisGranularity;
  fillGaps?: boolean;
  tzOffsetMinutes?: number;
}

// --- Firebase Auth Exchange ---

export interface FirebaseExchangeBody {
  idToken: string;
}

// --- Sync Endpoints ---

export interface SyncChunkInfo {
  limit: number;
  count: number;
  totalPending: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface SyncPullData {
  modes: TransactionMode[];
  transactions: Transaction[];
  deletedModeIds: string[];
  deletedTransactionIds: string[];
  chunk: SyncChunkInfo;
  serverTime: number;
}

export interface SyncPullParams {
  since?: number;
  cursor?: string;
  limit?: number;
}

export interface SyncPushModeItem {
  id: string;
  name: string;
  initialBalance: number;
  currentBalance: number;
  color: string;
  icon: string;
  createdAt: number;
  updatedAt?: number;
  spendLimit?: number;
  isExcludedFromTotal?: boolean;
}

export interface SyncPushTransactionItem {
  id: string;
  modeId: string;
  amount: number;
  type: TransactionType;
  category?: string | null;
  note?: string | null;
  date: number;
  createdAt: number;
  updatedAt: number;
  isExcluded?: boolean;
}

export interface SyncPushBody {
  modes?: SyncPushModeItem[];
  transactions?: SyncPushTransactionItem[];
  deletedModeIds?: string[];
  deletedTransactionIds?: string[];
  recalculateBalances?: boolean;
}

export interface SyncPushResponse {
  uploaded: number;
  syncedModeIds: string[];
  syncedTransactionIds: string[];
  deletedModesCount: number;
  deletedTransactionsCount: number;
  conflicts: unknown[];
  balancesRecalculated: boolean;
  serverTime: number;
}

export interface SyncBidirectionalBody extends SyncPushBody {
  since?: number;
  limit?: number;
}

export interface SyncBidirectionalResponse {
  uploaded: number;
  downloaded: number;
  push: SyncPushResponse;
  pull: SyncPullData;
  serverTime: number;
}
