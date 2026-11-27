/**
 * Equipes > Fornecedores: documentos do fornecedor (PDF, imagem, Word, Excel). Bucket PRIVADO "supplier-documents",
 * pasta "<id do fornecedor>/<arquivo>". As regras valem de novo no banco (migração 35).
 */
import { formatFileSize, safeFileName } from './invoice-file'

export const SUPPLIER_DOC_BUCKET = 'supplier-documents'
export const SUPPLIER_DOC_MAX_BYTES = 20 * 1024 * 1024
export const SUPPLIER_DOC_ACCEPT = 'image/*,application/pdf,.doc,.docx,.xls,.xlsx'

const BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

const extensionOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.trim().toLowerCase() : '')

/** Tipo aceito pelo banco (pela extensão, que é confiável em todos os navegadores), ou nulo se não é aceito. */
export const supplierDocType = (name: string): string | null => BY_EXTENSION[extensionOf(name)] ?? null

/** Mensagem de erro para o usuário, ou nulo se o arquivo serve. */
export function validateSupplierDoc(file: { name: string; size: number }): string | null {
  if (!file.size) return 'O arquivo está vazio.'
  if (file.size > SUPPLIER_DOC_MAX_BYTES) {
    return `O arquivo tem ${formatFileSize(file.size)}. O limite é ${formatFileSize(SUPPLIER_DOC_MAX_BYTES)}.`
  }
  if (!supplierDocType(file.name)) return 'Envie PDF, imagem (JPG, PNG, WEBP, HEIC), Word ou Excel.'
  return null
}

export const supplierDocPath = (supplierId: string, fileName: string, now: number): string =>
  `${supplierId}/${now}-${safeFileName(fileName, 'documento')}`
