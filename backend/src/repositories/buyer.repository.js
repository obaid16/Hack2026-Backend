import { Buyer } from '../models/Buyer.js';
import { escapeRegex } from '../utils/entityLookup.js';
import { BaseRepository } from './base.repository.js';

class BuyerRepository extends BaseRepository {
  constructor() {
    super(Buyer, { supportsSoftDelete: true });
  }

  /**
   * Detects company-scoped duplicate active buyer records across email,
   * registration/tax identifiers, or normalized name + organization + country.
   */
  async findDuplicateIdentity(companyId, payload, excludeBuyerId = null) {
    const orClauses = [];

    if (payload.email) {
      orClauses.push({ email: payload.email.trim().toLowerCase() });
    }
    if (payload.businessRegistrationNumber) {
      orClauses.push({
        businessRegistrationNumber: new RegExp(
          `^${escapeRegex(payload.businessRegistrationNumber.trim())}$`,
          'i'
        )
      });
    }
    if (payload.taxIdentificationNumber) {
      orClauses.push({
        taxIdentificationNumber: new RegExp(
          `^${escapeRegex(payload.taxIdentificationNumber.trim())}$`,
          'i'
        )
      });
    }
    if (payload.buyerName && payload.companyName && payload.country) {
      orClauses.push({
        buyerName: new RegExp(`^${escapeRegex(payload.buyerName.trim())}$`, 'i'),
        companyName: new RegExp(`^${escapeRegex(payload.companyName.trim())}$`, 'i'),
        country: new RegExp(`^${escapeRegex(payload.country.trim())}$`, 'i')
      });
    } else if (payload.buyerName && payload.country && payload.phone) {
      orClauses.push({
        buyerName: new RegExp(`^${escapeRegex(payload.buyerName.trim())}$`, 'i'),
        country: new RegExp(`^${escapeRegex(payload.country.trim())}$`, 'i'),
        phone: payload.phone.trim()
      });
    }

    if (orClauses.length === 0) {
      return null;
    }

    const filter = this._withActiveFilter({
      companyId,
      $or: orClauses
    });
    if (excludeBuyerId) {
      filter._id = { $ne: excludeBuyerId };
    }

    return this.model.findOne(filter).exec();
  }
}

export const buyerRepository = new BuyerRepository();
