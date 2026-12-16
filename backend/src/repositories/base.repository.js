import { buildPaginationMeta } from '../utils/pagination.js';

/**
 * Base repository providing reusable Mongoose operations with soft-delete and pagination support.
 */
export class BaseRepository {
  /**
   * @param {import('mongoose').Model} model
   * @param {{ supportsSoftDelete?: boolean }} [options]
   */
  constructor(model, { supportsSoftDelete = true } = {}) {
    this.model = model;
    this.supportsSoftDelete = supportsSoftDelete;
  }

  _withActiveFilter(filter = {}) {
    if (!this.supportsSoftDelete) {
      return { ...filter };
    }
    return { deletedAt: null, ...filter };
  }

  async create(data, session = null) {
    const options = session ? { session } : {};
    const [created] = await this.model.create([data], options);
    return created;
  }

  async findById(id, { select = null, populate = null, session = null } = {}) {
    let query = this.model.findOne(this._withActiveFilter({ _id: id }));
    if (select) query = query.select(select);
    if (populate) query = query.populate(populate);
    if (session) query = query.session(session);
    return query.exec();
  }

  async findOne(filter, { select = null, populate = null, session = null } = {}) {
    let query = this.model.findOne(this._withActiveFilter(filter));
    if (select) query = query.select(select);
    if (populate) query = query.populate(populate);
    if (session) query = query.session(session);
    return query.exec();
  }

  async updateById(id, update, { session = null, newDoc = true } = {}) {
    const options = { new: newDoc, runValidators: true };
    if (session) options.session = session;
    return this.model.findOneAndUpdate(this._withActiveFilter({ _id: id }), update, options).exec();
  }

  async softDeleteById(id, session = null) {
    if (!this.supportsSoftDelete) {
      return this.model.findByIdAndDelete(id, session ? { session } : undefined).exec();
    }
    return this.updateById(id, { deletedAt: new Date() }, { session });
  }

  async findPaginated({
    filter = {},
    page = 1,
    limit = 20,
    sort = { createdAt: -1 },
    select = null,
    populate = null
  } = {}) {
    const activeFilter = this._withActiveFilter(filter);
    const skip = (page - 1) * limit;

    let findQuery = this.model.find(activeFilter).sort(sort).skip(skip).limit(limit);
    if (select) findQuery = findQuery.select(select);
    if (populate) findQuery = findQuery.populate(populate);

    const [items, total] = await Promise.all([
      findQuery.exec(),
      this.model.countDocuments(activeFilter).exec()
    ]);

    return {
      items,
      meta: buildPaginationMeta({ page, limit, total })
    };
  }

  async findByIdForCompany(id, companyId, options = {}) {
    return this.findOne({ _id: id, companyId }, options);
  }

  async findOneForCompany(companyId, filter = {}, options = {}) {
    return this.findOne({ ...filter, companyId }, options);
  }

  async updateByIdForCompany(id, companyId, update, { session = null, newDoc = true } = {}) {
    const options = { new: newDoc, runValidators: true };
    if (session) options.session = session;
    return this.model
      .findOneAndUpdate(this._withActiveFilter({ _id: id, companyId }), update, options)
      .exec();
  }

  async softDeleteByIdForCompany(id, companyId, session = null) {
    if (!this.supportsSoftDelete) {
      return this.model
        .findOneAndDelete({ _id: id, companyId }, session ? { session } : undefined)
        .exec();
    }
    return this.updateByIdForCompany(id, companyId, { deletedAt: new Date() }, { session });
  }

  async findPaginatedForCompany(companyId, options = {}) {
    return this.findPaginated({
      ...options,
      filter: { ...(options.filter || {}), companyId }
    });
  }
}
