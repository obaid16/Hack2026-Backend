import { NextResponse } from 'next/server';
import {
  backendJsonRequest,
  clearAuthCookies,
  isSecureRequest,
  readServerAuthCookies,
  refreshAccessTokens,
  setAuthCookies,
} from '@/lib/serverAuth';

export async function GET(request) {
  let { accessToken, refreshToken, companyId } = readServerAuthCookies();
  let refreshedTokens = null;

  if (!accessToken && !refreshToken) {
    return NextResponse.json({
      success: true,
      data: {
        authenticated: false,
        user: null,
        memberships: [],
        activeCompanyId: null,
        activeRole: null,
        permissions: [],
      },
    });
  }

  if (!accessToken && refreshToken) {
    refreshedTokens = await refreshAccessTokens(refreshToken);
    if (refreshedTokens) {
      accessToken = refreshedTokens.accessToken;
      refreshToken = refreshedTokens.refreshToken;
    }
  }

  if (!accessToken) {
    const res = NextResponse.json({
      success: true,
      data: {
        authenticated: false,
        user: null,
        memberships: [],
        activeCompanyId: null,
        activeRole: null,
        permissions: [],
      },
    });
    clearAuthCookies(res, isSecureRequest(request));
    return res;
  }

  let meRes = await backendJsonRequest('/auth/me', { accessToken });

  if (meRes.res.status === 401 && refreshToken) {
    refreshedTokens = await refreshAccessTokens(refreshToken);
    if (refreshedTokens) {
      accessToken = refreshedTokens.accessToken;
      refreshToken = refreshedTokens.refreshToken;
      meRes = await backendJsonRequest('/auth/me', { accessToken });
    }
  }

  if (!meRes.res.ok) {
    const res = NextResponse.json({
      success: true,
      data: {
        authenticated: false,
        user: null,
        memberships: [],
        activeCompanyId: null,
        activeRole: null,
        permissions: [],
      },
    });
    clearAuthCookies(res, isSecureRequest(request));
    return res;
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
