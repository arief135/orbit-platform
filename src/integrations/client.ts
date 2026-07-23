export interface IntegrationRequest {
  url: string;
  method: 'GET' | 'POST';
  timeout_ms?: number;
  body?: unknown;
}

/**
 * Outbound API calls made from flow steps (R-28). Implementations throw on any
 * failure — timeout, non-2xx, malformed JSON — and the engine routes the throw
 * to the flow's fallback branch (R-29).
 */
export interface IntegrationClient {
  call(request: IntegrationRequest): Promise<unknown>;
}

const DEFAULT_TIMEOUT_MS = 5000;

export class HttpIntegrationClient implements IntegrationClient {
  async call(request: IntegrationRequest): Promise<unknown> {
    const res = await fetch(request.url, {
      method: request.method,
      headers: request.body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: request.body !== undefined ? JSON.stringify(request.body) : undefined,
      signal: AbortSignal.timeout(request.timeout_ms ?? DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`integration returned ${res.status}`);
    return res.json();
  }
}
