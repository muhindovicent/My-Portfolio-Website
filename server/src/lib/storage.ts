import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'application/pdf',
]);

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const STORAGE_PATH_PREFIX = 'uploads';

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

export function validateFile(file: { mimetype?: string | undefined; size?: number | undefined }): void {
  if (!file.mimetype || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
    const allowed = Array.from(ALLOWED_MIME_TYPES).join(', ');
    throw new Error(`Invalid file type "${file.mimetype ?? 'unknown'}". Allowed types: ${allowed}`);
  }
  if (file.size !== undefined && file.size > MAX_FILE_SIZE) {
    throw new Error(`File too large: ${file.size} bytes. Maximum: ${MAX_FILE_SIZE} bytes (5 MB).`);
  }
}

export function buildObjectKey(originalName: string | undefined): string {
  const extension = originalName ? `.${originalName.split('.').pop()?.toLowerCase()}` : '';
  const safeBase = (originalName ?? 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  const uniqueId = crypto.randomUUID();
  return `${STORAGE_PATH_PREFIX}/${uniqueId}-${safeBase}${extension}`;
}

export async function uploadFile(buffer: Buffer, info: { mimetype?: string | undefined; originalname?: string | undefined; size?: number | undefined }): Promise<UploadedFileInfo> {
  const storageConfig = getStorageConfig();
  validateFile(info);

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
    url,
  };
}

export async function deleteFile(key: string): Promise<void> {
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
