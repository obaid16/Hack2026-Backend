import { NextResponse } from 'next/server';
import {
  clearAuthCookies,
  createBackendTimeoutSignal,
  errorJsonResponse,
  getBackendBaseUrl,
  isBackendTimeoutError,
  isSecureRequest,
  readServerAuthCookies,
  refreshAccessTokens,
  setAuthCookies,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

async function handleProxy(request, context) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;
  const segments = context?.params?.path || [];
  if (!Array.isArray(segments) || segments.length === 0) {
    return errorJsonResponse(400, 'Missing proxy target path', 'INVALID_PROXY_PATH');
  }

  // Prevent path traversal out of /api/v1
  if (segments.some((seg) => seg === '..' || seg.includes('\\'))) {
    return errorJsonResponse(400, 'Invalid proxy path segment', 'INVALID_PROXY_PATH');
  }

  const targetPath = segments.join('/');
  const queryString = request.nextUrl.search || '';
  const targetUrl = `${getBackendBaseUrl()}/${targetPath}${queryString}`;

  let { accessToken, refreshToken, companyId: cookieCompanyId } = readServerAuthCookies();
  const headerCompanyId = request.headers.get('x-company-id');
  const activeCompanyId = headerCompanyId || cookieCompanyId;

  const method = request.method.toUpperCase();
  let bodyBuffer = null;
  if (method !== 'GET' && method !== 'HEAD') {
    const ab = await request.arrayBuffer();
    if (ab && ab.byteLength > 0) {
      bodyBuffer = Buffer.from(ab);
    }
  }

  const forwardRequest = async (token) => {
    const headers = new Headers();
    const incomingContentType = request.headers.get('content-type');
    if (incomingContentType) {
      headers.set('content-type', incomingContentType);
    }
    const incomingAccept = request.headers.get('accept');
    if (incomingAccept) {
      headers.set('accept', incomingAccept);
    }
    if (token) {
      headers.set('authorization', `Bearer ${token}`);
    }
    if (activeCompanyId) {
      headers.set('x-company-id', String(activeCompanyId));
    }

    const isLongOperation =
      Boolean(incomingContentType?.includes('multipart/form-data')) ||
      targetPath.includes('generate') ||
      targetPath.includes('process') ||
      targetPath.includes('validation') ||
      targetPath.includes('copilot');

    return fetch(targetUrl, {
      method,
      headers,
      ...(bodyBuffer ? { body: bodyBuffer } : {}),
      cache: 'no-store',
      signal: createBackendTimeoutSignal(isLongOperation ? 45000 : 25000),
    });
  };

  try {
    let refreshedTokens = null;

    if (!accessToken && refreshToken) {
      refreshedTokens = await refreshAccessTokens(refreshToken);
      if (refreshedTokens) {
        accessToken = refreshedTokens.accessToken;
        refreshToken = refreshedTokens.refreshToken;
      }
    }

    let backendRes = await forwardRequest(accessToken);

    if (
      backendRes.status === 401 &&
      refreshToken &&
      !targetPath.startsWith('auth/login') &&
      !targetPath.startsWith('auth/refresh')
    ) {
      refreshedTokens = await refreshAccessTokens(refreshToken);
      if (refreshedTokens) {
        accessToken = refreshedTokens.accessToken;
        refreshToken = refreshedTokens.refreshToken;
        backendRes = await forwardRequest(accessToken);
      }
    }

    const responseBuffer = await backendRes.arrayBuffer();
    const outHeaders = new Headers();

    const copyHeaders = [
      'content-type',
      'content-disposition',
      'cache-control',
      'x-request-id',
    ];
    for (const h of copyHeaders) {
      const val = backendRes.headers.get(h);
      if (val) outHeaders.set(h, val);
    }

    const response = new NextResponse(responseBuffer, {
      status: backendRes.status,
      headers: outHeaders,
    });

    if (refreshedTokens) {
      setAuthCookies(response, {
        accessToken: refreshedTokens.accessToken,
        refreshToken: refreshedTokens.refreshToken,
        secure: isSecureRequest(request),
      });
    } else if (backendRes.status === 401 && !targetPath.startsWith('auth/')) {
      // Clear stale cookies when session is definitively unauthorized after refresh attempt
      if (!refreshToken) {
        clearAuthCookies(response, isSecureRequest(request));
      }
    }

    return response;
  } catch (err) {
    if (isBackendTimeoutError(err)) {
      return errorJsonResponse(
        504,
        'Backend service timed out while responding. If hosted on a cold instance, wait a moment and retry.',
        'GATEWAY_TIMEOUT'
      );
    }
    return errorJsonResponse(502, err?.message || 'Backend service unavailable', 'BAD_GATEWAY');
  }
}

export async function GET(request, context) {
  return handleProxy(request, context);
}

export async function POST(request, context) {
  return handleProxy(request, context);
}

export async function PUT(request, context) {
  return handleProxy(request, context);
}

export async function PATCH(request, context) {
  return handleProxy(request, context);
}

export async function DELETE(request, context) {
  return handleProxy(request, context);
}
