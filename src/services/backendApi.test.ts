import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError, loadWorkspace } from './backendApi';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('backend API errors', () => {
  it('shows the status with the backend message and logs the failure', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: 'JSearch rejected the API key.' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    const error = await loadWorkspace('token').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(BackendApiError);
    expect((error as BackendApiError).status).toBe(502);
    expect((error as BackendApiError).message).toBe('JSearch rejected the API key. (error 502)');
    expect(consoleError).toHaveBeenCalledWith(
      'Eddie API GET /api/workspace failed: 502',
      'JSearch rejected the API key.'
    );
  });

  it('reads FastAPI validation errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: [{ msg: 'Field required' }] }), { status: 422 })
      )
    );
    await expect(loadWorkspace('token')).rejects.toThrow('Field required (error 422)');
  });

  it('logs and explains when the backend cannot be reached', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(loadWorkspace('token')).rejects.toThrow(/no response/);
    expect(consoleError).toHaveBeenCalled();
  });
});
