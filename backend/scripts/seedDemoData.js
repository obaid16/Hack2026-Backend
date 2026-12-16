import 'dotenv/config';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../src/config/environment.js';
import { Reminder } from '../src/models/Reminder.js';
import { notificationService } from '../src/services/automation/notification.service.js';
import { buyerService } from '../src/services/buyer.service.js';
import { companyService } from '../src/services/company.service.js';
import { enquiryService } from '../src/services/enquiry.service.js';
import { orderService } from '../src/services/order.service.js';
import { productService } from '../src/services/product.service.js';
import { quotationService } from '../src/services/quotation.service.js';
import { shipmentService } from '../src/services/shipment.service.js';
import { supplierService } from '../src/services/supplier.service.js';

const BASE_URL = `http://127.0.0.1:${env.PORT || 5000}/api/v1`;

const DEMO_USER = {
  name: 'Tamanna Ansari',
  email: 'tamanna@greenfuturetech.com',
  password: process.env.DEMO_USER_PASSWORD || 'ExportMate#2026',
};

const DEMO_COMPANIES = [
  'Green Future Tech Exports',
  'Deccan Agro Exports Pvt Ltd',
];

function createMinimalValidPdf(titleText) {
  const safeText = String(titleText).replace(/[()\\]/g, ' ');
  const contentStream = `BT /F1 12 Tf 48 740 Td (${safeText}) Tj ET`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj
4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
5 0 obj << /Length ${Buffer.byteLength(contentStream, 'utf8')} >>
stream
${contentStream}
endstream
endobj
xref
0 6
0000000000 65535 f 
0000000010 00000 n 
0000000060 00000 n 
0000000117 00000 n 
0000000246 00000 n 
0000000314 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
${365 + Buffer.byteLength(contentStream, 'utf8')}
%%EOF
`;
  return Buffer.from(pdf, 'utf8');
}

async function apiCall(path, { method = 'GET', token, companyId, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (companyId) headers['x-company-id'] = String(companyId);
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    throw new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

async function resetDemoRecords(db) {
  const demoUser = await db.collection('users').findOne({ email: DEMO_USER.email });
  const demoCompanies = await db
    .collection('companies')
    .find({ companyName: { $in: DEMO_COMPANIES } })
    .toArray();

  const companyIds = demoCompanies.map((c) => c._id);
  const cols = await db.listCollections().toArray();

  if (companyIds.length > 0) {
    for (const col of cols) {
      if (col.name.startsWith('system.')) continue;
      await db.collection(col.name).deleteMany({ companyId: { $in: companyIds } });
    }
    await db.collection('companies').deleteMany({ _id: { $in: companyIds } });
  }

  if (demoUser) {
    await db.collection('sessions').deleteMany({ userId: demoUser._id });
    await db.collection('memberships').deleteMany({ userId: demoUser._id });
    await db.collection('users').deleteOne({ _id: demoUser._id });
  }
}

async function seed() {
  const resetFlag = process.argv.includes('--reset');

  await mongoose.connect(env.MONGODB_URI);
  const db = mongoose.connection.db;

  try {
    // Verify backend API is reachable
    await apiCall('/health');

    if (resetFlag) {
      await resetDemoRecords(db);
      console.log('Reset previous demo records for tamanna@greenfuturetech.com.');
    }

    const existingUser = await db.collection('users').findOne({ email: DEMO_USER.email });
    const existingMainCompany = await db
      .collection('companies')
      .findOne({ companyName: DEMO_COMPANIES[0] });

    if (existingUser && existingMainCompany) {
      const buyerCount = await db
        .collection('buyers')
        .countDocuments({ companyId: existingMainCompany._id });
      const orderCount = await db
        .collection('orders')
        .countDocuments({ companyId: existingMainCompany._id });

      if (buyerCount >= 3 && orderCount >= 3) {
        console.log(
          `Demo data already present (${buyerCount} buyers, ${orderCount} orders). Pass --reset to recreate.`
        );
        return;
      }
    }

    // 1. Register or login demo exporter owner
    if (!existingUser) {
      await apiCall('/auth/register', {
        method: 'POST',
        body: {
          name: DEMO_USER.name,
          email: DEMO_USER.email,
          password: DEMO_USER.password,
        },
      });
    }

    const loginRes = await apiCall('/auth/login', {
      method: 'POST',
      body: { email: DEMO_USER.email, password: DEMO_USER.password },
    });
    const token = loginRes.data.tokens.accessToken;

    // 2. Create Secondary Company FIRST, then Primary Company (so newest membership[0] defaults to Green Future Tech Exports)
    const existingSecondaryCompany = await db
      .collection('companies')
      .findOne({ companyName: DEMO_COMPANIES[1] });
    let secondaryCompanyId = existingSecondaryCompany?._id?.toString() || null;
    if (!secondaryCompanyId) {
      const comp2Res = await apiCall('/companies', {
        method: 'POST',
        token,
        body: {
          companyName: 'Deccan Agro Exports Pvt Ltd',
          country: 'India',
          companyAddress: {
            line1: '8-2-293 Jubilee Hills Agri Plaza',
            city: 'Hyderabad',
            state: 'Telangana',
            postalCode: '500033',
            country: 'India',
          },
          businessIdentifiers: {
            iecCode: 'AABCD7781M',
            taxId: '36AABCD7781M1Z2',
          },
          settings: {
            defaultCurrency: 'USD',
            defaultIncoterm: 'CIF',
            timezone: 'Asia/Kolkata',
            documentPrefix: 'DAE',
          },
        },
      });
      secondaryCompanyId = comp2Res.data.company._id;
    }

    await new Promise((r) => setTimeout(r, 25));

    let primaryCompanyId = existingMainCompany?._id?.toString() || null;
    if (!primaryCompanyId) {
      const compRes = await apiCall('/companies', {
        method: 'POST',
        token,
        body: {
          companyName: 'Green Future Tech Exports',
          country: 'India',
          companyAddress: {
            line1: 'Plot 42, Export Promotion Park, MIDC Andheri East',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '400093',
            country: 'India',
          },
          businessIdentifiers: {
            iecCode: 'AABCG1234K',
            taxId: '27AABCG1234K1Z5',
            registrationNumber: 'CIN-U51909MH2021PTC362100',
          },
          settings: {
            defaultCurrency: 'USD',
            defaultIncoterm: 'FOB',
            timezone: 'Asia/Kolkata',
            documentPrefix: 'GFT',
          },
        },
      });
      primaryCompanyId = compRes.data.company._id;
    }

    // Seed one quick buyer + product in secondary workspace so workspace switching also shows real tenant isolation
    await apiCall('/buyers', {
      method: 'POST',
      token,
      companyId: secondaryCompanyId,
      body: {
        buyerName: 'Gulf Spice Wholesalers WLL',
        companyName: 'Gulf Spice Wholesalers WLL',
        email: 'imports@gulfspice.example.com',
        phone: '+973 1755 8820',
        country: 'Bahrain',
        city: 'Manama',
        address: 'Building 412, Mina Salman Industrial Area',
        status: 'ACTIVE',
      },
    });

    // 3. Seed Buyers in Primary Company
    const buyersPayload = [
      {
        buyerName: 'Al Noor Trading LLC',
        companyName: 'Al Noor Trading LLC',
        email: 'procurement@alnoor.example.com',
        phone: '+971 4 328 9900',
        country: 'United Arab Emirates',
        city: 'Dubai',
        address: 'Warehouse 18, Jebel Ali Free Zone',
        taxIdentificationNumber: 'TRN-100294810200003',
        contactPerson: {
          name: 'Tariq Al Mansoori',
          email: 'tariq@alnoor.example.com',
          phone: '+971 50 412 8821',
          designation: 'Head of Imports',
        },
        status: 'ACTIVE',
      },
      {
        buyerName: 'EuroLink Logistics GmbH',
        companyName: 'EuroLink Logistics GmbH',
        email: 'sourcing@eurolink.example.de',
        phone: '+49 40 729 8810',
        country: 'Germany',
        city: 'Hamburg',
        address: 'Speicherstadt Block Q, Am Sandtorkai 44',
        taxIdentificationNumber: 'DE312948271',
        contactPerson: {
          name: 'Lukas Weber',
          email: 'l.weber@eurolink.example.de',
          phone: '+49 170 982 3401',
          designation: 'Supply Chain Director',
        },
        status: 'ACTIVE',
      },
      {
        buyerName: 'Pacific Imports Co.',
        companyName: 'Pacific Imports Co. Ltd.',
        email: 'trade@pacificimports.example.jp',
        phone: '+81 3 5521 4410',
        country: 'Japan',
        city: 'Tokyo',
        address: '4-12-8 Ariake, Koto-ku',
        taxIdentificationNumber: 'JP-T40100011294',
        contactPerson: {
          name: 'Kenji Takahashi',
          email: 'k.takahashi@pacificimports.example.jp',
          phone: '+81 90 3312 7788',
          designation: 'Procurement Lead',
        },
        status: 'ACTIVE',
      },
      {
        buyerName: 'Nordic Apparel AB',
        companyName: 'Nordic Apparel AB',
        email: 'orders@nordicapparel.example.se',
        phone: '+46 8 501 2390',
        country: 'Sweden',
        city: 'Stockholm',
        address: 'Sveavagen 74, Vasastan',
        taxIdentificationNumber: 'SE556890112201',
        contactPerson: {
          name: 'Astrid Lindqvist',
          email: 'astrid@nordicapparel.example.se',
          phone: '+46 70 441 9912',
          designation: 'Merchandising Manager',
        },
        status: 'ACTIVE',
      },
    ];

    const buyers = [];
    for (const bp of buyersPayload) {
      const res = await apiCall('/buyers', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: bp,
      });
      buyers.push(res.data.buyer);
    }

    // 4. Seed Suppliers
    const suppliersPayload = [
      {
        supplierName: 'Shree Cotton & Yarns Pvt Ltd',
        companyName: 'Shree Cotton & Yarns Pvt Ltd',
        email: 'dispatch@shreecotton.example.in',
        phone: '+91 261 240 8890',
        country: 'India',
        city: 'Surat',
        address: 'Plot 19, Pandesara GIDC Textile Park',
        supplierCategory: 'Raw Textiles',
        paymentTerms: '30 Days Net',
        status: 'ACTIVE',
      },
      {
        supplierName: 'Oceanic Corrugated Packaging',
        companyName: 'Oceanic Packaging Solutions',
        email: 'sales@oceanicpack.example.in',
        phone: '+91 22 2768 4412',
        country: 'India',
        city: 'Navi Mumbai',
        address: 'Sector 4, Taloja Industrial Estate',
        supplierCategory: 'Export Packaging',
        paymentTerms: '15 Days Credit',
        status: 'ACTIVE',
      },
      {
        supplierName: 'SpiceCraft Growers Cooperative',
        companyName: 'SpiceCraft Exporters Ltd',
        email: 'exports@spicecraft.example.in',
        phone: '+91 484 221 9080',
        country: 'India',
        city: 'Kochi',
        address: 'Willingdon Island Logistics Park',
        supplierCategory: 'Agricultural Commodities',
        paymentTerms: '50% Advance / 50% Against BL',
        status: 'ACTIVE',
      },
    ];

    for (const sp of suppliersPayload) {
      await apiCall('/suppliers', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: sp,
      });
    }

    // 5. Seed Products
    const productsPayload = [
      {
        productName: 'Organic Cotton Poplin Fabric',
        SKU: 'SKU-TEX-104',
        description: 'GOTS-certified unbleached organic cotton poplin fabric for sustainable apparel manufacturing.',
        category: 'Textiles',
        material: '100% Organic Cotton',
        unitOfMeasurement: 'METER',
        countryOfOrigin: 'India',
        selectedHsCode: '5208.11',
        hsCodeReviewStatus: 'VERIFIED',
        hsCodeCandidates: [{ code: '5208.11', description: 'Unbleached plain cotton weave', confidence: 0.94, source: 'wco-reference' }],
        weight: { netWeight: 0.18, grossWeight: 0.21, unit: 'KG' },
        status: 'ACTIVE',
      },
      {
        productName: 'Organic Turmeric Powder Grade A',
        SKU: 'SKU-AGR-208',
        description: 'High-curcumin (5%+) single-origin Salem turmeric root powder packed in moisture-barrier kraft liners.',
        category: 'Agricultural',
        material: 'Curcuma Longa',
        unitOfMeasurement: 'KG',
        countryOfOrigin: 'India',
        selectedHsCode: '0910.30',
        hsCodeReviewStatus: 'VERIFIED',
        hsCodeCandidates: [{ code: '0910.30', description: 'Turmeric (curcuma)', confidence: 0.98, source: 'wco-reference' }],
        weight: { netWeight: 1, grossWeight: 1.06, unit: 'KG' },
        status: 'ACTIVE',
      },
      {
        productName: 'Handwoven Jute Carry Totes',
        SKU: 'SKU-HND-315',
        description: 'Eco-friendly laminated natural jute shopping totes with braided cotton handles.',
        category: 'Handicraft',
        material: 'Natural Jute & Cotton Webbing',
        unitOfMeasurement: 'PCS',
        countryOfOrigin: 'India',
        hsCodeReviewStatus: 'PENDING_REVIEW',
        hsCodeCandidates: [{ code: '4202.22', description: 'Handbags with outer surface of textile materials', confidence: 0.87, source: 'ai-assistant' }],
        weight: { netWeight: 0.24, grossWeight: 0.28, unit: 'KG' },
        status: 'ACTIVE',
      },
      {
        productName: 'Full-Grain Leather Messenger Bags',
        SKU: 'SKU-LTH-412',
        description: 'Vegetable-tanned buffalo hide 15-inch laptop messenger bags with brass hardware.',
        category: 'Leather Goods',
        material: 'Vegetable-Tanned Leather',
        unitOfMeasurement: 'PCS',
        countryOfOrigin: 'India',
        selectedHsCode: '4202.11',
        hsCodeReviewStatus: 'VERIFIED',
        hsCodeCandidates: [{ code: '4202.11', description: 'Trunks, briefcases and similar containers of leather', confidence: 0.92, source: 'wco-reference' }],
        weight: { netWeight: 1.15, grossWeight: 1.35, unit: 'KG' },
        status: 'ACTIVE',
      },
      {
        productName: '1121 Steam Basmati Rice Export Pack',
        SKU: 'SKU-AGR-501',
        description: 'Extra-long grain aged 1121 Basmati rice packed in 20 kg non-woven PP export sacks.',
        category: 'Agricultural',
        material: '1121 Basmati Rice',
        unitOfMeasurement: 'KG',
        countryOfOrigin: 'India',
        hsCodeReviewStatus: 'UNREVIEWED',
        weight: { netWeight: 20, grossWeight: 20.4, unit: 'KG' },
        status: 'ACTIVE',
      },
    ];

    const products = [];
    for (const pp of productsPayload) {
      const res = await apiCall('/products', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: pp,
      });
      products.push(res.data.product);
    }

    // 6. Seed Enquiries
    const enq1 = (
      await apiCall('/enquiries', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          buyerId: buyers[1]._id,
          enquirySource: 'EMAIL',
          destinationCountry: 'Germany',
          destinationPort: 'Hamburg',
          currency: 'USD',
          requestedIncoterm: 'FOB',
          priority: 'HIGH',
          paymentTerms: '30% Advance, 70% Against BL',
          description: 'Q4 recurring order for Organic Cotton Poplin Fabric rolls.',
          products: [
            {
              productId: products[0]._id,
              productName: products[0].productName,
              sku: products[0].SKU,
              requestedQuantity: 3500,
              unitOfMeasurement: 'METER',
              targetPrice: 4.5,
            },
          ],
        },
      })
    ).data.enquiry;

    await apiCall('/enquiries', {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
      body: {
        buyerId: buyers[2]._id,
        enquirySource: 'PORTAL',
        destinationCountry: 'Japan',
        destinationPort: 'Tokyo',
        currency: 'USD',
        requestedIncoterm: 'CIF',
        priority: 'MEDIUM',
        paymentTerms: 'Irrevocable L/C at Sight',
        description: 'Need organic certified turmeric shipment for January seasonal retail launch.',
        products: [
          {
            productId: products[1]._id,
            productName: products[1].productName,
            sku: products[1].SKU,
            requestedQuantity: 4200,
            unitOfMeasurement: 'KG',
            targetPrice: 6.2,
          },
        ],
      },
    });

    await apiCall('/enquiries', {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
      body: {
        buyerId: buyers[3]._id,
        enquirySource: 'DIRECT',
        destinationCountry: 'Sweden',
        destinationPort: 'Stockholm',
        currency: 'USD',
        requestedIncoterm: 'CIF',
        priority: 'URGENT',
        description: 'Trial air freight batch of handwoven jute carry totes.',
        products: [
          {
            productId: products[2]._id,
            productName: products[2].productName,
            sku: products[2].SKU,
            requestedQuantity: 1500,
            unitOfMeasurement: 'PCS',
            targetPrice: 5.4,
          },
        ],
      },
    });

    // 7. Seed Quotations (4 across lifecycle)
    const futureValid = new Date(Date.now() + 45 * 86400 * 1000).toISOString();

    const qt1 = (
      await apiCall('/quotations', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          enquiryId: enq1._id,
          buyerId: buyers[1]._id,
          validUntil: futureValid,
          currency: 'USD',
          incoterm: 'FOB',
          paymentTerms: '30% Advance, 70% Against BL',
          deliveryTerms: 'Within 25 days from PO confirmation, Nhava Sheva Port',
          lineItems: [
            {
              productId: products[0]._id,
              productName: products[0].productName,
              sku: products[0].SKU,
              hsCode: products[0].selectedHsCode,
              unitOfMeasurement: 'METER',
              quantity: 3500,
              unitPrice: 4.5,
            },
          ],
          additionalCharges: [{ label: 'Export Fumigation & Export Packing', amount: 450 }],
        },
      })
    ).data.quotation;
    await apiCall(`/quotations/${qt1._id}/approve`, {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
      body: { comment: 'Approved Q4 EuroLink pricing' },
    });

    const qtPending = (
      await apiCall('/quotations', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          buyerId: buyers[2]._id,
          validUntil: futureValid,
          currency: 'USD',
          incoterm: 'CIF',
          paymentTerms: 'Irrevocable L/C at Sight',
          lineItems: [
            {
              productId: products[1]._id,
              productName: products[1].productName,
              sku: products[1].SKU,
              hsCode: products[1].selectedHsCode,
              unitOfMeasurement: 'KG',
              quantity: 4200,
              unitPrice: 6.2,
            },
          ],
        },
      })
    ).data.quotation;
    await apiCall(`/quotations/${qtPending._id}`, {
      method: 'PATCH',
      token,
      companyId: primaryCompanyId,
      body: { status: 'UNDER_REVIEW' },
    });

    await apiCall('/quotations', {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
      body: {
        buyerId: buyers[3]._id,
        validUntil: futureValid,
        currency: 'USD',
        incoterm: 'CIF',
        paymentTerms: 'Net 30 Days',
        lineItems: [
          {
            productId: products[2]._id,
            productName: products[2].productName,
            sku: products[2].SKU,
            unitOfMeasurement: 'PCS',
            quantity: 1500,
            unitPrice: 5.4,
          },
        ],
      },
    });

    // 8. Seed 6 Historical & Active Orders across past 5 months + current month
    const now = new Date();
    const monthsAgoDate = (mAgo) => new Date(now.getFullYear(), now.getMonth() - mAgo, 14, 10, 0, 0);

    const orderDefinitions = [
      {
        monthsAgo: 5,
        buyer: buyers[0],
        product: products[3],
        qty: 320,
        unitPrice: 38,
        incoterm: 'FOB',
        poNumber: 'PO-ALNOOR-2026-071',
        status: 'COMPLETED',
      },
      {
        monthsAgo: 4,
        buyer: buyers[1],
        product: products[0],
        qty: 2800,
        unitPrice: 4.4,
        incoterm: 'FOB',
        poNumber: 'PO-EURO-2026-084',
        status: 'COMPLETED',
      },
      {
        monthsAgo: 3,
        buyer: buyers[2],
        product: products[1],
        qty: 3600,
        unitPrice: 6.1,
        incoterm: 'CIF',
        poNumber: 'PO-PAC-2026-092',
        status: 'SHIPPED',
      },
      {
        monthsAgo: 2,
        buyer: buyers[3],
        product: products[2],
        qty: 2400,
        unitPrice: 5.25,
        incoterm: 'CIF',
        poNumber: 'PO-NORDIC-2026-103',
        status: 'SHIPPED',
      },
      {
        monthsAgo: 1,
        buyer: buyers[0],
        product: products[4],
        qty: 12000,
        unitPrice: 1.65,
        incoterm: 'FOB',
        poNumber: 'PO-ALNOOR-2026-118',
        status: 'READY_FOR_SHIPMENT',
      },
      {
        monthsAgo: 0,
        buyer: buyers[1],
        product: products[0],
        qty: 3500,
        unitPrice: 4.5,
        quotationId: qt1._id,
        incoterm: 'FOB',
        poNumber: 'PO-EURO-2026-129',
        status: 'CONFIRMED',
      },
    ];

    const createdOrders = [];
    for (const def of orderDefinitions) {
      const ordDate = monthsAgoDate(def.monthsAgo);
      const ordRes = await apiCall('/orders', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          buyerId: def.buyer._id,
          ...(def.quotationId ? { quotationId: def.quotationId } : {}),
          purchaseOrderNumber: def.poNumber,
          purchaseOrderDate: ordDate.toISOString(),
          currency: 'USD',
          incoterm: def.incoterm,
          paymentTerms: '30% Advance, 70% Against BL',
          requestedDeliveryDate: new Date(ordDate.getTime() + 25 * 86400 * 1000).toISOString(),
          lineItems: [
            {
              productId: def.product._id,
              productName: def.product.productName,
              sku: def.product.SKU,
              hsCode: def.product.selectedHsCode || '',
              unitOfMeasurement: def.product.unitOfMeasurement,
              quantity: def.qty,
              unitPrice: def.unitPrice,
            },
          ],
        },
      });
      const order = ordRes.data.order;
      await apiCall(`/orders/${order._id}/confirm`, {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: { note: 'Confirmed export purchase order' },
      });
      // Keep order eligible for shipment creation; finalize historical order statuses after shipments are linked
      if (def.monthsAgo > 0) {
        await db
          .collection('orders')
          .updateOne({ _id: new mongoose.Types.ObjectId(order._id) }, { $set: { createdAt: ordDate, updatedAt: ordDate } });
      }
      createdOrders.push({ order, def, ordDate });
    }

    // 9. Seed 5 Global Shipments across DELIVERED / IN_TRANSIT / CUSTOMS_PROCESSING / DRAFT
    const SHIPMENT_CHAIN = [
      'DRAFT',
      'READY_FOR_REVIEW',
      'READY_FOR_DISPATCH',
      'CUSTOMS_PROCESSING',
      'DISPATCHED',
      'IN_TRANSIT',
      'ARRIVED',
      'DELIVERED',
    ];

    const shipmentSpecs = [
      {
        orderIdx: 0,
        originPort: 'Nhava Sheva',
        destinationPort: 'Jebel Ali',
        destinationCountry: 'United Arab Emirates',
        mode: 'SEA',
        carrier: 'Maersk Line',
        status: 'DELIVERED',
        etaDaysOffset: -35,
      },
      {
        orderIdx: 1,
        originPort: 'Nhava Sheva',
        destinationPort: 'Hamburg',
        destinationCountry: 'Germany',
        mode: 'SEA',
        carrier: 'Hapag-Lloyd',
        status: 'IN_TRANSIT',
        etaDaysOffset: 9,
      },
      {
        orderIdx: 2,
        originPort: 'Chennai Port',
        destinationPort: 'Tokyo Port',
        destinationCountry: 'Japan',
        mode: 'SEA',
        carrier: 'ONE Line',
        status: 'IN_TRANSIT',
        etaDaysOffset: 14,
      },
      {
        orderIdx: 3,
        originPort: 'Mumbai Air Cargo',
        destinationPort: 'Stockholm Arlanda',
        destinationCountry: 'Sweden',
        mode: 'AIR',
        carrier: 'Lufthansa Cargo',
        status: 'CUSTOMS_PROCESSING',
        etaDaysOffset: 3,
      },
      {
        orderIdx: 4,
        originPort: 'Mundra Port',
        destinationPort: 'Singapore PSA',
        destinationCountry: 'Singapore',
        mode: 'SEA',
        carrier: 'MSC',
        status: 'DRAFT',
        etaDaysOffset: 24,
      },
    ];

    const createdShipments = [];
    for (const sp of shipmentSpecs) {
      const { order, def } = createdOrders[sp.orderIdx];
      const etaDate = new Date(now.getTime() + sp.etaDaysOffset * 86400 * 1000);
      const shpRes = await apiCall('/shipments', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          orderId: order._id,
          buyerId: def.buyer._id,
          originCountry: 'India',
          destinationCountry: sp.destinationCountry,
          originPort: sp.originPort,
          destinationPort: sp.destinationPort,
          transportMode: sp.mode,
          carrierName: sp.carrier,
          incoterm: def.incoterm,
          currency: 'USD',
          expectedDepartureDate: new Date(etaDate.getTime() - 18 * 86400 * 1000).toISOString(),
          expectedArrivalDate: etaDate.toISOString(),
          products: [
            {
              productId: def.product._id,
              productName: def.product.productName,
              sku: def.product.SKU,
              hsCode: def.product.selectedHsCode || '',
              quantity: def.qty,
              unitOfMeasurement: def.product.unitOfMeasurement,
              unitPrice: def.unitPrice,
            },
          ],
          packageDetails: {
            totalPackages: 48,
            packageType: 'Export Pallets',
            totalNetWeight: 1200,
            totalGrossWeight: 1320,
            weightUnit: 'KG',
          },
        },
      });
      const shp = shpRes.data.shipment;
      const targetIdx = SHIPMENT_CHAIN.indexOf(sp.status);
      for (let idx = 1; idx <= targetIdx; idx += 1) {
        await apiCall(`/shipments/${shp._id}`, {
          method: 'PATCH',
          token,
          companyId: primaryCompanyId,
          body: { shipmentStatus: SHIPMENT_CHAIN[idx] },
        });
      }
      await apiCall(`/shipments/${shp._id}/milestones`, {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          milestoneType: 'CUSTOMS_FILING',
          description: `Export shipping bill filed at ${sp.originPort}`,
          plannedDate: new Date(etaDate.getTime() - 19 * 86400 * 1000).toISOString(),
          status: sp.status === 'DRAFT' ? 'PENDING' : 'COMPLETED',
        },
      });
      createdShipments.push(shp);
    }

    // Advance order lifecycle statuses sequentially now that shipments are linked
    const ORDER_STEPS = {
      CONFIRMED: [],
      READY_FOR_SHIPMENT: ['READY_FOR_SHIPMENT'],
      SHIPPED: ['READY_FOR_SHIPMENT', 'SHIPPED'],
      COMPLETED: ['READY_FOR_SHIPMENT', 'SHIPPED', 'COMPLETED'],
    };
    for (const { order, def, ordDate } of createdOrders) {
      const steps = ORDER_STEPS[def.status] || [];
      for (const st of steps) {
        await apiCall(`/orders/${order._id}`, {
          method: 'PATCH',
          token,
          companyId: primaryCompanyId,
          body: { orderStatus: st },
        });
      }
      if (def.monthsAgo > 0 && steps.length > 0) {
        await db
          .collection('orders')
          .updateOne({ _id: new mongoose.Types.ObjectId(order._id) }, { $set: { createdAt: ordDate, updatedAt: ordDate } });
      }
    }

    // 10. Upload 2 Sample Commercial PDFs + trigger Document Processing
    const latestOrder = createdOrders[5].order;
    const latestShipment = createdShipments[1];

    const pdfUploads = [
      {
        fileName: 'PO-EURO-2026-129.pdf',
        category: 'PURCHASE_ORDER',
        entityType: 'ORDER',
        entityId: latestOrder._id,
        title: 'EuroLink Purchase Order PO-EURO-2026-129',
        text: 'PURCHASE ORDER PO-EURO-2026-129 Buyer EuroLink Logistics GmbH Hamburg Germany Qty 3500 METER Organic Cotton Poplin Price USD 4.50 Total USD 16200 FOB',
      },
      {
        fileName: 'Packing-List-SHP-Hamburg.pdf',
        category: 'PACKING_LIST',
        entityType: 'SHIPMENT',
        entityId: latestShipment._id,
        title: 'Packing List Hamburg Consignment',
        text: 'PACKING LIST Consignee EuroLink Logistics GmbH Total Packages 48 Export Pallets Net Weight 1200 KG Gross Weight 1320 KG',
      },
    ];

    for (const docSpec of pdfUploads) {
      const buf = createMinimalValidPdf(docSpec.text);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      const intentRes = await apiCall('/documents/upload-intent', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          originalFileName: docSpec.fileName,
          mimeType: 'application/pdf',
          fileSize: buf.length,
          category: docSpec.category,
          entityType: docSpec.entityType,
          entityId: docSpec.entityId,
          documentTitle: docSpec.title,
          expectedChecksumSHA256: sha256,
          allowDuplicate: true,
        },
      });

      const docId = intentRes.data.document._id;
      const uploadUrl = intentRes.data.upload?.uploadUrl || `${BASE_URL}/documents/${docId}/upload-content`;
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-company-id': primaryCompanyId,
          'Content-Type': 'application/pdf',
        },
        body: buf,
      });
      if (!putRes.ok) {
        throw new Error(`Upload PUT failed for ${docSpec.fileName}: ${putRes.status}`);
      }

      await apiCall(`/documents/${docId}/complete-upload`, {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: { versionNumber: 1, expectedChecksumSHA256: sha256, allowDuplicate: true },
      });

      try {
        await apiCall(`/document-processing/documents/${docId}/process`, {
          method: 'POST',
          token,
          companyId: primaryCompanyId,
          body: { versionNumber: 1 },
        });
      } catch (err) {
        console.warn(`AI processing skipped/queued note for ${docSpec.fileName}: ${err.message}`);
      }
    }

    // 11. Generate all 4 core export document drafts (graceful catch if Chromium headless is absent)
    for (const docType of [
      'PROFORMA_INVOICE',
      'COMMERCIAL_INVOICE',
      'PACKING_LIST',
      'CERTIFICATE_OF_ORIGIN_DRAFT',
    ]) {
      try {
        await apiCall('/document-generation/generate', {
          method: 'POST',
          token,
          companyId: primaryCompanyId,
          body: {
            documentType: docType,
            sourceEntityType: 'ORDER',
            sourceEntityId: latestOrder._id,
            saveIncompleteDraft: true,
          },
        });
      } catch (err) {
        console.warn(`Document generation note (${docType}): ${err.message}`);
      }
    }

    // 12. Run Cross-Document Validation on Active Order & Shipment
    await apiCall('/validations/runs', {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
      body: {
        validationProfile: 'PRE_SHIPMENT_REVIEW',
        sourceEntityType: 'SHIPMENT',
        sourceEntityId: latestShipment._id,
        executeSynchronously: true,
      },
    });
    await apiCall('/validations/runs', {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
      body: {
        validationProfile: 'PURCHASE_ORDER_REVIEW',
        sourceEntityType: 'ORDER',
        sourceEntityId: latestOrder._id,
        executeSynchronously: true,
      },
    });

    // 13. Export Intelligence: HS Recommendation, Compliance Assessment, Cost Estimate, Risk Assessment
    try {
      await apiCall('/intelligence/hs-codes/recommend', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: { productId: products[2]._id, destinationCountry: 'Sweden' },
      });
      await apiCall('/intelligence/compliance/assess', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          productId: products[0]._id,
          shipmentId: latestShipment._id,
          hsCode: '5208.11',
          originCountry: 'India',
          destinationCountry: 'Germany',
        },
      });
      await apiCall('/intelligence/cost-estimates', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          orderId: latestOrder._id,
          productId: products[0]._id,
          quantity: 3500,
          incoterm: 'FOB',
          costCurrency: 'INR',
          sellingCurrency: 'USD',
          sellingPriceTotal: 16200,
          manualExchangeRate: 84.5,
          exportCosts: {
            productCost: 920000,
            packagingCost: 28000,
            inlandTransportation: 19500,
            portHandling: 14000,
            documentationFees: 4500,
          },
        },
      });
      await apiCall('/intelligence/risk-assessments', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          sourceEntityType: 'SHIPMENT',
          sourceEntityId: latestShipment._id,
          destinationCountry: 'Germany',
        },
      });
      await apiCall('/intelligence/market-research', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: {
          productId: products[0]._id,
          hsCode: '5208.11',
          originCountry: 'India',
          destinationCountries: ['Germany', 'United Arab Emirates', 'Japan'],
        },
      });
    } catch (err) {
      console.warn(`Intelligence seed note: ${err.message}`);
    }

    // 14. Automation: Reminders + Active Workflow Rule
    const remindersPayload = [
      {
        reminderType: 'MISSING_DOCUMENT',
        title: 'Submit Chamber COO Application for Hamburg Shipment',
        notes: 'Verify origin statement before submitting Certificate of Origin draft.',
        dueAt: new Date(now.getTime() + 2 * 86400 * 1000).toISOString(),
        relatedEntityType: 'Shipment',
        relatedEntityId: latestShipment._id,
      },
      {
        reminderType: 'QUOTATION_APPROVAL',
        title: 'Approve Pacific Imports Turmeric Quotation',
        notes: 'CIF Tokyo quote awaiting final logistics margin sign-off.',
        dueAt: new Date(now.getTime() + 3 * 86400 * 1000).toISOString(),
        relatedEntityType: 'Quotation',
        relatedEntityId: qtPending._id,
      },
      {
        reminderType: 'SHIPMENT_DEPARTURE',
        title: 'Confirm Nhava Sheva VGM Cut-off',
        notes: 'Container gate-in closes Friday 18:00 IST.',
        dueAt: new Date(now.getTime() + 5 * 86400 * 1000).toISOString(),
        relatedEntityType: 'Shipment',
        relatedEntityId: createdShipments[4]._id,
      },
    ];

    for (const rm of remindersPayload) {
      await apiCall('/reminders', {
        method: 'POST',
        token,
        companyId: primaryCompanyId,
        body: rm,
      });
    }

    const wfRes = await apiCall('/automation/workflows', {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
      body: {
        name: 'Quotation Approval SLA Alert',
        description: 'Notify export operations team when high-value quotations enter review.',
        trigger: 'QUOTATION_CREATED',
        actions: [
          {
            actionType: 'CREATE_NOTIFICATION',
            config: {
              category: 'QUOTATION_APPROVAL_REQUIRED',
              title: 'New Quotation Queued for Review',
              message: 'Verify pricing and Incoterm terms prior to buyer dispatch.',
            },
          },
        ],
      },
    });
    await apiCall(`/automation/workflows/${wfRes.data.workflow._id}/activate`, {
      method: 'POST',
      token,
      companyId: primaryCompanyId,
    });

    const primaryOwnerId = new mongoose.Types.ObjectId(loginRes.data.user._id);
    const primaryCompObjId = new mongoose.Types.ObjectId(primaryCompanyId);
    const demoNotifications = [
      {
        category: 'VALIDATION_ISSUE_DETECTED',
        priority: 'HIGH',
        title: 'Pre-Shipment Validation Completed',
        message: 'Hamburg shipment SHP-2026-00002 validation completed; inspect summary findings before final dispatch.',
        relatedEntityType: 'Shipment',
        relatedEntityId: String(latestShipment._id),
        dedupKey: `demo-val-${primaryCompanyId}`,
      },
      {
        category: 'QUOTATION_APPROVAL_REQUIRED',
        priority: 'NORMAL',
        title: 'Quotation Awaiting Review',
        message: 'Quotation QT-2026-00002 for Pacific Imports Co. ($26,040.00 CIF Tokyo) is ready for approval.',
        relatedEntityType: 'Quotation',
        relatedEntityId: String(qtPending._id),
        dedupKey: `demo-qt-${primaryCompanyId}`,
      },
      {
        category: 'SHIPMENT_STATUS_CHANGED',
        priority: 'NORMAL',
        title: 'Customs Clearance Update (Sweden)',
        message: 'Stockholm Air Cargo SHP-2026-00004 is currently in customs processing.',
        relatedEntityType: 'Shipment',
        relatedEntityId: String(createdShipments[3]._id),
        dedupKey: `demo-shp-${primaryCompanyId}`,
      },
    ];
    for (const notif of demoNotifications) {
      await notificationService.createNotification({
        companyId: primaryCompObjId,
        userId: primaryOwnerId,
        ...notif,
      });
    }

    // 15. Populate any existing user account (such as test@gmail.com) that currently has zero companies
    await seedEmptyExistingAccounts(db);

    console.log('Seeded ExportMate AI Demo Workspace successfully:');
    console.log(`- User: ${DEMO_USER.email}`);
    console.log(`- Primary Company: Green Future Tech Exports (${primaryCompanyId})`);
    console.log(`- Secondary Company: Deccan Agro Exports Pvt Ltd (${secondaryCompanyId})`);
    console.log(`- Buyers: ${buyers.length}, Products: ${products.length}, Orders: ${createdOrders.length}, Shipments: ${createdShipments.length}`);
  } finally {
    await mongoose.disconnect();
  }
}

async function seedEmptyExistingAccounts(db) {
  const realUsers = await db
    .collection('users')
    .find({ email: { $ne: DEMO_USER.email, $not: /@exportmate\.test$/i } })
    .toArray();

  for (const userDoc of realUsers) {
    const activeMemberships = await db
      .collection('memberships')
      .find({ userId: userDoc._id, status: 'ACTIVE' })
      .toArray();

    const uid = userDoc._id;
    let cid = activeMemberships[0]?.companyId || null;
    if (cid) {
      const existingBuyers = await db.collection('buyers').countDocuments({ companyId: cid });
      const existingOrders = await db.collection('orders').countDocuments({ companyId: cid });
      if (existingBuyers > 0 || existingOrders > 0) continue;
    } else {
      const createdCompanyRes = await companyService.createCompany({
        userId: uid,
        payload: {
          companyName: 'Apex Global Exports Ltd',
          country: 'India',
          companyAddress: {
            line1: 'Level 5, Trade Tower BKC',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '400051',
            country: 'India',
          },
          businessIdentifiers: {
            iecCode: 'AABCA9012M',
            taxId: '27AABCA9012M1Z8',
          },
          settings: {
            defaultCurrency: 'USD',
            defaultIncoterm: 'FOB',
            timezone: 'Asia/Kolkata',
            documentPrefix: 'AGE',
          },
        },
      });
      cid = createdCompanyRes.company._id;
    }

    const b1 = await buyerService.createBuyer({
      companyId: cid,
      userId: uid,
      payload: {
        buyerName: 'Al Noor Trading LLC',
        companyName: 'Al Noor Trading LLC',
        email: 'imports@alnoor.example.com',
        country: 'United Arab Emirates',
        city: 'Dubai',
        status: 'ACTIVE',
      },
    });
    const b2 = await buyerService.createBuyer({
      companyId: cid,
      userId: uid,
      payload: {
        buyerName: 'Hanseatic Trade GmbH',
        companyName: 'Hanseatic Trade GmbH',
        email: 'orders@hanseatic.example.de',
        country: 'Germany',
        city: 'Hamburg',
        status: 'ACTIVE',
      },
    });
    const b3 = await buyerService.createBuyer({
      companyId: cid,
      userId: uid,
      payload: {
        buyerName: 'Tokyo Fine Foods KK',
        companyName: 'Tokyo Fine Foods KK',
        email: 'sourcing@tokyofoods.example.jp',
        country: 'Japan',
        city: 'Tokyo',
        status: 'ACTIVE',
      },
    });

    await supplierService.createSupplier({
      companyId: cid,
      userId: uid,
      payload: {
        supplierName: 'Vardhman Looms Pvt Ltd',
        country: 'India',
        city: 'Surat',
        supplierCategory: 'Textiles',
        status: 'ACTIVE',
      },
    });

    const p1 = await productService.createProduct({
      companyId: cid,
      userId: uid,
      payload: {
        productName: 'Organic Cotton Canvas',
        SKU: 'AGE-TEX-101',
        category: 'Textiles',
        unitOfMeasurement: 'METER',
        countryOfOrigin: 'India',
        selectedHsCode: '5208.11',
        hsCodeReviewStatus: 'VERIFIED',
        status: 'ACTIVE',
      },
    });
    const p2 = await productService.createProduct({
      companyId: cid,
      userId: uid,
      payload: {
        productName: 'Assam Orthodox Tea Leaves',
        SKU: 'AGE-AGR-202',
        category: 'Agricultural',
        unitOfMeasurement: 'KG',
        countryOfOrigin: 'India',
        selectedHsCode: '0902.40',
        hsCodeReviewStatus: 'VERIFIED',
        status: 'ACTIVE',
      },
    });
    const p3 = await productService.createProduct({
      companyId: cid,
      userId: uid,
      payload: {
        productName: 'Artisan Woven Jute Baskets',
        SKU: 'AGE-HND-303',
        category: 'Handicraft',
        unitOfMeasurement: 'PCS',
        countryOfOrigin: 'India',
        hsCodeReviewStatus: 'PENDING_REVIEW',
        status: 'ACTIVE',
      },
    });

    const enqPerms = new Set(['enquiries:write', 'enquiries:assign']);
    const enq = await enquiryService.createEnquiry({
      companyId: cid,
      userId: uid,
      permissions: enqPerms,
      payload: {
        buyerId: b2._id,
        enquirySource: 'EMAIL',
        destinationCountry: 'Germany',
        destinationPort: 'Hamburg',
        currency: 'USD',
        requestedIncoterm: 'FOB',
        priority: 'HIGH',
        products: [
          {
            productId: p1._id,
            productName: p1.productName,
            sku: p1.SKU,
            requestedQuantity: 2500,
            unitOfMeasurement: 'METER',
            targetPrice: 5.0,
          },
        ],
      },
    });

    const qt = await quotationService.createQuotation({
      companyId: cid,
      userId: uid,
      payload: {
        enquiryId: enq._id,
        buyerId: b2._id,
        validUntil: new Date(Date.now() + 30 * 86400 * 1000),
        currency: 'USD',
        incoterm: 'FOB',
        lineItems: [
          {
            productId: p1._id,
            productName: p1.productName,
            sku: p1.SKU,
            hsCode: p1.selectedHsCode,
            unitOfMeasurement: 'METER',
            quantity: 2500,
            unitPrice: 5.0,
          },
        ],
      },
    });
    await quotationService.approveQuotation({
      companyId: cid,
      quotationId: qt._id,
      userId: uid,
      comment: 'Approved starter quote',
    });

    const now = new Date();
    const orderSpecs = [
      { monthsAgo: 3, buyer: b1, prod: p2, qty: 1800, price: 8.5, dest: 'United Arab Emirates', port: 'Jebel Ali', shpStatus: 'DELIVERED' },
      { monthsAgo: 2, buyer: b3, prod: p3, qty: 1500, price: 7.2, dest: 'Japan', port: 'Tokyo Port', shpStatus: 'IN_TRANSIT' },
      { monthsAgo: 1, buyer: b2, prod: p1, qty: 2200, price: 4.8, dest: 'Germany', port: 'Hamburg', shpStatus: 'IN_TRANSIT' },
      { monthsAgo: 0, buyer: b2, prod: p1, qty: 2500, price: 5.0, quotationId: qt._id, dest: 'Germany', port: 'Hamburg', shpStatus: 'DRAFT' },
    ];
    const SHP_STEPS = ['DRAFT', 'READY_FOR_REVIEW', 'READY_FOR_DISPATCH', 'CUSTOMS_PROCESSING', 'DISPATCHED', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED'];

    let latestShp = null;
    for (const sp of orderSpecs) {
      const ordDate = new Date(now.getFullYear(), now.getMonth() - sp.monthsAgo, 14, 10, 0, 0);
      const ord = await orderService.createOrder({
        companyId: cid,
        userId: uid,
        payload: {
          buyerId: sp.buyer._id,
          ...(sp.quotationId ? { quotationId: sp.quotationId } : {}),
          currency: 'USD',
          incoterm: 'FOB',
          lineItems: [
            {
              productId: sp.prod._id,
              productName: sp.prod.productName,
              sku: sp.prod.SKU,
              hsCode: sp.prod.selectedHsCode || '',
              unitOfMeasurement: sp.prod.unitOfMeasurement,
              quantity: sp.qty,
              unitPrice: sp.price,
            },
          ],
        },
      });
      await orderService.confirmOrder({ companyId: cid, orderId: ord._id, userId: uid });
      if (sp.monthsAgo > 0) {
        await db.collection('orders').updateOne({ _id: ord._id }, { $set: { createdAt: ordDate, updatedAt: ordDate } });
      }
      const shp = await shipmentService.createShipment({
        companyId: cid,
        userId: uid,
        payload: {
          orderId: ord._id,
          buyerId: sp.buyer._id,
          originCountry: 'India',
          destinationCountry: sp.dest,
          originPort: 'Nhava Sheva',
          destinationPort: sp.port,
          transportMode: 'SEA',
          incoterm: 'FOB',
          currency: 'USD',
          expectedArrivalDate: new Date(now.getTime() + 14 * 86400 * 1000),
        },
      });
      const idx = SHP_STEPS.indexOf(sp.shpStatus);
      for (let i = 1; i <= idx; i += 1) {
        await shipmentService.updateShipment({
          companyId: cid,
          shipmentId: shp._id,
          userId: uid,
          updates: { shipmentStatus: SHP_STEPS[i] },
        });
      }
      latestShp = shp;
    }

    await Reminder.create({
      companyId: cid,
      userId: uid,
      reminderType: 'SHIPMENT_DEPARTURE',
      title: 'Confirm Hamburg Bill of Lading Draft',
      dueAt: new Date(now.getTime() + 3 * 86400 * 1000),
      relatedEntityType: 'Shipment',
      relatedEntityId: String(latestShp._id),
    });

    await notificationService.createNotification({
      companyId: cid,
      userId: uid,
      category: 'SHIPMENT_STATUS_CHANGED',
      priority: 'NORMAL',
      title: 'Apex Global Exports Workspace Ready',
      message: 'Your workspace has been populated with sample buyers, products, orders, and active export shipments.',
      dedupKey: `user-welcome-${cid}`,
    });

    console.log(`Populated workspace "Apex Global Exports Ltd" for existing user ${userDoc.email}.`);
  }
}

seed().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exitCode = 1;
});
