# ExportMate AI – Phase 2 Architecture & Implementation Plan

## 1. Existing Phase 1 Architecture Analysis

Inspection of the Phase 1 backend confirms the following established architecture and conventions:
- **Runtime & Stack**: Node.js (>=20) with ES Modules (`"type": "module"`), Express 4, Mongoose 8, Zod 3, Pino logging, Vitest + Supertest.
- **Layering**: `routes -> middleware (authenticate, validate, resolveTenantContext, requirePermissions) -> controllers (thin, asyncHandler) -> services (business logic, transactions, auditService) -> repositories (BaseRepository) -> models (Mongoose)`.
- **Tenant Isolation**: `resolveTenantContext({ source: 'header' })` reads `x-company-id`, validates the ObjectId, verifies the `Company` is `ACTIVE`, and loads the authenticated user's `ACTIVE` `Membership` from MongoDB, attaching `req.companyContext = { companyId, company, role, permissions, membershipId, isPlatformSuperAdmin }`. Request bodies never supply `companyId` or `role`.
- **RBAC**: `requirePermissions(...)` in `src/middleware/authorize.js` checks `req.companyContext.permissions` computed by `getEffectivePermissions(role, customPermissions)`. `src/constants/roles.js` already pre-declared `BUYERS_*`, `SUPPLIERS_*`, `PRODUCTS_*`, `ENQUIRIES_*`, `QUOTATIONS_*`, `ORDERS_*`, and `SHIPMENTS_*` read/write keys, which Phase 2 expands cleanly with granular delete, approve, convert, assign, confirm, and financial-view permissions without altering Phase 1 behavior.
- **Audit & Transactions**: `auditService.record(...)` writes immutable `AuditLog` entries; `runInTransaction(...)` executes work inside a Mongoose `ClientSession` transaction when connected to a replica set / mongos and gracefully executes with `session = null` on standalone local MongoDB.
- **Error & Response Contract**: `sendSuccess` / `sendCreated` return `{ success: true, message, data, meta? }`; `errorHandler` normalizes `ApiError`, Mongoose duplicate key (`409`), validation (`422`), and cast errors (`400`) into `{ success: false, error: { code, message, details? }, requestId }`.

---

## 2. Database Schema Design & Relationships

```text
Company (Phase 1)
  ├── Buyers (buyers)
  ├── Suppliers (suppliers)
  ├── Products (products)
  ├── Enquiries (enquiries) ──► buyerId, products[].productId, assignedTo
  │     └── Quotations (quotations) ──► enquiryId, buyerId, quotationGroupId, products[].productId
  │           └── Orders (orders) ──► quotationId, buyerId, products[].productId
  │                 └── Shipments (shipments) ──► orderId, buyerId, products[].productId
  │                       └── ShipmentMilestones (shipment_milestones) ──► shipmentId
  └── Counters (counters) ──► atomic per-company sequential business numbers
```

### Key Integrity & Indexing Rules
1. Every business entity stores `companyId` (indexed) and `deletedAt` (soft-delete filter).
2. All referenced IDs (`buyerId`, `productId`, `assignedTo`, `enquiryId`, `quotationId`, `orderId`, `shipmentId`) are verified to exist, be non-deleted, and belong to the same `companyId` before persistence.
3. Unique business numbers (`enquiryNumber`, `quotationNumber`, `orderNumber`, `shipmentNumber`) are generated atomically per company via the `Counter` collection (`findOneAndUpdate` `$inc`) and enforced by partial unique compound indexes `{ companyId: 1, <numberField>: 1 }` (`deletedAt: null`).
4. Quotation versions share a `quotationGroupId` and have a unique compound index `{ companyId: 1, quotationGroupId: 1, version: 1 }` (`deletedAt: null`).
5. Buyer duplicate prevention checks company-scoped normalized `email`, `businessRegistrationNumber`, `taxIdentificationNumber`, or `(buyerName + companyName + country)` to prevent duplicate active buyer records without assuming email is always present or sole identifier.
6. Product HS code candidates (`hsCodeCandidates`) remain strictly separated from `selectedHsCode` and `hsCodeReviewStatus` (`UNREVIEWED | PENDING_REVIEW | REVIEWED | VERIFIED`).

---

## 3. API Route Design (`/api/v1`)

All business routes require `authenticate` + `resolveTenantContext({ source: 'header', optionalForSuperAdmin: false })` + `requirePermissions(...)`.

- **Buyers (`/buyers`)**: `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `GET /:id/activities`
- **Suppliers (`/suppliers`)**: `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `GET /:id/activities`
- **Products (`/products`)**: `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`
- **Enquiries (`/enquiries`)**: `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `POST /:id/convert-to-quotation`
- **Quotations (`/quotations`)**: `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `POST /:id/approve`, `POST /:id/reject`, `POST /:id/convert-to-order`, `GET /:id/versions`
- **Orders (`/orders`)**: `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `POST /:id/compare-po`, `POST /:id/confirm`, `GET /:id/shipments`
- **Shipments (`/shipments`)**: `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `POST /:id/milestones`, `GET /:id/milestones`, `PATCH /:id/milestones/:milestoneId`, `GET /:id/activities`

---

## 4. Deterministic Business & Financial Rules

1. **Monetary Arithmetic (`decimal.js`)**:
   - Line total = `quantity * unitPrice` (minus line discount if provided).
   - Subtotal = sum of line totals.
   - Quotation/Order discount = `PERCENTAGE` (`subtotal * value / 100`) or `FIXED` (`value`), validated not to exceed subtotal.
   - Additional charges = sum of positive charge items.
   - Taxable base = `subtotal - discountAmount + additionalChargesTotal` (or pre-tax charges), `taxAmount = taxableBase * taxRate / 100` (or fixed tax amount).
   - `totalAmount = subtotal - discountAmount + additionalChargesTotal + taxAmount`.
   - All calculations round to 2 decimal places (`Decimal.ROUND_HALF_UP`).
2. **State Machine Validation**:
   - **Enquiry**: `NEW`, `UNDER_REVIEW`, `NEEDS_INFORMATION`, `READY_FOR_QUOTATION`, `QUOTATION_CREATED`, `ON_HOLD`, `REJECTED`, `CONVERTED_TO_ORDER`, `CLOSED`. Invalid transitions return `422`.
   - **Quotation**: `DRAFT`, `UNDER_REVIEW`, `APPROVED`, `SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CONVERTED_TO_ORDER`. Only `DRAFT`/`UNDER_REVIEW` can be approved/rejected; only `ACCEPTED` (unexpired) can be converted to an Order. Approved/Sent quotations are immutable; edits require creating a new version (`createNewVersion: true`).
   - **Order**: `DRAFT`, `PO_RECEIVED`, `UNDER_REVIEW`, `NEEDS_CLARIFICATION`, `CONFIRMED`, `PROCUREMENT`, `READY_FOR_SHIPMENT`, `PARTIALLY_SHIPPED`, `SHIPPED`, `COMPLETED`, `CANCELLED`. `compare-po` deterministically compares Buyer PO inputs against the linked Quotation (currency, incoterm, delivery date, line-item products, quantities, unit prices, total amount) and stores the comparison report without mutating the accepted quotation snapshot.
   - **Shipment**: `DRAFT`, `DOCUMENTATION_PENDING`, `READY_FOR_REVIEW`, `READY_FOR_DISPATCH`, `BOOKED`, `CUSTOMS_PROCESSING`, `DISPATCHED`, `IN_TRANSIT`, `ARRIVED`, `DELIVERED`, `COMPLETED`, `ON_HOLD`, `CANCELLED`. Creating from an order verifies the order belongs to the same company and is confirmed/dispatch-eligible.

---

## 5. Role & Permission Matrix (Phase 2 Extensions)

| Capability | `COMPANY_OWNER` / `COMPANY_ADMIN` | `EXPORTER_OPERATOR` | `DOCUMENTATION_EXECUTIVE` | `REVIEWER_APPROVER` |
| --- | --- | --- | --- | --- |
| Buyers / Suppliers / Products Read | Yes | Yes | Yes | Yes |
| Buyers / Suppliers / Products Write | Yes | Yes | No | No |
| Enquiries Read / Write / Assign / Convert | Yes | Yes | No | Read only (no assign/convert) |
| Quotations Read / Write / Convert | Yes | Yes | No | Read only (no write/convert) |
| Quotations Approve / Reject | Yes | No | No | Yes |
| Orders Read / Write / Confirm / Compare PO | Yes | Yes | Read only | Read only |
| Shipments Read / Write / Milestones | Yes | Yes | Yes | Read only |
| Delete Business Records | Yes | No | No | No |
| View Financial Amounts | Yes | Yes | Redacted on reads | Yes |

`PLATFORM_SUPER_ADMIN` retains full access across all permissions when operating with a valid `x-company-id` context.

---

## 6. Implementation & Testing Sequence

1. Install `decimal.js`; extend `constants/roles.js`, `constants/statuses.js`, `constants/auditActions.js`, `BaseRepository`, `Counter` model, `utils/money.js`, `utils/numberGenerator.js`.
2. Implement and test **Buyers** (`tests/integration/buyers.test.js`).
3. Implement and test **Suppliers** (`tests/integration/suppliers.test.js`) and **Products** (`tests/integration/products.test.js`).
4. Implement and test **Enquiries** (`tests/integration/enquiries.test.js`) and **Quotations** (`tests/integration/quotations.test.js` + `tests/unit/money.test.js`).
5. Implement and test **Orders** (`tests/integration/orders.test.js`) and **Shipments** (`tests/integration/shipments.test.js`).
6. Update `src/config/swagger.js` and `README.md`, run full Phase 1 + Phase 2 regression suite, verify server startup and database indexes.
