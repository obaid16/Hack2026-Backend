import { NextResponse } from 'next/server';
import { backendJsonRequest, errorJsonResponse, isSecureRequest, setAuthCookies, verifyCsrfOrigin } from '@/lib/serverAuth';

export async function POST(request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;
  try {
    const body = await request.json();
    const { res, payload } = await backendJsonRequest('/auth/register', {
      method: 'POST',
      body,
    });

    if (!res.ok) {
      return NextResponse.json(
        payload || { success: false, error: { code: 'REGISTER_FAILED', message: 'Registration failed' } },
        { status: res.status }
      );
    }

    const data = payload?.data || {};
    const tokens = data.tokens || data;
    const response = NextResponse.json(
      {
        success: true,
        message: payload?.message || 'Registration successful',
        data: {
          user: data.user || null,
          emailVerificationRequired: Boolean(data.emailVerificationRequired),
        },
      },
      { status: res.status }
    );

    if (tokens.accessToken || tokens.refreshToken) {
      setAuthCookies(response, {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        secure: isSecureRequest(request),
      });
    }

    return response;
  } catch (err) {
    return errorJsonResponse(502, err?.message || 'Unable to connect to authentication service');
  }
}
