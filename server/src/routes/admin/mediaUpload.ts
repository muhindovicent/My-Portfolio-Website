import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { asyncHandler, AppError } from '../../middleware/error';
import { requireAdmin, AuthenticatedRequest } from '../../middleware/auth';
import { auditLog } from '../../lib/audit';
import { uploadFile, deleteFile, isStorageConfigured, validateFile } from '../../lib/storage';
import { db } from '../../config/db';

const router = Router();

// Memory storage — files are streamed directly to R2, never written to Render's ephemeral disk.
const upload = multer({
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

// Multer augments Express.Request with `file`. Use a local type for access.
type MulterRequest = Request & { file?: Express.Multer.File };

function asAdminReq(req: Request): AuthenticatedRequest {
  return req as unknown as AuthenticatedRequest;
}

// POST /api/admin/media/upload — authenticated administrator image/document upload.
// CSRF protection is applied by the parent admin router (csrfMiddleware).
router.post(
  '/upload',
  requireAdmin,
  upload.single('file'),
  asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
    if (!isStorageConfigured()) {
      throw new AppError('Media storage is not configured on the server', 503);
    }

    const multerReq = req as unknown as MulterRequest;
    const file = multerReq.file;
    if (!file) {
      throw new AppError('No file provided', 400);
    }

    const uploaded = await uploadFile(file.buffer, {
      mimetype: file.mimetype,
      originalname: file.originalname,
      size: file.size,
    });

    const adminReq = asAdminReq(req);
    const mediaAsset = await db.mediaAsset.create({
      data: {
        filename: uploaded.filename,
        originalName: uploaded.originalName,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
        url: uploaded.url,
        uploadedBy: adminReq.admin?.id,
      },
    });

    await auditLog({
      req: req as any,
      action: 'CREATE',
      entity: 'MediaAsset',
      entityId: mediaAsset.id,
      metadata: { filename: mediaAsset.filename, mimeType: mediaAsset.mimeType, size: mediaAsset.size, url: mediaAsset.url },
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
        uploadedBy: mediaAsset.uploadedBy,
        createdAt: mediaAsset.createdAt,
      },
    });
  })
);

// DELETE /api/admin/media/:id — deletes the MediaAsset record and the stored object.
router.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
    const { id } = req.params;
    const existing = await db.mediaAsset.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Media asset not found', 404);
    }

    // Extract the object key from the public URL for cleanup.
    let objectKey: string | null = null;
    try {
      const publicUrlBase = process.env.R2_PUBLIC_URL || '';
      if (publicUrlBase && existing.url && existing.url.startsWith(publicUrlBase)) {
        objectKey = existing.url.slice(publicUrlBase.length).replace(/^\//, '');
      }
    } catch {
      // If storage isn't configured, we can still delete the DB record.
    }

    if (objectKey) {
      try {
        await deleteFile(objectKey);
      } catch (error) {
        // Log but do not block DB deletion if storage cleanup fails.
        console.error(`Failed to delete object ${objectKey} from storage:`, error);
      }
    }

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
