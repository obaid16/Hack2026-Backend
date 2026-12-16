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
  const { accessToken, refreshToken } = readServerAuthCookies();

  try {
    if (accessToken || refreshToken) {
      await backendJsonRequest('/auth/logout', {
        method: 'POST',
        accessToken,
        body: refreshToken ? { refreshToken } : {},
      });
    }
  } catch {
    // Even if backend logout call fails, always clear browser cookies cleanly.
  }

  const response = NextResponse.json({
    success: true,
    message: 'Logged out successfully',
  });
  clearAuthCookies(response, isSecureRequest(request));
  return response;
}
