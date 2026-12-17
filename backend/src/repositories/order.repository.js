import { Order } from '../models/Order.js';
import { BaseRepository } from './base.repository.js';

class OrderRepository extends BaseRepository {
  constructor() {
    super(Order, { supportsSoftDelete: true });
  }
}

export const orderRepository = new OrderRepository();
