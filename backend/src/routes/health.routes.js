import { Router } from 'express';
import {
  getDependencyHealth,
  getHealth,
  getLiveness,
  getReadiness
} from '../controllers/health.controller.js';

const router = Router();

router.get('/', getHealth);
router.get('/live', getLiveness);
router.get('/ready', getReadiness);
router.get('/dependencies', getDependencyHealth);

export default router;
