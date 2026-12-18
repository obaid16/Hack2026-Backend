import { NextResponse } from 'next/server';
import {
  backendJsonRequest,
  errorJsonResponse,
  isBackendTimeoutError,
  isSecureRequest,
  readServerAuthCookies,
  setAuthCookies,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

export const maxDuration = 30;

export async function POST(request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;
  try {
    const { email, password, rememberMe = true } = await request.json();
    const { res, payload } = await backendJsonRequest('/auth/login', {
      method: 'POST',
      body: { email, password },
    });

    if (!res.ok) {
      return NextResponse.json(
        payload || { success: false, error: { code: 'LOGIN_FAILED', message: 'Login failed' } },
        { status: res.status }
      );
    }

    const data = payload?.data || {};
    const tokens = data.tokens || data;
    const accessToken = tokens.accessToken;
    const refreshToken = tokens.refreshToken;
    const user = data.user || null;

    let memberships = [];
    let activeCompanyId = readServerAuthCookies().companyId || null;
    let activeCompany = null;
    let activeRole = null;
    let permissions = [];

    if (accessToken) {
      const me = await backendJsonRequest('/auth/me', { accessToken });
      if (me.res.ok) {
        memberships = me.payload?.data?.memberships || [];
      }
      const activeIds = memberships
        .filter((m) => m.status === 'ACTIVE' && m.companyId)
        .map((m) => String(m.companyId._id || m.companyId));

      if (!activeCompanyId || !activeIds.includes(String(activeCompanyId))) {
        activeCompanyId = activeIds[0] || null;
      }

      if (activeCompanyId) {
        const companyRes = await backendJsonRequest(`/companies/${activeCompanyId}`, {
          accessToken,
          companyId: activeCompanyId,
        });
        if (companyRes.res.ok) {
          activeCompany = companyRes.payload?.data?.company || null;
          activeRole = companyRes.payload?.data?.membership?.role || null;
          permissions = companyRes.payload?.data?.membership?.permissions || [];
        }
      }
    }

    const response = NextResponse.json(
      {
        success: true,
        message: payload?.message || 'Login successful',
        data: {
          user,
          memberships,
          activeCompanyId,
          activeCompany,
          activeRole,
          permissions,
        },
      },
      { status: 200 }
    );

    setAuthCookies(response, {
      accessToken,
      refreshToken,
      companyId: activeCompanyId,
      secure: isSecureRequest(request),
      rememberMe: rememberMe !== false,
    });

    return response;
  } catch (err) {
    if (isBackendTimeoutError(err)) {
      return errorJsonResponse(
        504,
        'Authentication service timed out while waking or connecting. Please retry shortly.',
        'GATEWAY_TIMEOUT'
      );
    }
    return errorJsonResponse(502, err?.message || 'Unable to connect to authentication service');
  }
}
