import React from 'react';
import { useAuth } from '../context/AuthContext';
import type { InstitutePortalSettings } from '../types/institute';

const CACHED_LOGO_KEY = 'fwvi_official_logo_v1';

export function getCachedInstituteLogo(): string | null {
  try {
    const val = localStorage.getItem(CACHED_LOGO_KEY);
    return val && val.startsWith('data:image/') ? val : null;
  } catch {
    return null;
  }
}

export function setCachedInstituteLogo(dataUrl: string | null | undefined): void {
  try {
    if (dataUrl && dataUrl.startsWith('data:image/')) {
      localStorage.setItem(CACHED_LOGO_KEY, dataUrl);
      const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (iconLink) iconLink.href = dataUrl;
    } else {
      localStorage.removeItem(CACHED_LOGO_KEY);
      const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (iconLink) iconLink.href = '/pwa-192x192.png';
    }
  } catch {
    // ignore storage errors
  }
}

export function resolveInstituteLogoSrc(portalSettings?: InstitutePortalSettings | null): string {
  if (portalSettings?.logoDataUrl && portalSettings.logoDataUrl.startsWith('data:image/')) {
    return portalSettings.logoDataUrl;
  }
  return getCachedInstituteLogo() || '/fwvi-logo.png';
}

export function InstituteLogo({
  className = 'w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0',
  alt = 'Future World Vocational Institute Logo',
  srcOverride,
}: {
  className?: string;
  alt?: string;
  srcOverride?: string | null;
}) {
  const { portalSettings } = useAuth();
  const src = srcOverride && srcOverride.startsWith('data:image/') ? srcOverride : resolveInstituteLogoSrc(portalSettings);
  return <img src={src} alt={alt} className={className} />;
}
