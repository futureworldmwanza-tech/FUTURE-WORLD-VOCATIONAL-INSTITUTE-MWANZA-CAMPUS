import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, PenTool, Printer, X } from 'lucide-react';
import { formatTzs, INSTITUTE_INFO } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import type { Receipt } from '../types/institute';
import { exportReceiptToPdf, triggerSafePrint } from '../utils/exportUtils';
import { InstituteLogo } from './InstituteLogo';
import { loadSavedSignature, SignaturePadModal, type SignatureEntry } from './SignaturePadModal';

export function ReceiptModal({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  const { staffProfile } = useAuth();
  const sigStorageKey = staffProfile ? `${staffProfile.uid}_${staffProfile.role}` : undefined;

  const [signature, setSignature] = useState<SignatureEntry | null>(() =>
    sigStorageKey ? loadSavedSignature(sigStorageKey) : null
  );
  const [signOpen, setSignOpen] = useState(false);

  useEffect(() => {
    if (!signature && sigStorageKey) {
      const saved = loadSavedSignature(sigStorageKey);
      if (saved) setSignature(saved);
    }
  }, [sigStorageKey, signature]);

  const totalDiscounts = Math.max(
    0,
    receipt.expectedFeeTzs - receipt.totalPaidToDateTzs - receipt.balanceRemainingTzs
  );

  const modalContent = (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-4 print-modal-root overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden print-container print-modal-surface my-auto">
        <div className="px-5 py-4 bg-[#820d14] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <InstituteLogo
              alt="FWVI Logo"
              className="w-11 h-11 rounded-lg object-contain border border-white/30 bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-base font-bold truncate">{INSTITUTE_INFO.name}</div>
              <div className="text-xs text-red-100">{INSTITUTE_INFO.location} · Official Fee Receipt</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-red-100 hover:text-white rounded-lg no-print cursor-pointer shrink-0"
            aria-label="Close receipt"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Receipt Number</div>
              <div className="text-lg font-bold font-mono-tabular text-slate-900">{receipt.receiptNumber}</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Payment Date</div>
              <div className="text-sm font-semibold font-mono-tabular text-slate-900">{receipt.paymentDate}</div>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Student Name</dt>
              <dd className="font-semibold text-slate-900">{receipt.studentName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Registration Number</dt>
              <dd className="font-mono-tabular font-semibold text-slate-900">{receipt.registrationNumber}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Course / Program</dt>
              <dd className="font-medium text-slate-900">{receipt.courseOrProgram}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Driving Licence Classes</dt>
              <dd className="font-medium text-slate-900">
                {receipt.drivingClasses && receipt.drivingClasses.length > 0 ? receipt.drivingClasses.join(', ') : 'N/A'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Payment Method</dt>
              <dd className="font-medium text-slate-900">{receipt.paymentMethod}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Issued By</dt>
              <dd className="font-medium text-slate-900">{receipt.issuedByName}</dd>
            </div>
            {receipt.notes && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Description / Maelezo</dt>
                <dd className="font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 mt-0.5 text-xs">
                  {receipt.notes}
                </dd>
              </div>
            )}
          </dl>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Total Expected Fee</span>
              <span className="font-mono-tabular font-medium text-slate-900">{formatTzs(receipt.expectedFeeTzs)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Amount Paid (This Receipt)</span>
              <span className="font-mono-tabular font-bold text-emerald-700">{formatTzs(receipt.amountPaidTzs)}</span>
            </div>
            {(receipt.discountTzs ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Discount / Punguzo (This Entry)</span>
                <span className="font-mono-tabular font-semibold text-amber-700">
                  - {formatTzs(receipt.discountTzs ?? 0)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-600">Total Paid to Date</span>
              <span className="font-mono-tabular font-medium text-slate-900">{formatTzs(receipt.totalPaidToDateTzs)}</span>
            </div>
            {totalDiscounts > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Total Discounts Granted</span>
                <span className="font-mono-tabular font-medium text-amber-700">
                  - {formatTzs(totalDiscounts)}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200">
              <span className="font-semibold text-slate-800">Outstanding Balance</span>
              <span
                className={`font-mono-tabular font-bold ${
                  receipt.balanceRemainingTzs === 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatTzs(receipt.balanceRemainingTzs)}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-end justify-between gap-4 break-inside-avoid">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Authorized Signature / Saini
              </div>
              {signature ? (
                <div>
                  <img
                    src={signature.dataUrl}
                    alt="Authorized signature"
                    className="h-12 max-w-[180px] object-contain border-b border-slate-400 pb-0.5"
                  />
                  <div className="text-xs font-semibold text-slate-900 mt-0.5">{signature.signerName}</div>
                  <div className="text-[11px] text-slate-500">
                    {signature.signerTitle} · {signature.signedAt}
                  </div>
                </div>
              ) : (
                <div className="pt-7 border-b border-slate-400 w-44 text-[11px] text-slate-400" />
              )}
            </div>
            <div className="text-[11px] text-slate-500 text-right">Official Stamp</div>
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-end gap-2 no-print">
            <button
              type="button"
              onClick={() => setSignOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-red-300 text-[#820d14] bg-red-50 rounded-lg hover:bg-red-100 cursor-pointer"
            >
              <PenTool className="w-3.5 h-3.5" />
              {signature ? 'Re-sign Receipt' : 'Sign Receipt / Weka Saini'}
            </button>
            <button
              type="button"
              onClick={() => exportReceiptToPdf(receipt, signature)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => triggerSafePrint(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print Receipt
            </button>
          </div>
        </div>
      </div>

      {signOpen && (
        <SignaturePadModal
          title="Sign Receipt / Saini ya Risiti"
          defaultName={staffProfile?.fullName || receipt.issuedByName}
          defaultTitle={staffProfile?.role || 'Staff'}
          initialSlot="preparedBy"
          allowSlotSwitch={false}
          storageKey={sigStorageKey}
          onSave={(_, entry) => setSignature(entry)}
          onClose={() => setSignOpen(false)}
        />
      )}
    </div>
  );

  return createPortal(modalContent, document.body);
}
