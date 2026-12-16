import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatTzs, getTanzaniaNowParts, INSTITUTE_INFO } from '../constants/catalog';
import { getCachedInstituteLogo } from '../components/InstituteLogo';
import type { DocumentSignatures, SignatureEntry } from '../components/SignaturePadModal';
import type { Receipt } from '../types/institute';

export interface ExportColumn {
  header: string;
  key: string;
  align?: 'left' | 'right' | 'center';
}

let cachedDefaultLogoDataUrl: string | null = null;

async function getLogoDataUrl(overrideDataUrl?: string | null): Promise<string | null> {
  if (overrideDataUrl && overrideDataUrl.startsWith('data:image/')) {
    return overrideDataUrl;
  }
  const localCustom = getCachedInstituteLogo();
  if (localCustom) return localCustom;
  if (cachedDefaultLogoDataUrl) return cachedDefaultLogoDataUrl;
  try {
    const res = await fetch('/fwvi-logo.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    cachedDefaultLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

function getPdfImageFormat(dataUrl: string): 'PNG' | 'JPEG' {
  return dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';
}

export function triggerSafePrint(isModal = false) {
  if (isModal) {
    document.body.classList.add('printing-modal');
  }
  const cleanup = () => {
    document.body.classList.remove('printing-modal');
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  requestAnimationFrame(() => {
    try {
      window.focus();
      window.print();
    } catch {
      cleanup();
    }
    setTimeout(cleanup, 1500);
  });
}

export async function exportTableToPdf(options: {
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
  summaryLines?: string[];
  signatures?: DocumentSignatures;
  filename: string;
  landscape?: boolean;
}) {
  const { title, subtitle, columns, rows, summaryLines, signatures, filename, landscape } = options;
  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const tz = getTanzaniaNowParts();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const logoData = await getLogoDataUrl();

  doc.setFillColor(130, 13, 20);
  doc.rect(0, 0, pageWidth, 26, 'F');

  const textLeft = logoData ? 36 : 14;
  if (logoData) {
    try {
      doc.addImage(logoData, getPdfImageFormat(logoData), 12, 3, 20, 20);
    } catch {
      // ignore image placement fallback
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(INSTITUTE_INFO.name.toUpperCase(), textLeft, 11);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${INSTITUTE_INFO.location}  |  Generated: ${tz.dateStr} ${tz.timeStr} EAT`, textLeft, 18);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 14, 35);

  let startY = 40;
  if (subtitle) {
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(subtitle, 14, 41);
    startY = 46;
  }

  autoTable(doc, {
    startY,
    head: [columns.map((c) => c.header)],
    body: rows.map((row) => columns.map((c) => String(row[c.key] ?? ''))),
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: columns.reduce<Record<number, { halign: 'left' | 'right' | 'center' }>>((acc, col, idx) => {
      if (col.align) {
        acc[idx] = { halign: col.align };
      }
      return acc;
    }, {}),
    margin: { left: 14, right: 14 },
  });

  let cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY + 20) + 8;

  if (summaryLines && summaryLines.length > 0) {
    if (cursorY > pageHeight - 40) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    summaryLines.forEach((line) => {
      doc.text(line, 14, cursorY);
      cursorY += 5.5;
    });
    cursorY += 4;
  }

  // Official Signature Section
  if (cursorY > pageHeight - 36) {
    doc.addPage();
    cursorY = 20;
  }

  const rightColX = pageWidth / 2 + 6;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Prepared By / Aliyeandaa:', 14, cursorY);
  doc.text('Approved By / Mkuu wa Chuo:', rightColX, cursorY);

  const sigImgY = cursorY + 2;
  if (signatures?.preparedBy?.dataUrl) {
    try {
      doc.addImage(signatures.preparedBy.dataUrl, 'PNG', 14, sigImgY, 42, 14);
    } catch {
      // ignore invalid dataUrl
    }
  }
  if (signatures?.approvedBy?.dataUrl) {
    try {
      doc.addImage(signatures.approvedBy.dataUrl, 'PNG', rightColX, sigImgY, 42, 14);
    } catch {
      // ignore invalid dataUrl
    }
  }

  const lineY = sigImgY + 16;
  doc.setDrawColor(148, 163, 184);
  doc.line(14, lineY, 78, lineY);
  doc.line(rightColX, lineY, rightColX + 64, lineY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8);
  if (signatures?.preparedBy) {
    doc.text(`${signatures.preparedBy.signerName} (${signatures.preparedBy.signerTitle})`, 14, lineY + 4.5);
  } else {
    doc.text('Name, Signature & Date', 14, lineY + 4.5);
  }
  if (signatures?.approvedBy) {
    doc.text(`${signatures.approvedBy.signerName} (${signatures.approvedBy.signerTitle})`, rightColX, lineY + 4.5);
  } else {
    doc.text('Name, Signature & Official Stamp', rightColX, lineY + 4.5);
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function exportReceiptToPdf(receipt: Receipt, signature?: SignatureEntry | null) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a5',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const logoData = await getLogoDataUrl();

  doc.setFillColor(130, 13, 20);
  doc.rect(0, 0, pageWidth, 28, 'F');

  const textLeft = logoData ? 34 : 12;
  if (logoData) {
    try {
      doc.addImage(logoData, getPdfImageFormat(logoData), 10, 4, 20, 20);
    } catch {
      // ignore
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(INSTITUTE_INFO.name, textLeft, 11);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(INSTITUTE_INFO.location, textLeft, 17);
  doc.text('OFFICIAL FEE PAYMENT RECEIPT', textLeft, 23);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Receipt No: ${receipt.receiptNumber}`, 12, 38);
  doc.setFont('helvetica', 'normal');
  doc.text(`Payment Date: ${receipt.paymentDate}`, pageWidth - 55, 38);

  const discountNow = receipt.discountTzs ?? 0;
  const totalDiscounts = Math.max(0, receipt.expectedFeeTzs - receipt.totalPaidToDateTzs - receipt.balanceRemainingTzs);

  const lines: [string, string][] = [
    ['Student Name', receipt.studentName],
    ['Registration Number', receipt.registrationNumber],
    ['Program / Course', receipt.courseOrProgram],
    [
      'Driving Licence Classes',
      receipt.drivingClasses && receipt.drivingClasses.length > 0 ? receipt.drivingClasses.join(', ') : 'N/A',
    ],
    ['Program Category', receipt.programType === 'outreach' ? 'Outreach Program' : 'Regular Vocational Course'],
    ['Payment Method', receipt.paymentMethod],
    ['Expected Course Fee', formatTzs(receipt.expectedFeeTzs)],
    ['Amount Paid Now', formatTzs(receipt.amountPaidTzs)],
    ...(discountNow > 0 ? [['Discount / Punguzo', formatTzs(discountNow)] as [string, string]] : []),
    ['Total Paid to Date', formatTzs(receipt.totalPaidToDateTzs)],
    ...(totalDiscounts > 0 ? [['Total Discounts Granted', formatTzs(totalDiscounts)] as [string, string]] : []),
    ['Outstanding Balance', formatTzs(receipt.balanceRemainingTzs)],
    ...(receipt.notes ? [['Description / Maelezo', receipt.notes] as [string, string]] : []),
    ['Issued By (Staff)', receipt.issuedByName],
  ];

  autoTable(doc, {
    startY: 44,
    body: lines,
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 2.8,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 48, fillColor: [248, 250, 252] },
      1: { cellWidth: 'auto' },
    },
    margin: { left: 12, right: 12 },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 145) + 8;
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (signature?.dataUrl) {
    try {
      doc.addImage(signature.dataUrl, 'PNG', 12, finalY, 38, 12);
    } catch {
      // ignore
    }
    doc.text(`${signature.signerName} (${signature.signerTitle})`, 12, finalY + 15);
    doc.text('Authorized Signature / Institute Stamp', 12, finalY + 19.5);
  } else {
    doc.text('Authorized Signature / Institute Stamp: ______________________________', 12, finalY + 4);
  }
  doc.text('Thank you for studying at Future World Vocational Institute.', 12, finalY + 25);

  doc.save(`Receipt_${receipt.receiptNumber.replace(/\//g, '-')}.pdf`);
}

export function exportTableToExcel(options: {
  sheetName: string;
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
  filename: string;
}) {
  const { sheetName, columns, rows, filename } = options;
  const formattedRows = rows.map((row) => {
    const out: Record<string, string | number> = {};
    columns.forEach((col) => {
      out[col.header] = row[col.key] ?? '';
    });
    return out;
  });

  const worksheet = XLSX.utils.json_to_sheet(formattedRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportWorkbookSheetsToExcel(sheets: { name: string; rows: Record<string, unknown>[] }[], filename: string) {
  const workbook = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const ws = XLSX.utils.json_to_sheet(sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records' }]);
    XLSX.utils.book_append_sheet(workbook, ws, sheet.name.slice(0, 31));
  });
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function compressImageToDataUrl(file: File, maxDim = 220): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export async function compressLogoToDataUrl(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngData = canvas.toDataURL('image/png');
        if (pngData.length <= 115000) {
          resolve(pngData);
          return;
        }
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Failed to load logo image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read logo image file'));
    reader.readAsDataURL(file);
  });
}
