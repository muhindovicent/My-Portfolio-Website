import { Router } from 'express';
import { createCrudRouter } from '../../lib/crudFactory';
import { mediaAssetSchema } from '../../lib/validators';
import mediaUploadRoutes from './mediaUpload';

const router = Router();

// Upload endpoint (multipart/form-data) mounted before CRUD so DELETE /:id
// with storage cleanup takes precedence over the generic CRUD delete.
router.use(mediaUploadRoutes);

router.use(
  createCrudRouter({
    modelName: 'mediaAsset',
    entityLabel: 'MediaAsset',
    createSchema: mediaAssetSchema,
    updateSchema: mediaAssetSchema.partial(),
    defaultOrderBy: { createdAt: 'desc' },
  })
);

export default router;
