import { env } from '../../config/environment.js';
import { logger } from '../../config/logger.js';
import { ApiError } from '../../utils/ApiError.js';

let clientOverride = null;

function sanitizeTargetOrigin(rawUrl) {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

function classifyNetworkFailure(err, timeoutMs) {
  const causeCode = err?.cause?.code || err?.code || null;
  const causeMessage = err?.cause?.message || err?.message || 'Unknown network failure';

  if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || causeCode === 'UND_ERR_CONNECT_TIMEOUT' || causeCode === 'UND_ERR_HEADERS_TIMEOUT') {
    return {
      category: 'TIMEOUT',
      statusCode: 504,
      errorCode: 'AI_SERVICE_TIMEOUT',
      causeCode,
      message: `AI microservice request timed out after ${timeoutMs}ms`
    };
  }

  if (causeCode === 'ERR_INVALID_URL' || err?.code === 'ERR_INVALID_URL' || /invalid url/i.test(causeMessage)) {
    return {
      category: 'INVALID_URL',
      statusCode: 503,
      errorCode: 'AI_SERVICE_INVALID_URL',
      causeCode: causeCode || 'ERR_INVALID_URL',
      message: 'AI microservice URL configuration is invalid'
    };
  }

  if (causeCode === 'ENOTFOUND' || causeCode === 'EAI_AGAIN') {
    return {
      category: 'DNS_FAILURE',
      statusCode: 503,
      errorCode: 'AI_SERVICE_DNS_ERROR',
      causeCode,
      message: `AI microservice host lookup failed (${causeCode})`
    };
  }

  return {
    category: 'CONNECTION_FAILURE',
    statusCode: 503,
    errorCode: 'AI_SERVICE_CONNECTION_ERROR',
    causeCode,
    message: causeCode
      ? `AI microservice unavailable (${causeCode})`
      : `AI microservice is unavailable: ${causeMessage}`
  };
}

export class HttpAiServiceClient {
  constructor({
    getBaseUrl = () => env.AI_SERVICE_URL,
    getToken = () => env.AI_INTERNAL_SERVICE_TOKEN,
    getTimeoutMs = () => env.AI_SERVICE_TIMEOUT_MS
  } = {}) {
    this._getBaseUrl = getBaseUrl;
    this._getToken = getToken;
    this._getTimeoutMs = getTimeoutMs;
  }

  isConfigured() {
    return Boolean(this._getBaseUrl() && this._getToken());
  }

  getConfigSummary() {
    return {
      enabled: env.AI_PROCESSING_ENABLED,
      configured: this.isConfigured(),
      tokenConfigured: Boolean(this._getToken()),
      targetOrigin: sanitizeTargetOrigin(this._getBaseUrl()),
      timeoutMs: this._getTimeoutMs()
    };
  }

  _buildUrl(path) {
    const base = (this._getBaseUrl() || '').trim().replace(/\/+$/, '');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${base}${normalizedPath}`;
  }

  async _requestJson(path, { method = 'POST', payload, timeoutMs = this._getTimeoutMs(), includeAuth = true } = {}) {
    const url = this._buildUrl(path);
    const targetOrigin = sanitizeTargetOrigin(url);

    let parsedUrl;
    try {
      parsedUrl = new URL(url);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        throw Object.assign(new Error('Unsupported protocol'), { code: 'ERR_INVALID_URL' });
      }
    } catch (urlErr) {
      const classified = classifyNetworkFailure(urlErr, timeoutMs);
      logger.error({ category: classified.category, path }, classified.message);
      throw new ApiError(classified.statusCode, classified.message, classified.errorCode);
    }

    const headers = {};
    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
    }
    const token = this._getToken();
    if (includeAuth && token) {
      headers['X-Internal-Service-Token'] = token;
    }

    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (err) {
      const classified = classifyNetworkFailure(err, timeoutMs);
      logger.warn(
        {
          category: classified.category,
          errorCode: classified.errorCode,
          causeCode: classified.causeCode,
          targetOrigin,
          path,
          timeoutMs
        },
        classified.message
      );
      throw new ApiError(classified.statusCode, classified.message, classified.errorCode, {
        category: classified.category,
        ...(classified.causeCode ? { causeCode: classified.causeCode } : {})
      });
    }

    const rawText = await response.text();
    let body = null;
    if (rawText) {
      try {
        body = JSON.parse(rawText);
      } catch {
        logger.warn(
          { category: 'INVALID_RESPONSE', httpStatus: response.status, targetOrigin, path },
          'AI microservice returned malformed JSON'
        );
        throw new ApiError(502, 'AI microservice returned an invalid JSON response', 'AI_SERVICE_INVALID_RESPONSE', {
          category: 'INVALID_RESPONSE',
          httpStatus: response.status
        });
      }
    } else if (response.ok) {
      throw new ApiError(502, 'AI microservice returned an empty response', 'AI_SERVICE_INVALID_RESPONSE', {
        category: 'INVALID_RESPONSE',
        httpStatus: response.status
      });
    }

    if (!response.ok) {
      const errCode = body?.error?.code || (response.status === 401 || response.status === 403 ? 'AI_AUTH_ERROR' : 'AI_PROCESSING_ERROR');
      const errMsg =
        body?.error?.message || `AI microservice returned HTTP ${response.status}`;
      logger.warn(
        { category: response.status === 401 || response.status === 403 ? 'AUTH_ERROR' : 'HTTP_ERROR', httpStatus: response.status, errCode, targetOrigin, path },
        errMsg
      );
      throw new ApiError(response.status, errMsg, errCode, body?.error?.details || null);
    }

    return body;
  }

  async checkHealth() {
    const baseUrl = this._getBaseUrl();
    if (!baseUrl) {
      return {
        reachable: false,
        status: 'pending_configuration',
        configured: false,
        tokenConfigured: Boolean(this._getToken()),
        targetOrigin: null,
        openaiEnabled: null,
        llmConfigured: null
      };
    }
    try {
      const data = await this._requestJson('/internal/health', {
        method: 'GET',
        timeoutMs: 5000,
        includeAuth: false
      });
      return {
        reachable: true,
        status: 'healthy',
        configured: this.isConfigured(),
        tokenConfigured: Boolean(this._getToken()),
        targetOrigin: sanitizeTargetOrigin(baseUrl),
        openaiEnabled: data?.openaiEnabled ?? data?.providers?.llm?.enabled ?? null,
        llmConfigured: data?.providers?.llm?.configured ?? null,
        details: data
      };
    } catch (err) {
      return {
        reachable: false,
        status: err.code === 'AI_SERVICE_TIMEOUT' ? 'timeout' : 'unreachable',
        category: err.details?.category || (err.code === 'AI_SERVICE_TIMEOUT' ? 'TIMEOUT' : 'CONNECTION_FAILURE'),
        errorCode: err.code || 'AI_SERVICE_UNAVAILABLE',
        configured: this.isConfigured(),
        tokenConfigured: Boolean(this._getToken()),
        targetOrigin: sanitizeTargetOrigin(baseUrl),
        openaiEnabled: null,
        llmConfigured: null,
        error: err.message
      };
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

    return this._requestJson('/internal/process-document', {
      method: 'POST',
      payload,
      timeoutMs: this._getTimeoutMs(),
      includeAuth: true
    });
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

    try {
      const data = await this._requestJson('/internal/assist-validation', {
        method: 'POST',
        payload,
        timeoutMs: 10000,
        includeAuth: true
      });
      return {
        available: true,
        status: 'PROVIDED',
        summarySuggestion: data?.summarySuggestion || '',
        findingSuggestions: data?.findingSuggestions || []
      };
    } catch (err) {
      return {
        available: false,
        status: err.code === 'AI_SERVICE_TIMEOUT' ? 'TIMEOUT' : err.statusCode ? `HTTP_${err.statusCode}` : 'UNAVAILABLE',
        summarySuggestion: '',
        findingSuggestions: []
      };
    }
  }

  async _postInternalJson(path, payload, timeoutMs = 20000) {
    if (!this.isConfigured()) {
      return { available: false, status: 'AI_SERVICE_NOT_CONFIGURED', data: null };
    }
    try {
      const data = await this._requestJson(path, {
        method: 'POST',
        payload,
        timeoutMs,
        includeAuth: true
      });
      return { available: true, status: 'AVAILABLE', data };
    } catch (err) {
      return {
        available: false,
        status: err.code || 'AI_SERVICE_UNAVAILABLE',
        category: err.details?.category || null,
        data: null
      };
    }
  }

  async recommendHsCodes(payload) {
    return this._postInternalJson('/internal/recommend-hs-codes', payload);
  }

  async suggestHsCodes(payload) {
    return this._postInternalJson('/internal/ai/hs-code/suggest', payload, 35000);
  }

  async checkCompliance(payload) {
    return this._postInternalJson('/internal/ai/compliance/check', payload, 35000);
  }

  async generateExportInsights(payload) {
    return this._postInternalJson('/internal/ai/insights', payload, 35000);
  }

  async summarizeMarket(payload) {
    return this._postInternalJson('/internal/summarize-market', payload);
  }

  async queryExportAssistant(payload) {
    const res = await this._postInternalJson('/internal/ai/chat', payload);
    if (!res.available && res.status === 'HTTP_404') {
      return this._postInternalJson('/internal/assistant-query', payload);
    }
    return res;
  }

  async analyzeDocuments(payload) {
    return this._postInternalJson('/internal/ai/documents/analyze', payload, 45000);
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
