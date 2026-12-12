import { createHash } from 'node:crypto';
export type ProviderName = 'o2' | 'vodafone';
export type Invoice = { id: string; number: string; date: string; account: string; document: string; kind: string };
export interface Provider {
  connect(): Promise<void>;
  list(): Promise<Invoice[]>;
  download(invoice: Invoice): Promise<Buffer>;
}
export class PortalError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = 'PortalError'; }
}
export function fail(code: string, message: string): never { throw new PortalError(code, message); }
export function safeError(error: unknown): PortalError {
  return error instanceof PortalError ? error : new PortalError('UNEXPECTED', 'Unexpected portal or processing error; raw response suppressed.');
}
export function obj(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('SCHEMA', 'Unexpected portal object.');
  return value as Record<string, unknown>;
}
export function arr(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 5000) fail('SCHEMA', 'Unexpected or excessive portal list.');
  return value;
}
export function str(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 4096) fail('SCHEMA', 'Invalid portal identifier.');
  return value;
}
export function date(value: unknown): string {
  const d = Array.isArray(value) && value.length === 3 && value.every(Number.isInteger)
    ? value.map((v, i) => String(v).padStart(i === 0 ? 4 : 2, '0')).join('-') : str(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0,10) !== d)
    fail('SCHEMA', 'Invalid invoice date.');
  return d;
}
export const MAX_PDF = 25 * 1024 * 1024;
export function pdfInfo(bytes: Buffer, provider: string, number: string) {
  if (bytes.length > MAX_PDF || !bytes.subarray(0, 1024).includes(Buffer.from('%PDF-')) || !bytes.subarray(-4096).includes(Buffer.from('%%EOF')))
    fail('INVALID_PDF', 'Response is not a supported PDF or exceeds the size limit.');
  const filename = provider + '-' + number.replace(/[^\p{L}\p{N}_.-]/gu, '_').slice(0, 120) + '.pdf';
  return { filename, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), mimeType: 'application/pdf' };
}
export function select(invoices: Invoice[], since: string, limit: number, id = ''): Invoice[] {
  if (since) date(since);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail('INPUT', 'Limit must be between 1 and 100.');
  const unique = new Map<string, Invoice>();
  for (const invoice of invoices) {
    const prior = unique.get(invoice.id);
    if (prior && JSON.stringify(prior) !== JSON.stringify(invoice)) fail('CONFLICT', 'Conflicting invoice references.');
    unique.set(invoice.id, invoice);
  }
  const matches = [...unique.values()].filter(i => (!since || i.date >= since) && (!id || i.id === id))
    .sort((a,b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  if (id && matches.length !== 1) fail('NOT_FOUND', 'Invoice identifier not found.');
  return matches.slice(0,limit);
}
export function syntheticPdf(): Buffer {
  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << >> >>','<< /Length 0 >>\nstream\nendstream'];
  for (const [i, body] of objects.entries()) {
    offsets.push(Buffer.byteLength(chunks.join('')));
    chunks.push(`${i+1} 0 obj\n${body}\nendobj\n`);
  }
  const xref = Buffer.byteLength(chunks.join(''));
  chunks.push('xref\n0 5\n0000000000 65535 f \n', ...offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n'), 'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return Buffer.from(chunks.join(''));
}
