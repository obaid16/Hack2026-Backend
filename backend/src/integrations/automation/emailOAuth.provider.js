import { env } from '../../config/environment.js';
import { EMAIL_PROVIDERS } from '../../constants/automation.js';
import { ApiError } from '../../utils/ApiError.js';

let emailProviderOverride = null;

export function setEmailProviderOverride(mock) {
  emailProviderOverride = mock;
}

export function resetEmailProviderOverride() {
  emailProviderOverride = null;
}

export function getAvailableEmailProviders() {
  return [
    {
      provider: EMAIL_PROVIDERS.GMAIL,
      label: 'Google Workspace / Gmail OAuth 2.0',
      oauthSupported: true,
      configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_OAUTH_REDIRECT_URI)
    },
    {
      provider: EMAIL_PROVIDERS.MICROSOFT_OUTLOOK,
      label: 'Microsoft 365 / Outlook Graph OAuth 2.0',
      oauthSupported: true,
      configured: Boolean(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET && env.MICROSOFT_OAUTH_REDIRECT_URI)
    },
    {
      provider: EMAIL_PROVIDERS.RESEND,
      label: 'Resend Transactional Outbound Email',
      oauthSupported: false,
      configured: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM)
    }
  ];
}

export function buildOAuthAuthorizeUrl({ provider, state }) {
  if (emailProviderOverride?.buildOAuthAuthorizeUrl) {
    return emailProviderOverride.buildOAuthAuthorizeUrl({ provider, state });
  }

  if (provider === EMAIL_PROVIDERS.GMAIL) {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_OAUTH_REDIRECT_URI) {
      return {
        configured: false,
        status: 'pending_configuration',
        authorizeUrl: null,
        reason: 'GOOGLE_CLIENT_ID and GOOGLE_OAUTH_REDIRECT_URI are not configured'
      };
    }
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.GOOGLE_OAUTH_REDIRECT_URI,
      response_type: 'code',
      access_type: 'offline',
      prompt: 'consent',
      scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send',
      state
    });
    return {
      configured: true,
      status: 'oauth_ready',
      authorizeUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
    };
  }

  if (provider === EMAIL_PROVIDERS.MICROSOFT_OUTLOOK) {
    if (!env.MICROSOFT_CLIENT_ID || !env.MICROSOFT_OAUTH_REDIRECT_URI) {
      return {
        configured: false,
        status: 'pending_configuration',
        authorizeUrl: null,
        reason: 'MICROSOFT_CLIENT_ID and MICROSOFT_OAUTH_REDIRECT_URI are not configured'
      };
    }
    const params = new URLSearchParams({
      client_id: env.MICROSOFT_CLIENT_ID,
      redirect_uri: env.MICROSOFT_OAUTH_REDIRECT_URI,
      response_type: 'code',
      scope: 'offline_access Mail.Read Mail.Send',
      state
    });
    return {
      configured: true,
      status: 'oauth_ready',
      authorizeUrl: `https://login.microsoftonline.com/${encodeURIComponent(env.MICROSOFT_TENANT_ID || 'common')}/oauth2/v2.0/authorize?${params.toString()}`
    };
  }

  throw ApiError.unprocessable(`Unsupported OAuth email provider: ${provider}`, 'UNSUPPORTED_EMAIL_PROVIDER');
}

export async function exchangeOAuthCode({ provider, code }) {
  if (emailProviderOverride?.exchangeOAuthCode) {
    return emailProviderOverride.exchangeOAuthCode({ provider, code });
  }

  if (provider === EMAIL_PROVIDERS.GMAIL) {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_OAUTH_REDIRECT_URI) {
      throw ApiError.serviceUnavailable('Gmail OAuth credentials are not configured', 'OAUTH_NOT_CONFIGURED');
    }
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_OAUTH_REDIRECT_URI,
        grant_type: 'authorization_code'
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw ApiError.serviceUnavailable('Failed exchanging Gmail OAuth authorization code', 'OAUTH_EXCHANGE_FAILED');
    return res.json();
  }

  if (provider === EMAIL_PROVIDERS.MICROSOFT_OUTLOOK) {
    if (!env.MICROSOFT_CLIENT_ID || !env.MICROSOFT_CLIENT_SECRET || !env.MICROSOFT_OAUTH_REDIRECT_URI) {
      throw ApiError.serviceUnavailable('Microsoft OAuth credentials are not configured', 'OAUTH_NOT_CONFIGURED');
    }
    const res = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(env.MICROSOFT_TENANT_ID || 'common')}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: env.MICROSOFT_CLIENT_ID,
          client_secret: env.MICROSOFT_CLIENT_SECRET,
          redirect_uri: env.MICROSOFT_OAUTH_REDIRECT_URI,
          grant_type: 'authorization_code'
        }),
        signal: AbortSignal.timeout(15000)
      }
    );
    if (!res.ok) throw ApiError.serviceUnavailable('Failed exchanging Microsoft OAuth authorization code', 'OAUTH_EXCHANGE_FAILED');
    return res.json();
  }

  throw ApiError.unprocessable(`Unsupported OAuth provider: ${provider}`, 'UNSUPPORTED_EMAIL_PROVIDER');
}

export async function refreshOAuthToken({ provider, refreshToken }) {
  if (emailProviderOverride?.refreshOAuthToken) {
    return emailProviderOverride.refreshOAuthToken({ provider, refreshToken });
  }
  if (provider === EMAIL_PROVIDERS.GMAIL) {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      throw ApiError.serviceUnavailable('Gmail OAuth refresh credentials unavailable', 'OAUTH_NOT_CONFIGURED');
    }
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        grant_type: 'refresh_token'
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw ApiError.serviceUnavailable('Failed refreshing Gmail OAuth token', 'OAUTH_REFRESH_FAILED');
    return res.json();
  }
  if (provider === EMAIL_PROVIDERS.MICROSOFT_OUTLOOK) {
    if (!env.MICROSOFT_CLIENT_ID || !env.MICROSOFT_CLIENT_SECRET) {
      throw ApiError.serviceUnavailable('Microsoft OAuth refresh credentials unavailable', 'OAUTH_NOT_CONFIGURED');
    }
    const res = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(env.MICROSOFT_TENANT_ID || 'common')}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          refresh_token: refreshToken,
          client_id: env.MICROSOFT_CLIENT_ID,
          client_secret: env.MICROSOFT_CLIENT_SECRET,
          grant_type: 'refresh_token'
        }),
        signal: AbortSignal.timeout(15000)
      }
    );
    if (!res.ok) throw ApiError.serviceUnavailable('Failed refreshing Microsoft OAuth token', 'OAUTH_REFRESH_FAILED');
    return res.json();
  }
  return null;
}

export async function fetchProviderMessages({ provider, accessToken, query = '' }) {
  if (emailProviderOverride?.fetchProviderMessages) {
    return emailProviderOverride.fetchProviderMessages({ provider, accessToken, query });
  }
  throw ApiError.serviceUnavailable(
    `Live message sync for ${provider} requires configured OAuth credentials and provider API scopes`,
    'EMAIL_PROVIDER_UNAVAILABLE'
  );
}
