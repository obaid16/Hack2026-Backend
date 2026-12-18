import { NextResponse } from 'next/server';
import {
  backendJsonRequest,
  clearAuthCookies,
  errorJsonResponse,
  isBackendTimeoutError,
  isSecureRequest,
  readServerAuthCookies,
  refreshAccessTokensDetailed,
  setAuthCookies,
} from '@/lib/serverAuth';

export const maxDuration = 30;

function unauthenticatedSessionResponse(request, { clearCookies = false } = {}) {
  const res = NextResponse.json({
    success: true,
    data: {
      authenticated: false,
      user: null,
      memberships: [],
      activeCompanyId: null,
      activeCompany: null,
      activeRole: null,
      permissions: [],
    },
  });
  if (clearCookies) {
    clearAuthCookies(res, isSecureRequest(request));
  }
  return res;
}

export async function GET(request) {
  let { accessToken, refreshToken, companyId } = readServerAuthCookies();
  let refreshedTokens = null;

  if (!accessToken && !refreshToken) {
    return unauthenticatedSessionResponse(request, { clearCookies: false });
  }

  if (!accessToken && refreshToken) {
    const refreshResult = await refreshAccessTokensDetailed(refreshToken);
    if (refreshResult.ok) {
      refreshedTokens = {
        accessToken: refreshResult.accessToken,
        refreshToken: refreshResult.refreshToken,
      };
      accessToken = refreshResult.accessToken;
      refreshToken = refreshResult.refreshToken;
    } else if (refreshResult.unauthorized) {
      return unauthenticatedSessionResponse(request, { clearCookies: true });
    } else {
      return errorJsonResponse(
        refreshResult.status >= 500 ? refreshResult.status : 503,
        'Authentication service temporarily unavailable. Please retry.',
        'AUTH_UPSTREAM_UNAVAILABLE'
      );
    }
  }

  if (!accessToken) {
    return unauthenticatedSessionResponse(request, { clearCookies: true });
  }

  let meRes;
  try {
    meRes = await backendJsonRequest('/auth/me', { accessToken });

    if (meRes.res.status === 401 && refreshToken) {
      const refreshResult = await refreshAccessTokensDetailed(refreshToken);
      if (refreshResult.ok) {
        refreshedTokens = {
          accessToken: refreshResult.accessToken,
          refreshToken: refreshResult.refreshToken,
        };
        accessToken = refreshResult.accessToken;
        refreshToken = refreshResult.refreshToken;
        meRes = await backendJsonRequest('/auth/me', { accessToken });
      } else if (!refreshResult.unauthorized) {
        return errorJsonResponse(
          refreshResult.status >= 500 ? refreshResult.status : 503,
          'Authentication service temporarily unavailable. Please retry.',
          'AUTH_UPSTREAM_UNAVAILABLE'
        );
      }
    }
  } catch (err) {
    return errorJsonResponse(
      isBackendTimeoutError(err) ? 504 : 502,
      'Authentication service temporarily unavailable. Please retry.',
      isBackendTimeoutError(err) ? 'GATEWAY_TIMEOUT' : 'AUTH_UPSTREAM_UNAVAILABLE'
    );
  }

  if (!meRes.res.ok) {
    if (meRes.res.status === 401 || meRes.res.status === 403) {
      return unauthenticatedSessionResponse(request, { clearCookies: true });
    }
    return errorJsonResponse(
      meRes.res.status >= 500 ? meRes.res.status : 502,
      'Authentication service returned a temporary upstream error.',
      'AUTH_UPSTREAM_UNAVAILABLE'
    );
  }

  const user = meRes.payload?.data?.user || null;
  const memberships = meRes.payload?.data?.memberships || [];
  const activeCompanyIds = memberships
    .filter((m) => m.status === 'ACTIVE' && m.companyId)
    .map((m) => String(m.companyId._id || m.companyId));

  let activeCompanyId = companyId;
  if (!activeCompanyId || !activeCompanyIds.includes(String(activeCompanyId))) {
    activeCompanyId = activeCompanyIds[0] || null;
  }

  let activeRole = null;
  let permissions = [];
  let activeCompany = null;

  if (activeCompanyId) {
    try {
      const companyRes = await backendJsonRequest(`/companies/${activeCompanyId}`, {
        accessToken,
        companyId: activeCompanyId,
      });
      if (companyRes.res.ok) {
        activeCompany = companyRes.payload?.data?.company || null;
        activeRole = companyRes.payload?.data?.membership?.role || null;
        permissions = companyRes.payload?.data?.membership?.permissions || [];
      }
    } catch {
      // Preserve session even if company enrichment temporarily times out
    }
  }

  const response = NextResponse.json({
    success: true,
    data: {
      authenticated: true,
      user,
      memberships,
      activeCompanyId,
      activeCompany,
      activeRole,
      permissions,
    },
  });

  if (refreshedTokens || (activeCompanyId && activeCompanyId !== companyId)) {
    setAuthCookies(response, {
      accessToken: refreshedTokens?.accessToken,
      refreshToken: refreshedTokens?.refreshToken,
      companyId: activeCompanyId,
      secure: isSecureRequest(request),
    });
  }

  return response;
}
