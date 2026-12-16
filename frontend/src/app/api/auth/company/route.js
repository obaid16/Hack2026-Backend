import { NextResponse } from 'next/server';
import {
  backendJsonRequest,
  errorJsonResponse,
  isSecureRequest,
  readServerAuthCookies,
  refreshAccessTokens,
  setAuthCookies,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

export async function POST(request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;
  try {
    const body = await request.json();
    const companyId = body?.companyId ? String(body.companyId) : null;
    if (!companyId) {
      return errorJsonResponse(400, 'companyId is required', 'VALIDATION_ERROR');
    }

    let { accessToken, refreshToken } = readServerAuthCookies();
    if (!accessToken && refreshToken) {
      const refreshed = await refreshAccessTokens(refreshToken);
      if (refreshed) {
        accessToken = refreshed.accessToken;
        refreshToken = refreshed.refreshToken;
      }
    }

    if (!accessToken) {
      return errorJsonResponse(401, 'Authentication required', 'UNAUTHORIZED');
    }

    let companyRes = await backendJsonRequest(`/companies/${companyId}`, {
      accessToken,
      companyId,
    });

    if (companyRes.res.status === 401 && refreshToken) {
      const refreshed = await refreshAccessTokens(refreshToken);
      if (refreshed) {
        accessToken = refreshed.accessToken;
        refreshToken = refreshed.refreshToken;
        companyRes = await backendJsonRequest(`/companies/${companyId}`, {
          accessToken,
          companyId,
        });
      }
    }

    if (!companyRes.res.ok) {
      return NextResponse.json(
        companyRes.payload || {
          success: false,
          error: { code: 'COMPANY_SWITCH_FAILED', message: 'Unable to access company' },
        },
        { status: companyRes.res.status }
      );
    }

    const response = NextResponse.json({
      success: true,
      data: {
        activeCompanyId: companyId,
        company: companyRes.payload?.data?.company || null,
        activeRole: companyRes.payload?.data?.membership?.role || null,
        permissions: companyRes.payload?.data?.membership?.permissions || [],
      },
    });

    setAuthCookies(response, {
      accessToken,
      refreshToken,
      companyId,
      secure: isSecureRequest(request),
    });
    return response;
  } catch (err) {
    return errorJsonResponse(500, err?.message || 'Failed to switch company context');
  }
}
