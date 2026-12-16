import { NextResponse } from 'next/server';
import {
  backendJsonRequest,
  clearAuthCookies,
  isSecureRequest,
  readServerAuthCookies,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

export async function POST(request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;
  const { accessToken } = readServerAuthCookies();

  try {
    if (accessToken) {
      await backendJsonRequest('/auth/logout-all', {
        method: 'POST',
        accessToken,
        body: {},
      });
    }
  } catch {
    // Clear cookies even if token already expired.
  }

  const response = NextResponse.json({
    success: true,
    message: 'All sessions revoked',
  });
  clearAuthCookies(response, isSecureRequest(request));
  return response;
}
