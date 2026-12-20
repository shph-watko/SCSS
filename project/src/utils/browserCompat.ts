export interface BrowserEnvironment {
  isIOS: boolean;
  isAndroid: boolean;
  isSafari: boolean;
  isChrome: boolean;
  isInApp: boolean;
  inAppName: string | null;
  isEmbeddedIframe: boolean;
}

export function detectBrowserEnvironment(): BrowserEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isSafari: false,
      isChrome: false,
      isInApp: false,
      inAppName: null,
      isEmbeddedIframe: false,
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isChrome = /Chrome|CriOS/i.test(ua) && !/Edg|OPR|SamsungBrowser/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);

  let inAppName: string | null = null;
  if (/Line\//i.test(ua)) inAppName = 'LINE';
  else if (/FBAN|FBAV|FB_IAB/i.test(ua)) inAppName = 'Facebook';
  else if (/Messenger/i.test(ua)) inAppName = 'Messenger';
  else if (/Instagram/i.test(ua)) inAppName = 'Instagram';
  else if (/GSA\//i.test(ua)) inAppName = 'Google App';
  else if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) inAppName = 'TikTok';
  else if (/MicroMessenger/i.test(ua)) inAppName = 'WeChat';
  else if (isAndroid && /; wv\b/i.test(ua)) inAppName = 'In-App Browser';

  let isEmbeddedIframe = false;
  try {
    isEmbeddedIframe = window.self !== window.top;
  } catch {
    isEmbeddedIframe = true;
  }

  return {
    isIOS,
    isAndroid,
    isSafari,
    isChrome,
    isInApp: Boolean(inAppName),
    inAppName,
    isEmbeddedIframe,
  };
}

export function getShareableOrigin(): string {
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  // Map AI Studio private developer sandbox origin (ais-dev-*) to the shared public URL (ais-pre-*)
  // so opening links directly in external Chrome / Google App / Safari does not return 404 Page Not Found.
  const publicHost = hostname.startsWith('ais-dev-')
    ? hostname.replace(/^ais-dev-/, 'ais-pre-')
    : hostname;
  return `${protocol}//${publicHost}${port ? `:${port}` : ''}`;
}

export function getShareableCurrentUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${getShareableOrigin()}${window.location.pathname}${window.location.search}`;
}

export function buildExternalBrowserUrl(targetUrl: string, inAppName: string | null): string | null {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (inAppName === 'LINE') {
      parsed.searchParams.set('openExternalBrowser', '1');
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
