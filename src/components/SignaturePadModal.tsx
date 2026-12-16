import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eraser, PenTool, X } from 'lucide-react';

export interface SignatureEntry {
  signerName: string;
  signerTitle: string;
  dataUrl: string;
  signedAt: string;
}

export interface DocumentSignatures {
  preparedBy?: SignatureEntry;
  approvedBy?: SignatureEntry;
}

const SIG_STORAGE_PREFIX = 'fwvi_staff_signature_v1_';

export function loadSavedSignature(storageKey: string): SignatureEntry | null {
  try {
    const raw = localStorage.getItem(`${SIG_STORAGE_PREFIX}${storageKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SignatureEntry;
    return parsed?.dataUrl ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStaffSignature(storageKey: string, entry: SignatureEntry | null) {
  try {
    if (!entry) {
      localStorage.removeItem(`${SIG_STORAGE_PREFIX}${storageKey}`);
    } else {
      localStorage.setItem(`${SIG_STORAGE_PREFIX}${storageKey}`, JSON.stringify(entry));
    }
  } catch {
    // ignore storage limits
  }
}

export function SignaturePadModal({
  title = 'Digital Signature / Saini',
  defaultName = '',
  defaultTitle = '',
  initialSlot = 'preparedBy',
  allowSlotSwitch = true,
  storageKey,
  onSave,
  onClose,
}: {
  title?: string;
  defaultName?: string;
  defaultTitle?: string;
  initialSlot?: 'preparedBy' | 'approvedBy';
  allowSlotSwitch?: boolean;
  storageKey?: string;
  onSave: (slot: 'preparedBy' | 'approvedBy', entry: SignatureEntry) => void;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [slot, setSlot] = useState<'preparedBy' | 'approvedBy'>(initialSlot);
  const [signerName, setSignerName] = useState(defaultName);
  const [signerTitle, setSignerTitle] = useState(defaultTitle);
  const [rememberSignature, setRememberSignature] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 440;
    const height = canvas.clientHeight || 160;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(ratio, ratio);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#0f172a';
    }
  }, []);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getLocalPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    drawingRef.current = true;
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getLocalPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    drawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleApplySaved = () => {
    if (!storageKey) return;
    const saved = loadSavedSignature(storageKey);
    if (!saved) return;
    onSave(slot, {
      signerName: signerName.trim() || saved.signerName,
      signerTitle: signerTitle.trim() || saved.signerTitle,
      dataUrl: saved.dataUrl,
      signedAt: new Date().toISOString().slice(0, 10),
    });
    onClose();
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return;
    const dataUrl = canvas.toDataURL('image/png');
    const entry: SignatureEntry = {
      signerName: signerName.trim() || 'Authorized Staff',
      signerTitle: signerTitle.trim() || (slot === 'approvedBy' ? 'Principal / Admin' : 'Staff'),
      dataUrl,
      signedAt: new Date().toISOString().slice(0, 10),
    };
    if (rememberSignature && storageKey) {
      saveStaffSignature(storageKey, entry);
    }
    onSave(slot, entry);
    onClose();
  };

  const savedSig = storageKey ? loadSavedSignature(storageKey) : null;

  const modal = (
    <div className="fixed inset-0 z-[60] bg-slate-900/65 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden shadow-xl">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-bold">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-300 hover:text-white rounded-md cursor-pointer"
            aria-label="Close signature modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          {allowSlotSwitch && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Signature Position / Sehemu ya Saini</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSlot('preparedBy')}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    slot === 'preparedBy'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  Prepared By (Aliyeandaa)
                </button>
                <button
                  type="button"
                  onClick={() => setSlot('approvedBy')}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    slot === 'approvedBy'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  Approved By (Mkuu / Admin)
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name / Jina</label>
              <input
                type="text"
                required
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="Jina la mwenye saini"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role / Cheo</label>
              <input
                type="text"
                required
                value={signerTitle}
                onChange={(e) => setSignerTitle(e.target.value)}
                placeholder="e.g. Accountant / Principal"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">
                Draw Signature (Tumia kidole kwenye simu au mouse kwenye kompyuta)
              </label>
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear / Futa
              </button>
            </div>
            <div className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 overflow-hidden">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-40 block cursor-crosshair select-none"
                style={{ touchAction: 'none' }}
              />
            </div>
          </div>

          {storageKey && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberSignature}
                onChange={(e) => setRememberSignature(e.target.checked)}
                className="rounded border-slate-300"
              />
              Save my signature on this device for quick reuse (Hifadhi saini yangu)
            </label>
          )}

          {savedSig && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img src={savedSig.dataUrl} alt="Saved signature" className="h-8 bg-white border border-slate-200 rounded px-1" />
                <span className="text-xs text-emerald-900 truncate">Saved: {savedSig.signerName}</span>
              </div>
              <button
                type="button"
                onClick={handleApplySaved}
                className="px-2.5 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-md hover:bg-emerald-800 cursor-pointer shrink-0"
              >
                Use Saved
              </button>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!hasStroke}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Apply Signature / Weka Saini
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

export function PrintableSignatureFooter({
  signatures,
  onOpenSign,
}: {
  signatures: DocumentSignatures;
  onOpenSign?: (slot: 'preparedBy' | 'approvedBy') => void;
}) {
  return (
    <div className="p-4 sm:p-5 border-t border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 gap-6 break-inside-avoid">
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Prepared By / Aliyeandaa
        </div>
        {signatures.preparedBy ? (
          <div className="space-y-1">
            <img
              src={signatures.preparedBy.dataUrl}
              alt="Prepared By Signature"
              className="h-14 max-w-[200px] object-contain border-b border-slate-400 pb-1"
            />
            <div className="text-xs font-semibold text-slate-900">{signatures.preparedBy.signerName}</div>
            <div className="text-[11px] text-slate-600">
              {signatures.preparedBy.signerTitle} · {signatures.preparedBy.signedAt}
            </div>
          </div>
        ) : (
          <div className="pt-8 border-b border-slate-400 max-w-[240px]" />
        )}
        {onOpenSign && (
          <button
            type="button"
            onClick={() => onOpenSign('preparedBy')}
            className="no-print mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer"
          >
            <PenTool className="w-3 h-3" />
            {signatures.preparedBy ? 'Re-sign Prepared By' : 'Sign Prepared By'}
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Approved By / Mkuu wa Chuo · Stamp
        </div>
        {signatures.approvedBy ? (
          <div className="space-y-1">
            <img
              src={signatures.approvedBy.dataUrl}
              alt="Approved By Signature"
              className="h-14 max-w-[200px] object-contain border-b border-slate-400 pb-1"
            />
            <div className="text-xs font-semibold text-slate-900">{signatures.approvedBy.signerName}</div>
            <div className="text-[11px] text-slate-600">
              {signatures.approvedBy.signerTitle} · {signatures.approvedBy.signedAt}
            </div>
          </div>
        ) : (
          <div className="pt-8 border-b border-slate-400 max-w-[240px]" />
        )}
        {onOpenSign && (
          <button
            type="button"
            onClick={() => onOpenSign('approvedBy')}
            className="no-print mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer"
          >
            <PenTool className="w-3 h-3" />
            {signatures.approvedBy ? 'Re-sign Approved By' : 'Sign Approved By'}
          </button>
        )}
      </div>
    </div>
  );
}
