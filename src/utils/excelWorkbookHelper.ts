import type ExcelJS from 'exceljs';

const MAX_EXCEL_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_EXCEL_ROWS_PER_SHEET = 20000;

/**
 * Tải động thư viện ExcelJS khi người dùng thao tác nhập/xuất Excel
 * để không làm nặng gói tải trang ban đầu.
 */
export async function loadExcelJS(): Promise<typeof ExcelJS> {
  const mod = await import('exceljs');
  return ((mod as unknown as { default?: typeof ExcelJS }).default || mod) as typeof ExcelJS;
}

export function sanitizeSheetName(name: string): string {
  const cleaned = (name || 'Sheet').replace(/[\\/*?:[\]]/g, '_').trim();
  return (cleaned || 'Sheet').slice(0, 31);
}

export async function downloadExcelWorkbook(
  wb: ExcelJS.Workbook,
  fileName: string
): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function appendObjectsSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  rows: Array<Record<string, unknown>>,
  colWidths?: number[]
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sanitizeSheetName(sheetName));
  if (!rows || rows.length === 0) {
    return ws;
  }

  const headers: string[] = [];
  const headerSet = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!headerSet.has(key)) {
        headerSet.add(key);
        headers.push(key);
      }
    }
  }

  const headerRow = ws.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FF0F172A' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE2E8F0' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.height = 24;

  const maxLens = headers.map((h) => h.length);
  for (const row of rows) {
    const values = headers.map((h, idx) => {
      const val = row[h];
      const strLen = val === null || val === undefined ? 0 : String(val).length;
      if (strLen > maxLens[idx]) maxLens[idx] = strLen;
      return val ?? '';
    });
    ws.addRow(values);
  }

  ws.views = [{ state: 'frozen', ySplit: 1 }];
  headers.forEach((_h, idx) => {
    const col = ws.getColumn(idx + 1);
    const configured = colWidths?.[idx];
    col.width = configured ?? Math.min(48, Math.max(10, maxLens[idx] + 4));
  });

  return ws;
}

export function appendAoaSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  aoa: Array<Array<string | number>>,
  colWidths?: number[]
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sanitizeSheetName(sheetName));
  const maxLens: number[] = [];

  for (const row of aoa) {
    ws.addRow(row);
    row.forEach((cell, idx) => {
      const len = cell === null || cell === undefined ? 0 : String(cell).length;
      if (len > (maxLens[idx] || 0)) maxLens[idx] = len;
    });
  }

  const maxCols = Math.max(maxLens.length, colWidths?.length || 0);
  for (let i = 0; i < maxCols; i += 1) {
    const col = ws.getColumn(i + 1);
    col.width = colWidths?.[i] ?? Math.min(48, Math.max(10, (maxLens[i] || 10) + 4));
  }

  return ws;
}

function extractCellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString().split('T')[0];
  }
  if (typeof value === 'object') {
    const v = value as unknown as Record<string, unknown>;
    if ('richText' in v && Array.isArray(v.richText)) {
      return v.richText
        .map((part: { text?: string }) => (typeof part?.text === 'string' ? part.text : ''))
        .join('');
    }
    if ('result' in v) {
      return v.result ?? '';
    }
    if ('text' in v && typeof v.text === 'string') {
      return v.text;
    }
    if ('hyperlink' in v && typeof v.hyperlink === 'string') {
      return typeof v.text === 'string' ? v.text : v.hyperlink;
    }
    if ('error' in v) {
      return '';
    }
  }
  return String(value);
}

export async function loadWorkbookFromFile(file: File): Promise<ExcelJS.Workbook> {
  if (!file) {
    throw new Error('Không tìm thấy tệp Excel.');
  }
  if (file.size > MAX_EXCEL_UPLOAD_BYTES) {
    throw new Error('Tệp Excel vượt quá giới hạn 15MB.');
  }
  const buffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 2));
  if (headerBytes.length < 2 || headerBytes[0] !== 0x50 || headerBytes[1] !== 0x4b) {
    throw new Error(
      'Định dạng tệp không hợp lệ. Vui lòng lưu tệp dưới dạng .xlsx (Excel 2007+) trước khi nhập.'
    );
  }

  const ExcelJSLib = await loadExcelJS();
  const wb = new ExcelJSLib.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

export function worksheetToJsonRows(
  ws: ExcelJS.Worksheet
): Array<Record<string, unknown>> {
  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  const maxCol = Math.min(headerRow.cellCount || ws.columnCount || 0, 100);

  for (let c = 1; c <= maxCol; c += 1) {
    const raw = extractCellValue(headerRow.getCell(c).value);
    const label = String(raw ?? '').trim();
    headers[c] = label || `__EMPTY_${c}`;
  }

  const result: Array<Record<string, unknown>> = [];
  const totalRows = Math.min(ws.rowCount, MAX_EXCEL_ROWS_PER_SHEET + 1);

  for (let r = 2; r <= totalRows; r += 1) {
    const row = ws.getRow(r);
    const obj: Record<string, unknown> = {};
    let hasValue = false;

    for (let c = 1; c <= maxCol; c += 1) {
      const header = headers[c];
      if (!header) continue;
      const val = extractCellValue(row.getCell(c).value);
      if (val !== '' && val !== null && val !== undefined) {
        hasValue = true;
        obj[header] = val;
      }
    }

    if (hasValue) {
      result.push(obj);
    }
  }

  return result;
}
