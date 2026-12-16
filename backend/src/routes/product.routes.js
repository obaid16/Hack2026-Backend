import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  updateProduct
} from '../controllers/product.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createProductSchema,
  listProductsSchema,
  productIdParamSchema,
  updateProductSchema
} from '../validators/product.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.post('/', requirePermissions(PERMISSIONS.PRODUCTS_WRITE), validate(createProductSchema), createProduct);
router.get('/', requirePermissions(PERMISSIONS.PRODUCTS_READ), validate(listProductsSchema), listProducts);
router.get('/:id', requirePermissions(PERMISSIONS.PRODUCTS_READ), validate(productIdParamSchema), getProduct);
router.patch('/:id', requirePermissions(PERMISSIONS.PRODUCTS_WRITE), validate(updateProductSchema), updateProduct);
router.delete('/:id', requirePermissions(PERMISSIONS.PRODUCTS_DELETE), validate(productIdParamSchema), deleteProduct);

export default router;
