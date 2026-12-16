import { env } from '../../config/environment.js';
import { LOGISTICS_PROVIDERS } from '../../constants/automation.js';
import { validateExternalUrl } from '../intelligence/safeExternalFetch.js';
import { ApiError } from '../../utils/ApiError.js';
import { assertSafeExternalUrlDns } from '../../utils/cryptoVault.js';

let logisticsProviderOverride = null;

export function setLogisticsProviderOverride(mock) {
  logisticsProviderOverride = mock;
}

export function resetLogisticsProviderOverride() {
  logisticsProviderOverride = null;
}

export function getAvailableLogisticsProviders() {
  return [
    {
      provider: LOGISTICS_PROVIDERS.PROJECT44,
      label: 'project44 Multimodal Ocean/Air/Road Tracking',
      configured: Boolean(env.LOGISTICS_PROVIDER === LOGISTICS_PROVIDERS.PROJECT44 && env.LOGISTICS_PROVIDER_API_KEY),
      licensingNote: 'Requires enterprise API subscription'
    },
    {
      provider: LOGISTICS_PROVIDERS.FOURKITES,
      label: 'FourKites Supply Chain Visibility',
      configured: Boolean(env.LOGISTICS_PROVIDER === LOGISTICS_PROVIDERS.FOURKITES && env.LOGISTICS_PROVIDER_API_KEY),
      licensingNote: 'Requires commercial tenant credentials'
    },
    {
      provider: LOGISTICS_PROVIDERS.MARINETRAFFIC,
      label: 'MarineTraffic Vessel / Container AIS API',
      configured: Boolean(env.LOGISTICS_PROVIDER === LOGISTICS_PROVIDERS.MARINETRAFFIC && env.LOGISTICS_PROVIDER_API_KEY),
      licensingNote: 'Subject to MarineTraffic API credit license'
    },
    {
      provider: LOGISTICS_PROVIDERS.GENERIC_CARRIER_API,
      label: 'Configured Carrier / Forwarder Webhook or REST API',
      configured: Boolean(env.LOGISTICS_PROVIDER_URL && env.LOGISTICS_PROVIDER_API_KEY),
      licensingNote: 'Requires carrier-specific endpoint URL & key'
    }
  ];
}

export async function fetchTrackingFromProvider({
  provider,
  trackingNumber,
  transportMode,
  apiEndpointUrl = '',
  apiKey = ''
}) {
  if (logisticsProviderOverride?.fetchTracking) {
    return logisticsProviderOverride.fetchTracking({ provider, trackingNumber, transportMode });
  }

  const effectiveUrl = apiEndpointUrl || env.LOGISTICS_PROVIDER_URL;
  const effectiveKey = apiKey || env.LOGISTICS_PROVIDER_API_KEY;

  if (!effectiveUrl || !effectiveKey) {
    throw ApiError.serviceUnavailable(
      `Logistics provider ${provider} is not configured (pending API URL/credentials); tracking events are never fabricated.`,
      'LOGISTICS_PROVIDER_UNAVAILABLE'
    );
  }

  const safeUrl = validateExternalUrl(
    `${effectiveUrl.replace(/\/$/, '')}/tracking/${encodeURIComponent(trackingNumber)}`
  );
  await assertSafeExternalUrlDns(safeUrl);

  const response = await fetch(safeUrl, {
    method: 'GET',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${effectiveKey}`,
      Accept: 'application/json'
    },
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw ApiError.serviceUnavailable(
      `Logistics provider ${provider} returned HTTP ${response.status}`,
      'LOGISTICS_PROVIDER_ERROR'
    );
  }

  return response.json();
}
