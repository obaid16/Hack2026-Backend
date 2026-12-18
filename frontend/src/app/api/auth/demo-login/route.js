import { NextResponse } from 'next/server';
import {
  backendJsonRequest,
  errorJsonResponse,
  isBackendTimeoutError,
  isDemoModeEnabled,
  isSecureRequest,
  setAuthCookies,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

export const maxDuration = 30;
export { isDemoModeEnabled };

export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      enabled: isDemoModeEnabled(),
    },
  });
}

export async function POST(request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  if (!isDemoModeEnabled()) {
    return errorJsonResponse(403, 'Public demo access is disabled.', 'DEMO_DISABLED');
  }

  try {
    const { res, payload } = await backendJsonRequest('/auth/login', {
      method: 'POST',
      body: {
        email: process.env.DEMO_USER_EMAIL,
        password: process.env.DEMO_USER_PASSWORD,
      },
    });

    if (!res.ok) {
      return errorJsonResponse(
        res.status >= 500 ? 502 : 401,
        'Demo workspace authentication failed.',
        'DEMO_AUTH_FAILED'
      );
    }

    const data = payload?.data || {};
    const tokens = data.tokens || data;
    const accessToken = tokens.accessToken;
    const refreshToken = tokens.refreshToken;
    const user = data.user || null;

    if (!accessToken || user?.platformRole === 'PLATFORM_SUPER_ADMIN') {
      return errorJsonResponse(403, 'Privileged demo access is not permitted.', 'DEMO_FORBIDDEN');
    }

    let memberships = [];
    let activeCompanyId = null;
    let activeCompany = null;
    let activeRole = null;
    let permissions = [];

    const me = await backendJsonRequest('/auth/me', { accessToken });
    if (me.res.ok) {
      memberships = me.payload?.data?.memberships || [];
    }

    const activeIds = memberships
      .filter((m) => m.status === 'ACTIVE' && m.companyId)
      .map((m) => String(m.companyId._id || m.companyId));

    activeCompanyId = activeIds[0] || null;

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

    const response = NextResponse.json(
      {
        success: true,
        message: 'Signed into isolated demo workspace',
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
      rememberMe: false,
    });

    return response;
  } catch (err) {
    if (isBackendTimeoutError(err)) {
      return errorJsonResponse(
        504,
        'Authentication service timed out while connecting.',
        'GATEWAY_TIMEOUT'
      );
    }
    return errorJsonResponse(502, 'Unable to initialize demo session');
  }
}
