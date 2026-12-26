import { apiRequest, apiRequestRawText, healthUrlBase, stripUndefined, type ApiResult } from "./client";
import type {
  AccountInsightsData,
  AnalysisData,
  AnalysisParams,
  AuthSessionResponse,
  CreateModeBody,
  CreateTransactionBody,
  CreateTransactionResponse,
  DashboardData,
  DeleteTransactionResponse,
  ExportTransactionsParams,
  FirebaseExchangeBody,
  ForgotPasswordBody,
  FrequentNote,
  GroupedTransactionsData,
  HealthReadyData,
  ListModesParams,
  ListTransactionsParams,
  LoginBody,
  MessageResponse,
  MonthlySpendingInfo,
  RecalculateAllResponse,
  RecalculateModeResponse,
  RegisterBody,
  SyncBidirectionalBody,
  SyncBidirectionalResponse,
  SyncPullData,
  SyncPullParams,
  SyncPushBody,
  SyncPushResponse,
  Transaction,
  TransactionMode,
  TransferBody,
  TransferResponse,
  UpdateMeBody,
  UpdateModeBody,
  UpdateTransactionBody,
  UpdateTransactionResponse,
  UserProfile,
} from "./types";

export const api = {
  health: {
    ready: () =>
      apiRequest<HealthReadyData>("/health/ready", {
        auth: false,
        skipCache: true,
        baseUrl: healthUrlBase(),
      }),
  },

  auth: {
    register: (body: RegisterBody) =>
      apiRequest<AuthSessionResponse>("/auth/register", {
        method: "POST",
        auth: false,
        body: stripUndefined(body),
      }),
    login: (body: LoginBody) =>
      apiRequest<AuthSessionResponse>("/auth/login", {
        method: "POST",
        auth: false,
        body: stripUndefined(body),
      }),
    firebaseExchange: (body: FirebaseExchangeBody) =>
      apiRequest<AuthSessionResponse>("/auth/firebase-exchange", {
        method: "POST",
        auth: false,
        body: stripUndefined(body),
      }),
    forgotPassword: (body: ForgotPasswordBody) =>
      apiRequest<MessageResponse>("/auth/forgot-password", {
        method: "POST",
        auth: false,
        body: stripUndefined(body),
      }),
    logout: (refreshToken?: string) =>
      apiRequest<MessageResponse>("/auth/logout", {
        method: "POST",
        body: refreshToken ? { refreshToken } : {},
      }),
    logoutAll: () =>
      apiRequest<MessageResponse>("/auth/logout-all", {
        method: "POST",
      }),
    me: (options?: { skipCache?: boolean }) =>
      apiRequest<UserProfile>("/auth/me", {
        method: "GET",
        skipCache: options?.skipCache,
      }),
    updateMe: (body: UpdateMeBody) =>
      apiRequest<UserProfile>("/auth/me", {
        method: "PATCH",
        body: stripUndefined(body),
      }),
    deleteMe: () =>
      apiRequest<MessageResponse>("/auth/me", {
        method: "DELETE",
      }),
  },

  dashboard: {
    get: (
      params: { recentLimit?: number; accountPreviewLimit?: number; tzOffsetMinutes?: number } = {},
      options?: { skipCache?: boolean },
    ) =>
      apiRequest<DashboardData>("/dashboard", {
        method: "GET",
        query: params,
        skipCache: options?.skipCache,
      }),
  },

  modes: {
    list: (params: ListModesParams = {}, options?: { skipCache?: boolean }) =>
      apiRequest<TransactionMode[]>("/modes", {
        method: "GET",
        query: { ...params },
        skipCache: options?.skipCache,
      }),
    get: (id: string, params: { includeSpending?: boolean; tzOffsetMinutes?: number } = {}, options?: { skipCache?: boolean }) =>
      apiRequest<TransactionMode>(`/modes/${encodeURIComponent(id)}`, {
        method: "GET",
        query: params,
        skipCache: options?.skipCache,
      }),
    create: (body: CreateModeBody, idempotencyKey: string) =>
      apiRequest<TransactionMode>("/modes", {
        method: "POST",
        body: stripUndefined(body),
        idempotencyKey,
      }),
    update: (id: string, body: UpdateModeBody) =>
      apiRequest<TransactionMode>(`/modes/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: stripUndefined(body),
      }),
    delete: (id: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/modes/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    monthlySpending: (id: string, params: { year?: number; month?: number; tzOffsetMinutes?: number } = {}) =>
      apiRequest<{ modeId: string; modeName: string } & MonthlySpendingInfo>(
        `/modes/${encodeURIComponent(id)}/monthly-spending`,
        {
          method: "GET",
          query: params,
        },
      ),
    recalculate: (id: string) =>
      apiRequest<RecalculateModeResponse>(`/modes/${encodeURIComponent(id)}/recalculate`, {
        method: "POST",
      }),
    recalculateAll: () =>
      apiRequest<RecalculateAllResponse>("/modes/recalculate-all", {
        method: "POST",
      }),
  },

  transactions: {
    list: (params: ListTransactionsParams & { groupByDate?: false } = {}, options?: { skipCache?: boolean }): Promise<ApiResult<Transaction[]>> =>
      apiRequest<Transaction[]>("/transactions", {
        method: "GET",
        query: { ...params, groupByDate: false },
        skipCache: options?.skipCache,
      }),
    listGrouped: (params: Omit<ListTransactionsParams, "groupByDate"> = {}, options?: { skipCache?: boolean }): Promise<ApiResult<GroupedTransactionsData>> =>
      apiRequest<GroupedTransactionsData>("/transactions", {
        method: "GET",
        query: { ...params, groupByDate: true },
        skipCache: options?.skipCache,
      }),
    get: (id: string, options?: { skipCache?: boolean }) =>
      apiRequest<Transaction>(`/transactions/${encodeURIComponent(id)}`, {
        method: "GET",
        skipCache: options?.skipCache,
      }),
    create: (body: CreateTransactionBody, idempotencyKey: string) =>
      apiRequest<CreateTransactionResponse>("/transactions", {
        method: "POST",
        body: stripUndefined(body),
        idempotencyKey,
      }),
    update: (id: string, body: UpdateTransactionBody) =>
      apiRequest<UpdateTransactionResponse>(`/transactions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: stripUndefined(body),
      }),
    delete: (id: string) =>
      apiRequest<DeleteTransactionResponse>(`/transactions/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    transfer: (body: TransferBody, idempotencyKey: string) =>
      apiRequest<TransferResponse>("/transactions/transfer", {
        method: "POST",
        body: stripUndefined(body),
        idempotencyKey,
      }),
    frequentNotes: (params: { minCount?: number; limit?: number } = {}, options?: { skipCache?: boolean }) =>
      apiRequest<FrequentNote[]>("/transactions/frequent-notes", {
        method: "GET",
        query: params,
        skipCache: options?.skipCache,
      }),
  },

  analysis: {
    get: (params: AnalysisParams = {}, options?: { skipCache?: boolean }) =>
      apiRequest<AnalysisData>("/analysis", {
        method: "GET",
        query: { ...params },
        skipCache: options?.skipCache,
      }),
    accountInsights: (params: { tzOffsetMinutes?: number } = {}, options?: { skipCache?: boolean }) =>
      apiRequest<AccountInsightsData>("/analysis/account-insights", {
        method: "GET",
        query: params,
        skipCache: options?.skipCache,
      }),
  },

  sync: {
    pull: (params: SyncPullParams = {}) =>
      apiRequest<SyncPullData>("/sync/pull", {
        method: "GET",
        query: { ...params },
        skipCache: true,
      }),
    push: (body: SyncPushBody) =>
      apiRequest<SyncPushResponse>("/sync/push", {
        method: "POST",
        body: stripUndefined(body),
      }),
    bidirectional: (body: SyncBidirectionalBody = {}) =>
      apiRequest<SyncBidirectionalResponse>("/sync/bidirectional", {
        method: "POST",
        body: stripUndefined(body),
      }),
  },

  export: {
    transactions: async (params: ExportTransactionsParams = {}) => {
      const format = params.format ?? "csv";
      const result = await apiRequestRawText("/export/transactions", {
        query: { ...params, format },
      });
      const totalHeader = result.headers.get("X-Export-Total-Rows");
      return {
        format,
        content: result.text,
        mimeType: format === "csv" ? "text/csv" : "application/json",
        filename: `pocket-transactions-${new Date().toISOString().slice(0, 10)}.${format}`,
        totalRows: totalHeader ? Number(totalHeader) : null,
      };
    },
  },
};
