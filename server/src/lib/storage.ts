import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
]);

// SVG is intentionally excluded: SVG files can contain embedded JavaScript and
// are a well-known XSS vector when served to browsers. Re-enable only with
// server-side sanitization and strict Content-Security-Policy controls.
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const STORAGE_PATH_PREFIX = 'uploads';

// Magic byte signatures for allowed file types. Used to verify actual file
// content rather than trusting MIME headers sent by the client.
const MAGIC_BYTES: Record<string, Buffer> = {
  'image/jpeg': Buffer.from([0xff, 0xd8, 0xff]),
  'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  'image/gif': Buffer.from([0x47, 0x49, 0x46, 0x38]),
  'image/webp': Buffer.from([0x52, 0x49, 0x46, 0x46]), // RIFF
  'application/pdf': Buffer.from([0x25, 0x50, 0x44, 0x46]), // %PDF
};

const WEBP_RIFF_CHECK = Buffer.from([0x57, 0x45, 0x42, 0x50]); // WEBP at offset 8

let s3Client: S3Client | null = null;

function getEnv(key: string): string | undefined {
  return process.env[key];
}

function getS3Client(): S3Client {
  if (s3Client) return s3Client;
  const endpoint = getEnv('R2_ENDPOINT');
  const accessKeyId = getEnv('R2_ACCESS_KEY_ID');
  const secretAccessKey = getEnv('R2_SECRET_ACCESS_KEY');
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error('R2 storage is not configured: R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY are required');
  }
  s3Client = new S3Client({
    endpoint,
    region: 'auto',
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
  return s3Client;
}

export interface StorageConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

export function getStorageConfig(): StorageConfig {
  const endpoint = getEnv('R2_ENDPOINT')!;
  const accessKeyId = getEnv('R2_ACCESS_KEY_ID')!;
  const secretAccessKey = getEnv('R2_SECRET_ACCESS_KEY')!;
  const bucketName = getEnv('R2_BUCKET_NAME')!;
  const publicUrl = getEnv('R2_PUBLIC_URL')!;
  return { endpoint, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

export interface UploadedFileInfo {
  key: string;
  filename: string;
  originalName: string | undefined;
  mimeType: string | undefined;
  size: number | undefined;
  alt: string | undefined;
  url: string;
}

export function isStorageConfigured(): boolean {
  return Boolean(
    getEnv('R2_ENDPOINT') &&
    getEnv('R2_ACCESS_KEY_ID') &&
    getEnv('R2_SECRET_ACCESS_KEY') &&
    getEnv('R2_BUCKET_NAME') &&
    getEnv('R2_PUBLIC_URL')
  );
}

const DANGEROUS_EXTENSIONS = new Set([
  'html', 'htm', 'js', 'mjs', 'cjs', 'jsx', 'tsx', 'svg', 'xml',
  'php', 'py', 'rb', 'sh', 'bat', 'cmd', 'exe', 'dll', 'so',
]);

export function validateFile(file: { mimetype?: string | undefined; originalname?: string | undefined; size?: number | undefined }): void {
  if (!file.mimetype || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
    const allowed = Array.from(ALLOWED_MIME_TYPES).join(', ');
    throw new Error(`Invalid file type "${file.mimetype ?? 'unknown'}". Allowed types: ${allowed}`);
  }
  if (file.size !== undefined && file.size > MAX_FILE_SIZE) {
    throw new Error(`File too large: ${file.size} bytes. Maximum: ${MAX_FILE_SIZE} bytes (5 MB).`);
  }
  if (file.originalname) {
    const ext = file.originalname.split('.').pop()?.toLowerCase();
    if (ext && DANGEROUS_EXTENSIONS.has(ext)) {
      throw new Error(`File extension ".${ext}" is not allowed for upload.`);
    }
  }
}

export async function verifyFileContent(buffer: Buffer, declaredMimeType: string): Promise<void> {
  // Verify actual file magic bytes match the declared MIME type. Prevents
  // MIME-header spoofing where a malicious file claims to be an image/PDF.
  const signature = MAGIC_BYTES[declaredMimeType];
  if (!signature) {
    throw new Error(`Unsupported MIME type for content verification: ${declaredMimeType}`);
  }
  if (buffer.length < signature.length) {
    throw new Error('File too small to contain a valid header.');
  }
  for (let i = 0; i < signature.length; i++) {
    if (buffer[i] !== signature[i]) {
      throw new Error(`File content does not match declared type "${declaredMimeType}".`);
    }
  }
  // WebP files use the RIFF container: "RIFF" at offset 0 and "WEBP" at offset 8.
  if (declaredMimeType === 'image/webp') {
    if (buffer.length < 12) {
      throw new Error('WebP file too small to contain a valid header.');
    }
    let webpMatch = true;
    for (let i = 0; i < 4; i++) {
      if (buffer[8 + i] !== WEBP_RIFF_CHECK[i]) {
        webpMatch = false;
        break;
      }
    }
    if (!webpMatch) {
      throw new Error('File content does not match declared type "image/webp".');
    }
  }
}

export function buildObjectKey(originalName: string | undefined): string {
  const extension = originalName ? `.${originalName.split('.').pop()?.toLowerCase()}` : '';
  const safeBase = (originalName ?? 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  const uniqueId = crypto.randomUUID();
  return `${STORAGE_PATH_PREFIX}/${uniqueId}-${safeBase}${extension}`;
}

export function isValidObjectKey(key: string): boolean {
  // Only allow keys under the uploads prefix. Reject path traversal,
  // absolute paths, and any key that escapes the intended storage directory.
  if (!key || typeof key !== 'string') return false;
  if (!key.startsWith(`${STORAGE_PATH_PREFIX}/`)) return false;
  if (key.includes('..')) return false;
  if (key.startsWith('/') || key.includes('\\')) return false;
  const segments = key.split('/');
  return segments.every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

export async function uploadFile(buffer: Buffer, info: { mimetype?: string | undefined; originalname?: string | undefined; size?: number | undefined; alt?: string | undefined }): Promise<UploadedFileInfo> {
  const storageConfig = getStorageConfig();
  validateFile(info);

  // Verify actual file content against declared MIME type.
  if (info.mimetype) {
    await verifyFileContent(buffer, info.mimetype);
  }

  const key = buildObjectKey(info.originalname);
  const client = getS3Client();

  await client.send(new PutObjectCommand({
    Bucket: storageConfig.bucketName,
    Key: key,
    Body: buffer,
    ContentType: info.mimetype,
  }));

  const url = `${storageConfig.publicUrl.replace(/\/$/, '')}/${key}`;
  return {
    key,
    filename: key.split('/').pop() ?? key,
    originalName: info.originalname,
    mimeType: info.mimetype,
    size: info.size,
    alt: info.alt,
    url,
  };
}

export async function deleteFile(key: string): Promise<void> {
  if (!isValidObjectKey(key)) {
    throw new Error(`Unsafe object key rejected for deletion: ${key}`);
  }
  const storageConfig = getStorageConfig();
  const client = getS3Client();

  await client.send(new DeleteObjectCommand({
    Bucket: storageConfig.bucketName,
    Key: key,
  }));
}

export function mediaAssetUrl(key: string): string {
  const storageConfig = getStorageConfig();
  return `${storageConfig.publicUrl.replace(/\/$/, '')}/${key}`;
}
