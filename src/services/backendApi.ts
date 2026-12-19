import {
  ApplicationPack,
  ApplicationPackResponse,
  CvParseDiff,
  JobFeedResponse,
  JobSearchResponse,
  MasterProfile,
  PackRequestOptions,
  WorkPreferences,
} from '../types/eddie';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

export interface Workspace {
  profile: MasterProfile;
  preferences: WorkPreferences;
}

interface TokenResponse {
  access_token: string;
  token_type: 'bearer';
}

export class BackendApiError extends Error {
  constructor(
    readonly detail: string,
    readonly status: number
  ) {
    super(
      status > 0 ? `${detail} (error ${status})` : `${detail} (no response)`
    );
    this.name = 'BackendApiError';
  }
}

function describeDetail(detail: unknown, status: number): string {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) =>
        item && typeof item === 'object' && 'msg' in item ? String(item.msg) : ''
      )
      .filter(Boolean);
    if (messages.length > 0) return messages.join('; ');
  }
  return `The backend request failed (${status}).`;
}

async function failedResponse(
  method: string,
  path: string,
  response: Response
): Promise<BackendApiError> {
  const body = (await response.json().catch(() => null)) as
    | { detail?: unknown }
    | null;
  const detail = describeDetail(body?.detail, response.status);
  console.error(`Eddie API ${method} ${path} failed: ${response.status}`, detail);
  return new BackendApiError(detail, response.status);
}

function unreachable(method: string, path: string, error: unknown): BackendApiError {
  console.error(`Eddie API ${method} ${path} could not reach the backend`, error);
  return new BackendApiError(
    'Could not reach Eddie’s backend. Check that the API is running and try again.',
    0
  );
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (error) {
    throw unreachable(method, path, error);
  }

  if (!response.ok) {
    throw await failedResponse(method, path, response);
  }
  return (await response.json()) as T;
}

export function createAccount(
  fullName: string,
  email: string,
  password: string
): Promise<TokenResponse> {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ full_name: fullName, email, password }),
  });
}

export function signIn(email: string, password: string): Promise<TokenResponse> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function loadWorkspace(token: string): Promise<Workspace> {
  return request('/api/workspace', {}, token);
}

export function saveWorkspace(
  token: string,
  workspace: Workspace
): Promise<Workspace> {
  return request(
    '/api/workspace',
    { method: 'PUT', body: JSON.stringify(workspace) },
    token
  );
}

export function parseCv(token: string, file: File): Promise<CvParseDiff> {
  const formData = new FormData();
  formData.append('file', file);
  return request('/api/cv/parse', { method: 'POST', body: formData }, token);
}

export function searchJobs(token: string): Promise<JobSearchResponse> {
  return request('/api/jobs/search', { method: 'POST' }, token);
}

export function scoreJobs(token: string): Promise<JobFeedResponse> {
  return request('/api/jobs/score', { method: 'POST' }, token);
}

export function rescoreJobs(token: string): Promise<JobFeedResponse> {
  return request('/api/jobs/rescore', { method: 'POST' }, token);
}

export function loadJobFeed(token: string): Promise<JobFeedResponse> {
  return request('/api/jobs/feed', {}, token);
}

export function generateApplicationPack(
  token: string,
  jobId: string,
  options: PackRequestOptions
): Promise<ApplicationPackResponse> {
  return request(
    `/api/jobs/${encodeURIComponent(jobId)}/pack`,
    {
      method: 'POST',
      body: JSON.stringify({
        includeCoverLetter: options.includeCoverLetter ?? false,
        regenerate: options.regenerate ?? false,
      }),
    },
    token
  );
}

export function saveApplicationPack(
  token: string,
  jobId: string,
  pack: ApplicationPack
): Promise<ApplicationPackResponse> {
  return request(
    `/api/jobs/${encodeURIComponent(jobId)}/pack`,
    { method: 'PUT', body: JSON.stringify(pack) },
    token
  );
}

export async function downloadPackPdf(
  token: string,
  path: string
): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    throw unreachable('GET', path, error);
  }
  if (!response.ok) {
    throw await failedResponse('GET', path, response);
  }
  return response.blob();
}
