import { Router } from 'express';
import { createCrudRouter } from '../../lib/crudFactory';
import { recognitionSchema } from '../../lib/validators';

const router = Router();

router.use(
  createCrudRouter({
    modelName: 'recognition',
    entityLabel: 'Recognition',
    statusField: 'status',
    createSchema: recognitionSchema,
    updateSchema: recognitionSchema.partial(),
    defaultOrderBy: { sortOrder: 'asc', updatedAt: 'desc' },
  })
);

export default router;
