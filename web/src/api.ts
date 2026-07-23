sap.ui.define([], function () {
  'use strict';

  class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
    }
  }

  /** Thin fetch wrapper over the Orbit management API; the key lives in localStorage. */
  class ApiClient {
    get key(): string | null {
      return window.localStorage.getItem('orbit_api_key');
    }

    set key(value: string | null) {
      if (value) window.localStorage.setItem('orbit_api_key', value);
      else window.localStorage.removeItem('orbit_api_key');
    }

    private async request(method: string, path: string, body?: unknown): Promise<any> {
      const res = await fetch(path, {
        method,
        headers: {
          authorization: `Bearer ${this.key ?? ''}`,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (res.status === 204) return null;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(data.error ?? res.statusText, res.status);
      return data;
    }

    me() {
      return this.request('GET', '/api/me');
    }

    listBots() {
      return this.request('GET', '/api/bots');
    }

    getBot(id: string) {
      return this.request('GET', `/api/bots/${id}`);
    }

    createBot(name: string, type: string) {
      return this.request('POST', '/api/bots', { name, type });
    }

    updateBot(id: string, patch: unknown) {
      return this.request('PATCH', `/api/bots/${id}`, patch);
    }

    deleteBot(id: string) {
      return this.request('DELETE', `/api/bots/${id}`);
    }

    publish(id: string) {
      return this.request('POST', `/api/bots/${id}/publish`);
    }

    rollback(id: string) {
      return this.request('POST', `/api/bots/${id}/rollback`, {});
    }

    versions(id: string) {
      return this.request('GET', `/api/bots/${id}/versions`);
    }

    bindings(id: string) {
      return this.request('GET', `/api/bots/${id}/channels`);
    }

    bind(id: string, channel: string, credentials: Record<string, string>) {
      return this.request('PUT', `/api/bots/${id}/channels/${channel}`, { credentials });
    }

    sandboxSend(botId: string, sender: string, message: { text?: string; button_id?: string }) {
      return this.request('POST', `/api/sandbox/${botId}/messages`, { sender, ...message });
    }

    analytics(botId: string, view: 'summary' | 'dropoff' | 'unmatched') {
      return this.request('GET', `/api/analytics/${botId}/${view}`);
    }

    handoffs() {
      return this.request('GET', '/api/handoffs');
    }

    handoff(id: string) {
      return this.request('GET', `/api/handoffs/${id}`);
    }

    handoffReply(id: string, text: string) {
      return this.request('POST', `/api/handoffs/${id}/reply`, { text });
    }

    handoffReturn(id: string) {
      return this.request('POST', `/api/handoffs/${id}/return`);
    }
  }

  return ApiClient;
});
