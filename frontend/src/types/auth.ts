export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface ApiErrorPayload {
  error?: string;
  code?: string;
  details?: Array<{ field: string; message: string }>;
  requestId?: string;
}

export interface HealthResponse {
  status: string;
}

export interface AdminStatusResponse {
  status: string;
  phase: number;
  simulationEngine: string;
  actor: AuthUser | null;
}
