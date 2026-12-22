import type {
  AdminStatusResponse,
  ApiErrorPayload,
  AuthResponse,
  AuthUser,
  HealthResponse
} from '../types/auth';
import type {
  AskMatchResponse,
  BallItem,
  ChatHistoryResponse,
  ChatMessageItem,
  InningsSummaryItem,
  LeaderboardResponse,
  MatchScorecard,
  MatchSummary,
  MyPredictionsResponse,
  PredictionBucket,
  PredictionItem,
  PredictionWindowInfo,
  SimulateResponse
} from '../types/match';

function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && import.meta.env.PROD) {
    // Same-origin production default (single Node.js server serves SPA + /api + /ws)
    return window.location.origin;
  }
  return 'http://localhost:4000';
}

const API_BASE_URL = resolveApiBaseUrl();

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly details?: Array<{ field: string; message: string }>;

  constructor(
    status: number,
    message: string,
    code?: string,
    details?: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError(
      0,
      'Unable to reach the Krikbuzz Live server. Verify the backend is running.',
      'NETWORK_ERROR'
    );
  }

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errPayload = (payload ?? {}) as ApiErrorPayload;
    throw new ApiError(
      response.status,
      errPayload.error || `Request failed with status ${response.status}`,
      errPayload.code,
      errPayload.details
    );
  }

  return payload as T;
}

export const api = {
  baseUrl: API_BASE_URL,

  getHealth: () => request<HealthResponse>('/api/health'),

  signup: (input: { name: string; email: string; password: string }) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  login: (input: { email: string; password: string }) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  me: (token: string) =>
    request<{ user: AuthUser }>('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` }
    }),

  adminStatus: (token: string) =>
    request<AdminStatusResponse>('/api/admin/status', {
      headers: { Authorization: `Bearer ${token}` }
    }),

  getMatches: () => request<{ matches: MatchSummary[] }>('/api/matches'),

  getBalls: (matchId: string, since = 0) =>
    request<{ balls: BallItem[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${encodeURIComponent(String(since))}`
    ),

  getScorecard: (matchId: string) =>
    request<MatchScorecard>(`/api/matches/${encodeURIComponent(matchId)}/scorecard`),

  simulateDelivery: (matchId: string, token: string) =>
    request<SimulateResponse>(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }),

  getPredictionWindow: (matchId: string) =>
    request<{ window: PredictionWindowInfo }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/window`
    ),

  placePrediction: (
    matchId: string,
    token: string,
    input: { innings: number; over: number; bucket: PredictionBucket; expectedCycleNumber?: number }
  ) =>
    request<{ prediction: PredictionItem; window: PredictionWindowInfo }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input)
      }
    ),

  getMyPredictions: (matchId: string, token: string) =>
    request<MyPredictionsResponse>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    ),

  getLeaderboard: (matchId: string, scope: 'all' | 'current' = 'all') =>
    request<LeaderboardResponse>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard?cycle=${scope}`
    ),

  getChatHistory: (matchId: string, limit = 50, before?: string) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (before) qs.set('before', before);
    return request<ChatHistoryResponse>(
      `/api/matches/${encodeURIComponent(matchId)}/chat?${qs.toString()}`
    );
  },

  sendChatMessage: (matchId: string, token: string, text: string) =>
    request<{ message: ChatMessageItem }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text })
      }
    ),

  askMatch: (matchId: string, question: string) =>
    request<AskMatchResponse>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question })
    }),

  getSummaries: (matchId: string) =>
    request<{ summaries: InningsSummaryItem[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/summaries`
    )
};
