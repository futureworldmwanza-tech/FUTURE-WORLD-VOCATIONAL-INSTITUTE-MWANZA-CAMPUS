import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { InstituteLogo } from './InstituteLogo';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable && !isInIframe) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          variant === 'full'
            ? 'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Download / Install App</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 text-slate-900 shadow-xl">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <InstituteLogo
                  alt="FWVI Official App Icon"
                  className="w-10 h-10 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">Install FWVI App</h3>
                  <p className="text-[11px] text-slate-500 truncate">Pakua App yenye Logo Halisi ya Chuo</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                Uko ndani ya dirisha la hakikisho (Preview). Fungua <strong>link fupi iliyopublishwa</strong> moja kwa moja kwenye <strong>Google Chrome</strong> (simu au kompyuta) kisha ubonyeze <strong>Download / Install App</strong> au menu ya Chrome ili app iweke logo halisi nyekundu ya FWVI kwenye Home Screen.
              </div>
            ) : null}

            <div className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
              {isIOS ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#820d14]" />
                    iPhone / iPad (Safari)
                  </div>
                  Gusa alama ya <strong>Share</strong> (mshale wa juu) chini ya Safari, kisha chagua{' '}
                  <strong>Add to Home Screen</strong>.
                </div>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#820d14]" />
                    {isAndroid ? 'Android (Google Chrome)' : 'Simu au Kompyuta (Chrome / Edge)'}
                  </div>
                  Bonyeza nukta tatu (<strong>⋮</strong>) juu kulia kwenye Chrome kisha chagua{' '}
                  <strong>Install app</strong> au <strong>Add to Home screen</strong>. App itapakuliwa ikiwa na logo rasmi ya FWVI.
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Sawa / Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached shell active</span>
    </div>
  );
};
