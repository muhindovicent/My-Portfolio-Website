import { Router, Request, Response, NextFunction } from 'express';
import { asyncHandler, AppError } from '../../middleware/error';
import { requireAdmin, AuthenticatedRequest } from '../../middleware/auth';
import { auditLog } from '../../lib/audit';
import {
  uploadFile,
  deleteFile,
  isStorageConfigured,
  validateFile,
  isValidObjectKey,
} from '../../lib/storage';
import { db } from '../../config/db';

const router = Router();

// Multer 2.x is ESM-only. Lazily initialize the instance on first use so this
// CJS module can load it via dynamic import without converting the project to ESM.
type MulterInstance = any;

let uploadInstance: MulterInstance | null = null;

async function getUploadInstance(): Promise<MulterInstance> {
  if (!uploadInstance) {
    const multerModule = await import('multer');
    const multer = multerModule.default;
    uploadInstance = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
      fileFilter: (_req, file, cb) => {
        try {
          validateFile(file);
          cb(null, true);
        } catch (error) {
          cb(new Error(error instanceof Error ? error.message : 'Invalid file'));
        }
      },
    });
  }
  return uploadInstance;
}

// Multer augments Express.Request with `file`.
type MulterRequest = Request & { file?: { mimetype?: string; originalname?: string; size?: number; buffer: Buffer } };

function asAdminReq(req: Request): AuthenticatedRequest {
  return req as unknown as AuthenticatedRequest;
}

// POST /api/admin/media/upload — authenticated administrator image/document upload.
// CSRF protection is applied by the parent admin router (csrfMiddleware). The
// client must send the CSRF token via the X-CSRF-Token header; multer does not
// parse JSON bodies so the token cannot be sent in a body field.
router.post(
  '/upload',
  requireAdmin,
  asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
    if (!isStorageConfigured()) {
      throw new AppError('Media storage is not configured on the server', 503);
    }

    const upload = await getUploadInstance();

    // Manually invoke multer.single('file') middleware since multer 2.x is
    // loaded asynchronously via dynamic import.
    await new Promise<void>((resolve, reject) => {
      upload.single('file')(req as any, res as any, (err: unknown) => {
        if (err) reject(err);
        else resolve();
      });
    });

    const multerReq = req as unknown as MulterRequest;
    const file = multerReq.file;
    if (!file) {
      throw new AppError('No file provided', 400);
    }

    const altText = (req.body as unknown as { alt?: string })?.alt;
    if (altText !== undefined && altText.length > 500) {
      throw new AppError('Alt text must be 500 characters or fewer', 400);
    }

    const uploaded = await uploadFile(file.buffer, {
      mimetype: file.mimetype,
      originalname: file.originalname,
      size: file.size,
      alt: altText,
    });

    let mediaAsset;
    try {
      const adminReq = asAdminReq(req);
      mediaAsset = await db.mediaAsset.create({
        data: {
          filename: uploaded.filename,
          originalName: uploaded.originalName,
          mimeType: uploaded.mimeType,
          size: uploaded.size,
          url: uploaded.url,
          alt: uploaded.alt ?? altText,
          uploadedBy: adminReq.admin?.id,
        },
      });
    } catch (error) {
      // Compensating cleanup: R2 object was uploaded successfully but the
      // database record could not be created. Attempt to delete the orphaned
      // object from storage to prevent resource leakage.
      try {
        await deleteFile(uploaded.key);
      } catch (cleanupError) {
        // Log the orphaned key with sufficient context for reconciliation.
        // Do not expose credentials or sensitive information.
        console.error(
          `Orphaned R2 object after failed MediaAsset creation: key=${uploaded.key}, bucket=${process.env.R2_BUCKET_NAME || 'unknown'}, filename=${uploaded.filename}`,
        );
      }
      throw error;
    }

    const adminReq = asAdminReq(req);

    await auditLog({
      req: adminReq,
      action: 'CREATE',
      entity: 'MediaAsset',
      entityId: mediaAsset.id,
      metadata: {
        filename: mediaAsset.filename,
        mimeType: mediaAsset.mimeType,
        size: mediaAsset.size,
        url: mediaAsset.url,
        alt: mediaAsset.alt,
      },
    });

    res.status(201).json({
      ok: true,
      data: {
        id: mediaAsset.id,
        filename: mediaAsset.filename,
        originalName: mediaAsset.originalName,
        mimeType: mediaAsset.mimeType,
        size: mediaAsset.size,
        url: mediaAsset.url,
        alt: mediaAsset.alt,
        uploadedBy: mediaAsset.uploadedBy,
        createdAt: mediaAsset.createdAt,
      },
    });
  })
);

// DELETE /api/admin/media/:id — deletes the stored object first, then the
// MediaAsset database record. If R2 object deletion fails, the database record
// is NOT deleted, preserving consistency and allowing retry.
router.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
    const { id } = req.params;
    const existing = await db.mediaAsset.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Media asset not found', 404);
    }

    // Extract and validate the object key from the public URL before deletion.
    let objectKey: string | null = null;
    try {
      const publicUrlBase = process.env.R2_PUBLIC_URL || '';
      if (publicUrlBase && existing.url && existing.url.startsWith(publicUrlBase)) {
        const candidateKey = existing.url.slice(publicUrlBase.length).replace(/^\//, '');
        if (isValidObjectKey(candidateKey)) {
          objectKey = candidateKey;
        } else {
          throw new AppError(`Unsafe object key in media asset ${id}: ${candidateKey}`, 400);
        }
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(`Failed to resolve storage key for media asset ${id}`, 500);
    }

    if (objectKey) {
      // Delete the stored object first. If this fails, do NOT delete the
      // database record — the administrator can retry the operation.
      await deleteFile(objectKey);
    }

    // Only delete the database record after successful storage cleanup.
    await db.mediaAsset.delete({ where: { id } });

    const adminReq = asAdminReq(req);
    await auditLog({
      req: adminReq,
      action: 'DELETE',
      entity: 'MediaAsset',
      entityId: existing.id,
      metadata: { previous: { filename: existing.filename, url: existing.url, objectKey } },
    });

    res.json({ ok: true, data: { id: existing.id } });
  })
);

export default router;
