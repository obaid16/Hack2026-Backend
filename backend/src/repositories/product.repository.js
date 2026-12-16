import { Product } from '../models/Product.js';
import { BaseRepository } from './base.repository.js';

class ProductRepository extends BaseRepository {
  constructor() {
    super(Product, { supportsSoftDelete: true });
  }

  async findBySkuForCompany(companyId, sku, excludeProductId = null) {
    if (!sku) return null;
    const filter = this._withActiveFilter({
      companyId,
      SKU: sku.trim().toUpperCase()
    });
    if (excludeProductId) {
      filter._id = { $ne: excludeProductId };
    }
    return this.model.findOne(filter).exec();
  }

  async findManyByIdsForCompany(companyId, productIds) {
    if (!productIds || productIds.length === 0) return [];
    return this.model
      .find(
        this._withActiveFilter({
          companyId,
          _id: { $in: productIds }
        })
      )
      .exec();
  }
}

export const productRepository = new ProductRepository();
