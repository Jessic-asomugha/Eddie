import {
  ApplicationPack,
  ApplicationPackResponse,
  CvParseDiff,
  JobFeedResponse,
  JobSearchResponse,
  MasterProfile,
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
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'BackendApiError';
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new BackendApiError(
      'Could not reach Eddie’s backend. Check that the API is running and try again.',
      0
    );
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new BackendApiError(
      body?.detail ?? `The backend request failed (${response.status}).`,
      response.status
    );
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

export function loadJobFeed(token: string): Promise<JobFeedResponse> {
  return request('/api/jobs/feed', {}, token);
}

export function generateApplicationPack(
  token: string,
  jobId: string,
  includeCoverLetter: boolean
): Promise<ApplicationPackResponse> {
  return request(
    `/api/jobs/${encodeURIComponent(jobId)}/pack`,
    {
      method: 'POST',
      body: JSON.stringify({ includeCoverLetter }),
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
  } catch {
    throw new BackendApiError(
      'Could not reach Eddie’s backend. Check that the API is running and try again.',
      0
    );
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new BackendApiError(
      body?.detail ?? `The PDF download failed (${response.status}).`,
      response.status
    );
  }
  return response.blob();
}
