import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { asyncHandler, AppError } from '../../middleware/error';
import { requireAdmin, AuthenticatedRequest } from '../../middleware/auth';
import { auditLog } from '../../lib/audit';
import { uploadFile, deleteFile, isStorageConfigured, validateFile, isValidObjectKey } from '../../lib/storage';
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

// Multer augments Express.Request with `file`.
type MulterRequest = Request & { file?: Express.Multer.File };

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
      req: adminReq,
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
// Only objects under the uploads/ prefix can be deleted; arbitrary object keys are rejected.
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
          throw new Error(`Unsafe object key in media asset ${id}: ${candidateKey}`);
        }
      }
    } catch (error) {
      // Log but do not block DB deletion if key parsing fails.
      console.error(`Failed to resolve storage key for media asset ${id}:`, error);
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
