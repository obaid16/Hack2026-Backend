'use client';

import { apiClient } from '@/lib/apiClient';

export const DEMO_ACCOUNT = Object.freeze({
  name: 'Tamanna Ansari',
  email: 'tamanna@greenfuturetech.com',
  password: 'ExportMate#2026',
  companyName: 'Green Future Tech Exports',
});

/**
 * Populates realistic starter export data into the currently authenticated user's
 * workspace via standard BFF endpoints so every record remains strictly tenant-isolated.
 */
export async function populateSampleWorkspace({ activeCompanyId, switchCompany, refreshSession }) {
  let companyId = activeCompanyId;

  if (!companyId) {
    const compRes = await apiClient.post('/companies', {
      companyName: 'Meridian Export Ventures',
      country: 'India',
      companyAddress: {
        line1: 'Plot 18, Export Trade Plaza, Andheri East',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400093',
        country: 'India',
      },
      businessIdentifiers: {
        iecCode: 'AABCM4821K',
        taxId: '27AABCM4821K1Z4',
      },
      settings: {
        defaultCurrency: 'USD',
        defaultIncoterm: 'FOB',
        timezone: 'Asia/Kolkata',
        documentPrefix: 'MEV',
      },
    });
    companyId = compRes?.data?.company?._id;
    if (!companyId) {
      throw new Error('Failed to create sample company workspace');
    }
    if (switchCompany) {
      await switchCompany(companyId);
    } else if (refreshSession) {
      await refreshSession();
    }
  }

  const headers = { 'x-company-id': String(companyId) };
  const post = (url, body) => apiClient.post(url, body, { headers });
  const patch = (url, body) => apiClient.patch(url, body, { headers });

  // 1. Buyers
  const buyer1 = (
    await post('/buyers', {
      buyerName: 'Al Noor Trading LLC',
      companyName: 'Al Noor Trading LLC',
      email: 'procurement@alnoor.example.com',
      phone: '+971 4 328 9900',
      country: 'United Arab Emirates',
      city: 'Dubai',
      address: 'Warehouse 18, Jebel Ali Free Zone',
      status: 'ACTIVE',
    })
  )?.data?.buyer;

  const buyer2 = (
    await post('/buyers', {
      buyerName: 'EuroLink Logistics GmbH',
      companyName: 'EuroLink Logistics GmbH',
      email: 'sourcing@eurolink.example.de',
      phone: '+49 40 729 8810',
      country: 'Germany',
      city: 'Hamburg',
      address: 'Speicherstadt Block Q, Am Sandtorkai 44',
      status: 'ACTIVE',
    })
  )?.data?.buyer;

  const buyer3 = (
    await post('/buyers', {
      buyerName: 'Pacific Imports Co.',
      companyName: 'Pacific Imports Co. Ltd.',
      email: 'trade@pacificimports.example.jp',
      phone: '+81 3 5521 4410',
      country: 'Japan',
      city: 'Tokyo',
      address: '4-12-8 Ariake, Koto-ku',
      status: 'ACTIVE',
    })
  )?.data?.buyer;

  // 2. Suppliers
  await post('/suppliers', {
    supplierName: 'Shree Cotton & Yarns Pvt Ltd',
    companyName: 'Shree Cotton & Yarns Pvt Ltd',
    email: 'dispatch@shreecotton.example.in',
    country: 'India',
    city: 'Surat',
    supplierCategory: 'Raw Textiles',
    status: 'ACTIVE',
  });

  await post('/suppliers', {
    supplierName: 'SpiceCraft Growers Cooperative',
    companyName: 'SpiceCraft Exporters Ltd',
    email: 'exports@spicecraft.example.in',
    country: 'India',
    city: 'Kochi',
    supplierCategory: 'Agricultural Commodities',
    status: 'ACTIVE',
  });

  // 3. Products
  const prod1 = (
    await post('/products', {
      productName: 'Organic Cotton Poplin Fabric',
      SKU: `TEX-${Date.now().toString().slice(-4)}1`,
      category: 'Textiles',
      unitOfMeasurement: 'METER',
      countryOfOrigin: 'India',
      selectedHsCode: '5208.11',
      hsCodeReviewStatus: 'VERIFIED',
      status: 'ACTIVE',
    })
  )?.data?.product;

  const prod2 = (
    await post('/products', {
      productName: 'Organic Turmeric Powder Grade A',
      SKU: `AGR-${Date.now().toString().slice(-4)}2`,
      category: 'Agricultural',
      unitOfMeasurement: 'KG',
      countryOfOrigin: 'India',
      selectedHsCode: '0910.30',
      hsCodeReviewStatus: 'VERIFIED',
      status: 'ACTIVE',
    })
  )?.data?.product;

  const prod3 = (
    await post('/products', {
      productName: 'Handwoven Jute Carry Totes',
      SKU: `HND-${Date.now().toString().slice(-4)}3`,
      category: 'Handicraft',
      unitOfMeasurement: 'PCS',
      countryOfOrigin: 'India',
      hsCodeReviewStatus: 'PENDING_REVIEW',
      status: 'ACTIVE',
    })
  )?.data?.product;

  // 4. Enquiries & Quotations
  const enq1 = (
    await post('/enquiries', {
      buyerId: buyer2._id,
      enquirySource: 'EMAIL',
      destinationCountry: 'Germany',
      destinationPort: 'Hamburg',
      currency: 'USD',
      requestedIncoterm: 'FOB',
      priority: 'HIGH',
      products: [
        {
          productId: prod1._id,
          productName: prod1.productName,
          sku: prod1.SKU,
          requestedQuantity: 3000,
          unitOfMeasurement: 'METER',
          targetPrice: 4.5,
        },
      ],
    })
  )?.data?.enquiry;

  const futureValid = new Date(Date.now() + 45 * 86400 * 1000).toISOString();
  const qt1 = (
    await post('/quotations', {
      enquiryId: enq1._id,
      buyerId: buyer2._id,
      validUntil: futureValid,
      currency: 'USD',
      incoterm: 'FOB',
      paymentTerms: '30% Advance, 70% Against BL',
      lineItems: [
        {
          productId: prod1._id,
          productName: prod1.productName,
          sku: prod1.SKU,
          hsCode: prod1.selectedHsCode,
          unitOfMeasurement: 'METER',
          quantity: 3000,
          unitPrice: 4.5,
        },
      ],
    })
  )?.data?.quotation;

  await post(`/quotations/${qt1._id}/approve`, { comment: 'Approved starter commercial quote' });

  await post('/quotations', {
    buyerId: buyer3._id,
    validUntil: futureValid,
    currency: 'USD',
    incoterm: 'CIF',
    lineItems: [
      {
        productId: prod3._id,
        productName: prod3.productName,
        sku: prod3.SKU,
        unitOfMeasurement: 'PCS',
        quantity: 1200,
        unitPrice: 5.5,
      },
    ],
  });

  // 5. Orders & Shipments
  const orderConfigs = [
    { buyer: buyer1, prod: prod2, qty: 2500, price: 6.0, dest: 'United Arab Emirates', port: 'Jebel Ali', mode: 'SEA', status: 'DELIVERED' },
    { buyer: buyer2, prod: prod1, qty: 3000, price: 4.5, dest: 'Germany', port: 'Hamburg', mode: 'SEA', status: 'IN_TRANSIT', quotationId: qt1._id },
    { buyer: buyer3, prod: prod3, qty: 1400, price: 5.5, dest: 'Japan', port: 'Tokyo Port', mode: 'AIR', status: 'DRAFT' },
  ];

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

  let latestShipment = null;
  for (const cfg of orderConfigs) {
    const ord = (
      await post('/orders', {
        buyerId: cfg.buyer._id,
        ...(cfg.quotationId ? { quotationId: cfg.quotationId } : {}),
        currency: 'USD',
        incoterm: 'FOB',
        lineItems: [
          {
            productId: cfg.prod._id,
            productName: cfg.prod.productName,
            sku: cfg.prod.SKU,
            hsCode: cfg.prod.selectedHsCode || '',
            unitOfMeasurement: cfg.prod.unitOfMeasurement,
            quantity: cfg.qty,
            unitPrice: cfg.price,
          },
        ],
      })
    )?.data?.order;

    await post(`/orders/${ord._id}/confirm`, { note: 'Confirmed export order' });

    const shp = (
      await post('/shipments', {
        orderId: ord._id,
        buyerId: cfg.buyer._id,
        originCountry: 'India',
        destinationCountry: cfg.dest,
        originPort: 'Nhava Sheva',
        destinationPort: cfg.port,
        transportMode: cfg.mode,
        incoterm: 'FOB',
        currency: 'USD',
        expectedArrivalDate: new Date(Date.now() + 14 * 86400 * 1000).toISOString(),
        products: [
          {
            productId: cfg.prod._id,
            productName: cfg.prod.productName,
            sku: cfg.prod.SKU,
            hsCode: cfg.prod.selectedHsCode || '',
            quantity: cfg.qty,
            unitOfMeasurement: cfg.prod.unitOfMeasurement,
            unitPrice: cfg.price,
          },
        ],
      })
    )?.data?.shipment;

    const targetIdx = SHIPMENT_CHAIN.indexOf(cfg.status);
    for (let i = 1; i <= targetIdx; i += 1) {
      await patch(`/shipments/${shp._id}`, { shipmentStatus: SHIPMENT_CHAIN[i] });
    }
    latestShipment = shp;
  }

  // 6. Validation Run & Reminders
  if (latestShipment) {
    await post('/validations/runs', {
      validationProfile: 'PRE_SHIPMENT_REVIEW',
      sourceEntityType: 'SHIPMENT',
      sourceEntityId: latestShipment._id,
      executeSynchronously: true,
    });
    await post('/reminders', {
      reminderType: 'MISSING_DOCUMENT',
      title: 'Review Export Documentation Checklist before Dispatch',
      dueAt: new Date(Date.now() + 3 * 86400 * 1000).toISOString(),
      relatedEntityType: 'Shipment',
      relatedEntityId: latestShipment._id,
    });
  }

  return companyId;
}
