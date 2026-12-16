/** Kinds of employee attachment; each needs the edit right of its part to upload. */
export type FileCategory = 'photo' | 'identity_document' | 'certificate' | 'health_register';

/** File metadata from the API. The bytes come only from GET /files/{id} (checked and logged). */
export interface StoredFileMeta {
  readonly id: string;
  readonly name: string;
  readonly mime: string;
  readonly size_bytes: number;
  readonly category: FileCategory;
  readonly uploaded_at: string | null;
}

/** What an upload is attached to. `record` is the document / certificate id where needed. */
export interface UploadTarget {
  readonly category: FileCategory;
  readonly employee: string;
  readonly record?: string;
  /** Identity documents only: which side the copy shows (default front). */
  readonly side?: FileSide;
}

export type FileSide = 'front' | 'back';

/** Upload progress (0–100) until the API answers with the stored file. */
export type UploadState =
  | { readonly kind: 'progress'; readonly percent: number }
  | { readonly kind: 'done'; readonly file: StoredFileMeta };

/** Same limits as the API (config induction.files): checked here only to fail fast. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const PHOTO_TYPES = ['image/jpeg', 'image/png'];

export function acceptFor(category: FileCategory, imagesOnly = false): string {
  return category === 'photo' || imagesOnly ? '.jpg,.jpeg,.png' : '.pdf,.jpg,.jpeg,.png';
}

/** A user-facing reason the file cannot be uploaded, or null when it looks fine. */
export function uploadProblem(
  file: File,
  category: FileCategory,
  imagesOnly = false,
): string | null {
  const allowed = category === 'photo' || imagesOnly ? PHOTO_TYPES : DOCUMENT_TYPES;
  if (!allowed.includes(file.type)) {
    if (category === 'photo') return 'Choose a JPG or PNG photo.';
    return imagesOnly ? 'Choose a JPG or PNG image.' : 'Choose a PDF, JPG or PNG file.';
  }
  if (file.size > MAX_UPLOAD_BYTES) return 'The file is larger than 5 MB.';
  if (file.size === 0) return 'The file is empty.';
  return null;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function fileIcon(mime: string): string {
  return mime === 'application/pdf' ? 'picture_as_pdf' : 'image';
}
