import { env } from '../../config/environment.js';
import { ApiError } from '../../utils/ApiError.js';

let clientOverride = null;

class HttpAiServiceClient {
  isConfigured() {
    return Boolean(env.AI_SERVICE_URL && env.AI_INTERNAL_SERVICE_TOKEN);
  }

  async checkHealth() {
    if (!env.AI_SERVICE_URL) {
      return { reachable: false, status: 'pending_configuration' };
    }
    try {
      const response = await fetch(`${env.AI_SERVICE_URL.replace(/\/$/, '')}/internal/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) {
        return { reachable: false, status: 'unhealthy', httpStatus: response.status };
      }
      const data = await response.json();
      return { reachable: true, status: 'healthy', details: data };
    } catch (err) {
      return { reachable: false, status: 'unreachable', error: err.message };
    }
  }

  async processDocument(payload) {
    if (!this.isConfigured()) {
      throw new ApiError(
        503,
        'AI microservice URL or internal service token is not configured',
        'AI_SERVICE_NOT_CONFIGURED'
      );
    }

    const url = `${env.AI_SERVICE_URL.replace(/\/$/, '')}/internal/process-document`;

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Service-Token': env.AI_INTERNAL_SERVICE_TOKEN
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(env.AI_SERVICE_TIMEOUT_MS)
      });
    } catch (err) {
      if (err.name === 'TimeoutError' || err.name === 'AbortError') {
        throw new ApiError(504, 'AI processing request timed out', 'AI_SERVICE_TIMEOUT');
      }
      throw new ApiError(
        503,
        `AI microservice is unavailable: ${err.message}`,
        'AI_SERVICE_UNAVAILABLE'
      );
    }

    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (!response.ok) {
      const errCode = body?.error?.code || 'AI_PROCESSING_ERROR';
      const errMsg =
        body?.error?.message || `AI microservice returned HTTP ${response.status}`;
      throw new ApiError(response.status, errMsg, errCode, body?.error?.details || null);
    }

    return body;
  }

  /**
   * Optional non-authoritative validation commentary (never alters deterministic pass/fail).
   */
  async assistValidation(payload) {
    if (!this.isConfigured()) {
      return {
        available: false,
        status: 'NOT_CONFIGURED',
        summarySuggestion: '',
        findingSuggestions: []
      };
    }

    const url = `${env.AI_SERVICE_URL.replace(/\/$/, '')}/internal/assist-validation`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Service-Token': env.AI_INTERNAL_SERVICE_TOKEN
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) {
        return {
          available: false,
          status: `HTTP_${response.status}`,
          summarySuggestion: '',
          findingSuggestions: []
        };
      }
      const data = await response.json();
      return {
        available: true,
        status: 'PROVIDED',
        summarySuggestion: data?.summarySuggestion || '',
        findingSuggestions: data?.findingSuggestions || []
      };
    } catch {
      return {
        available: false,
        status: 'UNAVAILABLE',
        summarySuggestion: '',
        findingSuggestions: []
      };
    }
  }

  async _postInternalJson(path, payload, timeoutMs = 20000) {
    if (!this.isConfigured()) {
      return { available: false, status: 'AI_SERVICE_NOT_CONFIGURED', data: null };
    }
    const url = `${env.AI_SERVICE_URL.replace(/\/$/, '')}${path}`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Service-Token': env.AI_INTERNAL_SERVICE_TOKEN
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) {
        return { available: false, status: `HTTP_${response.status}`, data: null };
      }
      const data = await response.json();
      return { available: true, status: 'AVAILABLE', data };
    } catch {
      return { available: false, status: 'AI_SERVICE_UNAVAILABLE', data: null };
    }
  }

  async recommendHsCodes(payload) {
    return this._postInternalJson('/internal/recommend-hs-codes', payload);
  }

  async summarizeMarket(payload) {
    return this._postInternalJson('/internal/summarize-market', payload);
  }

  async queryExportAssistant(payload) {
    return this._postInternalJson('/internal/assistant-query', payload);
  }

  async classifyEmail(payload) {
    return this._postInternalJson('/internal/classify-email', payload);
  }
}

const defaultClient = new HttpAiServiceClient();

export function getAiServiceClient() {
  return clientOverride || defaultClient;
}

export function setAiServiceClientOverride(mockClient) {
  clientOverride = mockClient;
}

export function resetAiServiceClientOverride() {
  clientOverride = null;
}
