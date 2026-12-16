import { env } from './environment.js';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'ExportMate AI – Backend API (Phases 1–8)',
    version: '1.7.0',
    description:
      'Multi-tenant SaaS backend API for ExportMate AI – An Intelligent Export Operations Copilot. Covers Phase 1 (Auth, Companies, RBAC, Audit), Phase 2 (Buyers, Suppliers, Products, Enquiries, Quotations, Orders, Shipments), Phase 3 (Document Management & Private Storage), Phase 4 (AI/OCR Processing, Extraction & Human Review), Phase 5 (Intelligent Export Document Generation & PDF Engine), Phase 6 (Cross-Document Validation & Discrepancy Management), Phase 7 (Export Intelligence, HS Code Assistance, Compliance, Country Profiles, Costing, Market Intelligence, Risk & AI Assistant), and Phase 8 (Email Integration, Buyer/Supplier Communication, Shipment Tracking, Notifications & Reminders, Declarative Workflow Automation, Webhooks & Integrations Management).'
  },
  servers: [
    {
      url: `${env.APP_BASE_URL}/api/v1`,
      description: 'API v1 Base URL'
    }
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    },
    parameters: {
      CompanyIdHeader: {
        name: 'x-company-id',
        in: 'header',
        required: true,
        schema: { type: 'string' },
        description: 'Target company ObjectId for tenant-scoped endpoints'
      }
    },
    schemas: {
      ApiErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: { nullable: true }
            }
          },
          requestId: { type: 'string', nullable: true }
        }
      },
      AddressInput: {
        type: 'object',
        required: ['line1', 'city', 'country'],
        properties: {
          line1: { type: 'string', example: '120 Export Plaza' },
          line2: { type: 'string', example: 'Suite 400' },
          city: { type: 'string', example: 'Mumbai' },
          state: { type: 'string', example: 'Maharashtra' },
          postalCode: { type: 'string', example: '400001' },
          country: { type: 'string', example: 'India' }
        }
      }
    }
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Check API, database, and integration status',
        responses: {
          200: { description: 'Service is healthy' },
          503: { description: 'Database unavailable' }
        }
      }
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user account',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                  name: { type: 'string', example: 'Aarav Mehta' },
                  email: { type: 'string', format: 'email', example: 'aarav@acmeexports.com' },
                  password: { type: 'string', example: 'SecurePass123' }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'Registration successful' },
          409: { description: 'Email already registered' },
          422: { description: 'Validation error' }
        }
      }
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate and obtain access + refresh tokens',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Login successful' },
          401: { description: 'Invalid credentials' },
          403: { description: 'Account suspended or deactivated' }
        }
      }
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh token and issue a new access token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refreshToken'],
                properties: {
                  refreshToken: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Tokens rotated' },
          401: { description: 'Invalid, expired, or reused refresh token' }
        }
      }
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Logout and revoke the current session',
        security: [{ BearerAuth: [] }],
        responses: { 200: { description: 'Logged out' } }
      }
    },
    '/auth/logout-all': {
      post: {
        tags: ['Auth'],
        summary: 'Invalidate all active sessions for the authenticated user',
        security: [{ BearerAuth: [] }],
        responses: { 200: { description: 'All sessions revoked' } }
      }
    },
    '/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Initiate password reset flow',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email' } }
              }
            }
          }
        },
        responses: { 200: { description: 'Reset instructions processed' } }
      }
    },
    '/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Reset password using valid token and revoke all sessions',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'newPassword'],
                properties: {
                  token: { type: 'string' },
                  newPassword: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Password reset successful' },
          400: { description: 'Invalid or expired reset token' }
        }
      }
    },
    '/auth/verify-email': {
      post: {
        tags: ['Auth'],
        summary: 'Verify user email with verification token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token'],
                properties: { token: { type: 'string' } }
              }
            }
          }
        },
        responses: {
          200: { description: 'Email verified' },
          400: { description: 'Invalid or expired verification token' }
        }
      }
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get authenticated user profile and company memberships',
        security: [{ BearerAuth: [] }],
        responses: { 200: { description: 'Profile retrieved' } }
      }
    },
    '/auth/sessions': {
      get: {
        tags: ['Auth'],
        summary: 'List active sessions for current user',
        security: [{ BearerAuth: [] }],
        responses: { 200: { description: 'Sessions retrieved' } }
      }
    },
    '/auth/sessions/{sessionId}': {
      delete: {
        tags: ['Auth'],
        summary: 'Revoke a specific active session',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'sessionId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Session revoked' } }
      }
    },
    '/users/me': {
      patch: {
        tags: ['Users'],
        summary: 'Update current user profile',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: { name: { type: 'string' } }
              }
            }
          }
        },
        responses: { 200: { description: 'Profile updated' } }
      }
    },
    '/users/{id}/status': {
      patch: {
        tags: ['Users'],
        summary: 'Update user account status (Platform Super Admin only)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { type: 'string', enum: ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'] },
                  reason: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Account status updated' },
          403: { description: 'Platform Super Admin role required' }
        }
      }
    },
    '/companies': {
      post: {
        tags: ['Companies'],
        summary: 'Create a company workspace and assign creator as Company Owner',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['companyName', 'companyAddress', 'country'],
                properties: {
                  companyName: { type: 'string', example: 'Acme Global Exports Pvt Ltd' },
                  companyAddress: { $ref: '#/components/schemas/AddressInput' },
                  country: { type: 'string', example: 'India' }
                }
              }
            }
          }
        },
        responses: { 201: { description: 'Company created' } }
      }
    },
    '/companies/{id}': {
      get: {
        tags: ['Companies'],
        summary: 'Get company details (requires active membership)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Company details retrieved' },
          403: { description: 'Cross-tenant access denied' }
        }
      },
      patch: {
        tags: ['Companies'],
        summary: 'Update company details (Company Owner / Admin)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Company updated' },
          403: { description: 'Insufficient permissions' }
        }
      }
    },
    '/companies/{id}/members': {
      get: {
        tags: ['Memberships'],
        summary: 'List paginated members of a company',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } }
        ],
        responses: { 200: { description: 'Members listed' } }
      },
      post: {
        tags: ['Memberships'],
        summary: 'Add an existing registered user to the company with a role',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'role'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  role: {
                    type: 'string',
                    enum: [
                      'COMPANY_OWNER',
                      'COMPANY_ADMIN',
                      'EXPORTER_OPERATOR',
                      'DOCUMENTATION_EXECUTIVE',
                      'REVIEWER_APPROVER'
                    ]
                  }
                }
              }
            }
          }
        },
        responses: { 201: { description: 'Member added' } }
      }
    },
    '/companies/{id}/members/{memberId}': {
      patch: {
        tags: ['Memberships'],
        summary: 'Update member role, permissions, or status',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'memberId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Member updated' } }
      },
      delete: {
        tags: ['Memberships'],
        summary: 'Remove a member from the company',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'memberId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Member removed' } }
      }
    },
    '/audit-logs': {
      get: {
        tags: ['Audit'],
        summary: 'List company-scoped audit logs (Company Owner / Admin / Reviewer)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } }
        ],
        responses: {
          200: { description: 'Audit logs retrieved' },
          403: { description: 'Forbidden' }
        }
      }
    },
    '/buyers': {
      post: {
        tags: ['Buyers'],
        summary: 'Create a buyer',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Buyer created' }, 409: { description: 'Duplicate buyer' } }
      },
      get: {
        tags: ['Buyers'],
        summary: 'List/search buyers with pagination',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Buyers listed' } }
      }
    },
    '/buyers/{id}': {
      get: {
        tags: ['Buyers'],
        summary: 'Get buyer by ID',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Buyer retrieved' } }
      },
      patch: {
        tags: ['Buyers'],
        summary: 'Update buyer',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Buyer updated' } }
      },
      delete: {
        tags: ['Buyers'],
        summary: 'Soft-delete buyer',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Buyer deleted' } }
      }
    },
    '/buyers/{id}/activities': {
      get: {
        tags: ['Buyers'],
        summary: 'View buyer-related enquiries, quotations, orders, shipments, and audit history',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Buyer activities retrieved' } }
      }
    },
    '/suppliers': {
      post: {
        tags: ['Suppliers'],
        summary: 'Create a supplier',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Supplier created' } }
      },
      get: {
        tags: ['Suppliers'],
        summary: 'List/search suppliers',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Suppliers listed' } }
      }
    },
    '/suppliers/{id}': {
      get: {
        tags: ['Suppliers'],
        summary: 'Get supplier details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Supplier retrieved' } }
      },
      patch: {
        tags: ['Suppliers'],
        summary: 'Update supplier',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Supplier updated' } }
      },
      delete: {
        tags: ['Suppliers'],
        summary: 'Soft-delete supplier',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Supplier deleted' } }
      }
    },
    '/suppliers/{id}/activities': {
      get: {
        tags: ['Suppliers'],
        summary: 'View supplier activity history and product links',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Supplier activities retrieved' } }
      }
    },
    '/products': {
      post: {
        tags: ['Products'],
        summary: 'Create a product with specifications and HS review tracking',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Product created' } }
      },
      get: {
        tags: ['Products'],
        summary: 'List/search products',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Products listed' } }
      }
    },
    '/products/{id}': {
      get: {
        tags: ['Products'],
        summary: 'Get product details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Product retrieved' } }
      },
      patch: {
        tags: ['Products'],
        summary: 'Update product',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Product updated' } }
      },
      delete: {
        tags: ['Products'],
        summary: 'Soft-delete product',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Product deleted' } }
      }
    },
    '/enquiries': {
      post: {
        tags: ['Enquiries'],
        summary: 'Create an export enquiry',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Enquiry created' } }
      },
      get: {
        tags: ['Enquiries'],
        summary: 'List enquiries',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Enquiries listed' } }
      }
    },
    '/enquiries/{id}': {
      get: {
        tags: ['Enquiries'],
        summary: 'Get enquiry details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Enquiry retrieved' } }
      },
      patch: {
        tags: ['Enquiries'],
        summary: 'Update enquiry / status / assignment',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Enquiry updated' } }
      },
      delete: {
        tags: ['Enquiries'],
        summary: 'Soft-delete enquiry',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Enquiry deleted' } }
      }
    },
    '/enquiries/{id}/convert-to-quotation': {
      post: {
        tags: ['Enquiries'],
        summary: 'Convert enquiry to a draft quotation while preserving history',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 201: { description: 'Quotation created from enquiry' } }
      }
    },
    '/quotations': {
      post: {
        tags: ['Quotations'],
        summary: 'Create a quotation with decimal-safe calculations',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Quotation created' } }
      },
      get: {
        tags: ['Quotations'],
        summary: 'List quotations',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Quotations listed' } }
      }
    },
    '/quotations/{id}': {
      get: {
        tags: ['Quotations'],
        summary: 'Get quotation details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Quotation retrieved' } }
      },
      patch: {
        tags: ['Quotations'],
        summary: 'Update quotation or create a new version (createNewVersion: true)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Quotation updated or new version created' } }
      },
      delete: {
        tags: ['Quotations'],
        summary: 'Soft-delete quotation',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Quotation deleted' } }
      }
    },
    '/quotations/{id}/approve': {
      post: {
        tags: ['Quotations'],
        summary: 'Approve quotation',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Quotation approved' } }
      }
    },
    '/quotations/{id}/reject': {
      post: {
        tags: ['Quotations'],
        summary: 'Reject quotation',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Quotation rejected' } }
      }
    },
    '/quotations/{id}/convert-to-order': {
      post: {
        tags: ['Quotations'],
        summary: 'Convert an accepted quotation into an order',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 201: { description: 'Order created from quotation' } }
      }
    },
    '/quotations/{id}/versions': {
      get: {
        tags: ['Quotations'],
        summary: 'List all versions of a quotation',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Quotation versions retrieved' } }
      }
    },
    '/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Create an export order',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Order created' } }
      },
      get: {
        tags: ['Orders'],
        summary: 'List orders',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Orders listed' } }
      }
    },
    '/orders/{id}': {
      get: {
        tags: ['Orders'],
        summary: 'Get order details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Order retrieved' } }
      },
      patch: {
        tags: ['Orders'],
        summary: 'Update order',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Order updated' } }
      },
      delete: {
        tags: ['Orders'],
        summary: 'Soft-delete order',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Order deleted' } }
      }
    },
    '/orders/{id}/compare-po': {
      post: {
        tags: ['Orders'],
        summary: 'Deterministically compare Buyer PO details against linked quotation',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'PO comparison completed' } }
      }
    },
    '/orders/{id}/confirm': {
      post: {
        tags: ['Orders'],
        summary: 'Confirm an order for procurement and shipment',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Order confirmed' } }
      }
    },
    '/orders/{id}/shipments': {
      get: {
        tags: ['Orders'],
        summary: 'List shipments linked to an order',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Order shipments listed' } }
      }
    },
    '/shipments': {
      post: {
        tags: ['Shipments'],
        summary: 'Create a shipment (standalone or from a confirmed order)',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Shipment created' } }
      },
      get: {
        tags: ['Shipments'],
        summary: 'List shipments',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Shipments listed' } }
      }
    },
    '/shipments/{id}': {
      get: {
        tags: ['Shipments'],
        summary: 'Get shipment details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Shipment retrieved' } }
      },
      patch: {
        tags: ['Shipments'],
        summary: 'Update shipment details or status',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Shipment updated' } }
      },
      delete: {
        tags: ['Shipments'],
        summary: 'Soft-delete shipment',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Shipment deleted' } }
      }
    },
    '/shipments/{id}/milestones': {
      post: {
        tags: ['Shipments'],
        summary: 'Add a shipment milestone',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 201: { description: 'Milestone created' } }
      },
      get: {
        tags: ['Shipments'],
        summary: 'List shipment milestones',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Milestones listed' } }
      }
    },
    '/shipments/{id}/milestones/{milestoneId}': {
      patch: {
        tags: ['Shipments'],
        summary: 'Update a shipment milestone',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'milestoneId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Milestone updated' } }
      }
    },
    '/shipments/{id}/activities': {
      get: {
        tags: ['Shipments'],
        summary: 'View shipment timeline, milestones, and audit history',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Shipment activities retrieved' } }
      }
    },
    '/documents/upload-intent': {
      post: {
        tags: ['Documents'],
        summary: 'Create a document upload intent and receive a short-lived upload URL',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['originalFileName', 'mimeType', 'fileSize', 'category', 'entityType', 'entityId'],
                properties: {
                  originalFileName: { type: 'string', example: 'PO-2026-1001.pdf' },
                  mimeType: { type: 'string', example: 'application/pdf' },
                  fileSize: { type: 'integer', example: 245760 },
                  category: { type: 'string', example: 'PURCHASE_ORDER' },
                  documentTitle: { type: 'string', example: 'Buyer PO #1001' },
                  entityType: {
                    type: 'string',
                    enum: ['BUYER', 'SUPPLIER', 'PRODUCT', 'ENQUIRY', 'QUOTATION', 'ORDER', 'SHIPMENT', 'COMPANY']
                  },
                  entityId: { type: 'string' },
                  tags: { type: 'array', items: { type: 'string' } }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'Upload intent created (UPLOAD_PENDING)' },
          409: { description: 'Duplicate document checksum detected' },
          422: { description: 'Invalid file format, size, or entity reference' }
        }
      }
    },
    '/documents/{id}/upload-content': {
      put: {
        tags: ['Documents'],
        summary: 'Authenticated multipart file upload to pending document version',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Binary uploaded to private storage' } }
      }
    },
    '/documents/{id}/complete-upload': {
      post: {
        tags: ['Documents'],
        summary: 'Verify stored object metadata, file signature, SHA-256 checksum, and finalize upload',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          200: { description: 'Upload verified and marked AVAILABLE' },
          409: { description: 'Duplicate checksum detected' },
          422: { description: 'Object missing, invalid signature, or checksum mismatch' }
        }
      }
    },
    '/documents': {
      get: {
        tags: ['Documents'],
        summary: 'List, search, filter, and sort company documents',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'entityType', in: 'query', schema: { type: 'string' } },
          { name: 'entityId', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } }
        ],
        responses: { 200: { description: 'Documents listed' } }
      }
    },
    '/documents/{id}': {
      get: {
        tags: ['Documents'],
        summary: 'Get document metadata and version summary',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Document retrieved' } }
      },
      patch: {
        tags: ['Documents'],
        summary: 'Update document metadata (title, description, category, tags, expiryDate)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Document updated' } }
      },
      delete: {
        tags: ['Documents'],
        summary: 'Soft-delete a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Document deleted' } }
      }
    },
    '/documents/{id}/download-url': {
      get: {
        tags: ['Documents'],
        summary: 'Generate a short-lived signed download URL (optional ?version=N)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'version', in: 'query', schema: { type: 'integer' } }
        ],
        responses: { 200: { description: 'Signed download URL returned' } }
      }
    },
    '/documents/{id}/versions': {
      get: {
        tags: ['Documents'],
        summary: 'List immutable version history for a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Versions listed' } }
      }
    },
    '/documents/{id}/new-version': {
      post: {
        tags: ['Documents'],
        summary: 'Create an upload intent for the next sequential document version',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 201: { description: 'New version upload intent created' } }
      }
    },
    '/documents/{id}/approve': {
      post: {
        tags: ['Documents'],
        summary: 'Approve a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Document approved' } }
      }
    },
    '/documents/{id}/reject': {
      post: {
        tags: ['Documents'],
        summary: 'Reject a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Document rejected' } }
      }
    },
    '/documents/{id}/archive': {
      post: {
        tags: ['Documents'],
        summary: 'Archive a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Document archived' } }
      }
    },
    '/documents/{id}/link': {
      post: {
        tags: ['Documents'],
        summary: 'Link an additional same-company business entity to a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Entity linked' } }
      },
      delete: {
        tags: ['Documents'],
        summary: 'Unlink a secondary business entity from a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Entity unlinked' } }
      }
    },
    '/documents/entity/{entityType}/{entityId}': {
      get: {
        tags: ['Documents'],
        summary: 'List all documents linked to a specific company business entity',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'entityType', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'entityId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Entity documents retrieved' } }
      }
    },
    '/documents/{id}/activities': {
      get: {
        tags: ['Documents'],
        summary: 'Get document lifecycle history, versions, and audit logs',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Document activities retrieved' } }
      }
    },
    '/document-processing/documents/{documentId}/process': {
      post: {
        tags: ['Document Processing & AI'],
        summary: 'Queue asynchronous OCR & AI extraction for an uploaded document version',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'documentId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          202: { description: 'Processing job queued' },
          409: { description: 'Processing already in progress' },
          429: { description: 'Company daily AI processing limit exceeded' }
        }
      }
    },
    '/document-processing/documents/{documentId}/processings': {
      get: {
        tags: ['Document Processing & AI'],
        summary: 'List processing history for a document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'documentId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Processing history retrieved' } }
      }
    },
    '/document-processing/processings/{processingId}': {
      get: {
        tags: ['Document Processing & AI'],
        summary: 'Get processing job status and metadata',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Processing record retrieved' } }
      }
    },
    '/document-processing/processings/{processingId}/result': {
      get: {
        tags: ['Document Processing & AI'],
        summary: 'Get extracted fields, validation findings, and AI usage metrics',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Processing result retrieved' } }
      }
    },
    '/document-processing/processings/{processingId}/retry': {
      post: {
        tags: ['Document Processing & AI'],
        summary: 'Create a new processing retry linked to a failed/cancelled attempt',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 202: { description: 'Retry processing queued' } }
      }
    },
    '/document-processing/processings/{processingId}/cancel': {
      post: {
        tags: ['Document Processing & AI'],
        summary: 'Cancel a queued or in-progress processing job',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Processing cancelled' } }
      }
    },
    '/document-processing/processings/{processingId}/review': {
      get: {
        tags: ['Document Processing & AI'],
        summary: 'Retrieve document metadata, extracted fields, evidence, and usage for human review',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Review payload retrieved' } }
      }
    },
    '/document-processing/processings/{processingId}/fields/{fieldId}': {
      patch: {
        tags: ['Document Processing & AI'],
        summary: 'Edit or supply manual value for an extracted field while preserving original AI output',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'fieldId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Field updated' } }
      }
    },
    '/document-processing/processings/{processingId}/fields/{fieldId}/approve': {
      post: {
        tags: ['Document Processing & AI'],
        summary: 'Approve an individual extracted field',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'fieldId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Field approved' } }
      }
    },
    '/document-processing/processings/{processingId}/fields/{fieldId}/reject': {
      post: {
        tags: ['Document Processing & AI'],
        summary: 'Reject an individual extracted field',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'fieldId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Field rejected' } }
      }
    },
    '/document-processing/processings/{processingId}/approve': {
      post: {
        tags: ['Document Processing & AI'],
        summary: 'Approve the complete extraction after human review',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Extraction approved' } }
      }
    },
    '/document-processing/processings/{processingId}/reject': {
      post: {
        tags: ['Document Processing & AI'],
        summary: 'Reject the extraction',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'processingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Extraction rejected' } }
      }
    },
    '/document-generation/supported-types': {
      get: {
        tags: ['Document Generation'],
        summary: 'List supported and planned export document generation types',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Supported and planned document types' } }
      }
    },
    '/document-generation/preview': {
      post: {
        tags: ['Document Generation'],
        summary: 'Preview mapped fields, financial snapshot, and pre-generation validation before PDF rendering',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['documentType', 'sourceEntityType', 'sourceEntityId'],
                properties: {
                  documentType: {
                    type: 'string',
                    enum: [
                      'PROFORMA_INVOICE',
                      'COMMERCIAL_INVOICE',
                      'PACKING_LIST',
                      'CERTIFICATE_OF_ORIGIN_DRAFT'
                    ]
                  },
                  sourceEntityType: {
                    type: 'string',
                    enum: ['QUOTATION', 'ORDER', 'SHIPMENT', 'DOCUMENT_PROCESSING']
                  },
                  sourceEntityId: { type: 'string' },
                  approvedProcessingId: { type: 'string', nullable: true },
                  templateId: { type: 'string', nullable: true },
                  title: { type: 'string' },
                  manualOverrides: { type: 'object' },
                  branding: { type: 'object' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Generation preview with validation report' },
          422: { description: 'Unapproved source extraction or invalid business state' }
        }
      }
    },
    '/document-generation/generate': {
      post: {
        tags: ['Document Generation'],
        summary: 'Generate an export document draft and render PDF into private Phase 3 storage',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['documentType', 'sourceEntityType', 'sourceEntityId'],
                properties: {
                  documentType: {
                    type: 'string',
                    enum: [
                      'PROFORMA_INVOICE',
                      'COMMERCIAL_INVOICE',
                      'PACKING_LIST',
                      'CERTIFICATE_OF_ORIGIN_DRAFT'
                    ]
                  },
                  sourceEntityType: {
                    type: 'string',
                    enum: ['QUOTATION', 'ORDER', 'SHIPMENT', 'DOCUMENT_PROCESSING']
                  },
                  sourceEntityId: { type: 'string' },
                  approvedProcessingId: { type: 'string', nullable: true },
                  templateId: { type: 'string', nullable: true },
                  title: { type: 'string' },
                  manualOverrides: { type: 'object' },
                  branding: { type: 'object' },
                  saveIncompleteDraft: { type: 'boolean', default: false }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'Generated document created (GENERATED or NEEDS_INFORMATION draft)' },
          422: { description: 'Pre-generation validation failed' }
        }
      }
    },
    '/document-generation': {
      get: {
        tags: ['Document Generation'],
        summary: 'List generated documents in the active company',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          { name: 'documentType', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'sourceEntityType', in: 'query', schema: { type: 'string' } },
          { name: 'sourceEntityId', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Paginated generated documents' } }
      }
    },
    '/document-generation/{id}': {
      get: {
        tags: ['Document Generation'],
        summary: 'Get a generated document record by ID',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Generated document details' } }
      },
      patch: {
        tags: ['Document Generation'],
        summary: 'Apply manual edits to an unapproved generated document, recalculate financials, and re-render PDF',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  manualOverrides: { type: 'object' },
                  reRenderPdf: { type: 'boolean' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Generated document updated' },
          422: { description: 'Approved/immutable document or validation error' }
        }
      }
    },
    '/document-generation/{id}/preview': {
      get: {
        tags: ['Document Generation'],
        summary: 'Get structured preview and rendered HTML for a generated document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Generated document preview and HTML' } }
      }
    },
    '/document-generation/{id}/download-url': {
      get: {
        tags: ['Document Generation'],
        summary: 'Issue a short-lived private download URL for the rendered PDF',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Short-lived download URL for the PDF' } }
      }
    },
    '/document-generation/{id}/versions': {
      get: {
        tags: ['Document Generation'],
        summary: 'List all generation versions sharing the generated document number',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Version history for generated document' } }
      }
    },
    '/document-generation/{id}/regenerate': {
      post: {
        tags: ['Document Generation'],
        summary: 'Create a new immutable generation version while marking previous versions SUPERSEDED',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  templateId: { type: 'string', nullable: true },
                  approvedProcessingId: { type: 'string', nullable: true },
                  manualOverrides: { type: 'object' },
                  branding: { type: 'object' }
                }
              }
            }
          }
        },
        responses: { 201: { description: 'New generation version created' } }
      }
    },
    '/document-generation/{id}/approve': {
      post: {
        tags: ['Document Generation'],
        summary: 'Approve a generated document (subsequent changes require regeneration)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  comment: { type: 'string' }
                }
              }
            }
          }
        },
        responses: { 200: { description: 'Generated document approved' } }
      }
    },
    '/document-generation/{id}/reject': {
      post: {
        tags: ['Document Generation'],
        summary: 'Reject a generated document with reason',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: {
                  reason: { type: 'string' }
                }
              }
            }
          }
        },
        responses: { 200: { description: 'Generated document rejected' } }
      }
    },
    '/document-generation/{id}/archive': {
      post: {
        tags: ['Document Generation'],
        summary: 'Archive a generated document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Generated document archived' } }
      }
    },
    '/validations/profiles': {
      get: {
        tags: ['Validations'],
        summary: 'List configurable cross-document validation profiles',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Validation profiles retrieved' } }
      }
    },
    '/validations/runs': {
      post: {
        tags: ['Validations'],
        summary: 'Create/enqueue a deterministic cross-document validation run',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Validation run created' } }
      },
      get: {
        tags: ['Validations'],
        summary: 'List validation runs in active company',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Paginated validation runs' } }
      }
    },
    '/validations/runs/{id}': {
      get: {
        tags: ['Validations'],
        summary: 'Get validation run details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Validation run retrieved' } }
      }
    },
    '/validations/runs/{id}/report': {
      get: {
        tags: ['Validations'],
        summary: 'Generate structured validation report in JSON, HTML, or signed private PDF',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'html', 'pdf'], default: 'json' } }
        ],
        responses: { 200: { description: 'Validation report retrieved' } }
      }
    },
    '/validations/runs/{id}/findings': {
      get: {
        tags: ['Validations'],
        summary: 'List discrepancy findings for a validation run',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Paginated findings' } }
      }
    },
    '/validations/runs/{id}/revalidate': {
      post: {
        tags: ['Validations'],
        summary: 'Create a fresh revalidation run and supersede the prior run',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 201: { description: 'Revalidation run created' } }
      }
    },
    '/validations/runs/{id}/cancel': {
      post: {
        tags: ['Validations'],
        summary: 'Cancel a queued or running validation run',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Validation run cancelled' } }
      }
    },
    '/validations/findings/{findingId}': {
      get: {
        tags: ['Validations'],
        summary: 'Get validation finding details',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Finding retrieved' } }
      }
    },
    '/validations/findings/{findingId}/accept-difference': {
      post: {
        tags: ['Validations'],
        summary: 'Accept a legitimate discrepancy with justification',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Discrepancy accepted' } }
      }
    },
    '/validations/findings/{findingId}/mark-corrected': {
      post: {
        tags: ['Validations'],
        summary: 'Mark finding corrected after source update',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Finding marked corrected' } }
      }
    },
    '/validations/findings/{findingId}/reject': {
      post: {
        tags: ['Validations'],
        summary: 'Reject finding',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Finding rejected' } }
      }
    },
    '/validations/findings/{findingId}/waive': {
      post: {
        tags: ['Validations'],
        summary: 'Waive critical or blocking finding (requires VALIDATIONS_WAIVE)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Finding waived' } }
      }
    },
    '/validations/findings/{findingId}/reopen': {
      post: {
        tags: ['Validations'],
        summary: 'Reopen previously resolved finding',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Finding reopened' } }
      }
    },
    '/validations/findings/{findingId}/comments': {
      post: {
        tags: ['Validations'],
        summary: 'Add review comment to finding',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 201: { description: 'Comment added' } }
      }
    },
    '/validations/rules': {
      get: {
        tags: ['Validations'],
        summary: 'List effective validation rules for active company',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 200: { description: 'Validation rules retrieved' } }
      },
      post: {
        tags: ['Validations'],
        summary: 'Create company-scoped declarative validation rule',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }],
        responses: { 201: { description: 'Rule created' } }
      }
    },
    '/validations/rules/{ruleId}': {
      get: {
        tags: ['Validations'],
        summary: 'Get validation rule by ruleId',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'ruleId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Rule retrieved' } }
      },
      patch: {
        tags: ['Validations'],
        summary: 'Update validation rule tolerances, severity, or enabled flag for company',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'ruleId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Rule updated' } }
      }
    },
    '/validations/rules/{ruleId}/disable': {
      post: {
        tags: ['Validations'],
        summary: 'Disable validation rule for active company',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'ruleId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Rule disabled' } }
      }
    },
    '/validations/entities/{entityType}/{entityId}/history': {
      get: {
        tags: ['Validations'],
        summary: 'Get validation run history for a business entity or document',
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/CompanyIdHeader' },
          { name: 'entityType', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'entityId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Entity validation history retrieved' } }
      }
    },
    '/intelligence/hs-codes/recommend': { post: { tags: ['Export Intelligence'], summary: 'Recommend HS codes for a product (pending human review)', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'HS recommendations created' } } } },
    '/intelligence/hs-codes/recommendations': { get: { tags: ['Export Intelligence'], summary: 'List HS code recommendations', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Recommendations listed' } } } },
    '/intelligence/hs-codes/recommendations/{id}': { get: { tags: ['Export Intelligence'], summary: 'Get HS code recommendation details', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Recommendation retrieved' } } } },
    '/intelligence/hs-codes/recommendations/{id}/review': { post: { tags: ['Export Intelligence'], summary: 'Approve/reject HS classification recommendation (requires INTELLIGENCE_HS_REVIEW)', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Classification review recorded' } } } },
    '/intelligence/hs-codes/reference/search': { get: { tags: ['Export Intelligence'], summary: 'Search WCO / configured national HS reference catalog', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'q', in: 'query', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'HS references retrieved' } } } },
    '/intelligence/compliance/assess': { post: { tags: ['Export Intelligence'], summary: 'Assess destination country & product compliance requirements', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Compliance assessment created' } } } },
    '/intelligence/compliance/assessments': { get: { tags: ['Export Intelligence'], summary: 'List compliance assessments', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Assessments listed' } } } },
    '/intelligence/compliance/assessments/{id}': { get: { tags: ['Export Intelligence'], summary: 'Get compliance assessment by ID', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Assessment retrieved' } } } },
    '/intelligence/compliance/requirements': { get: { tags: ['Export Intelligence'], summary: 'Query compliance requirements by country', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'country', in: 'query', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Requirements retrieved' } } } },
    '/intelligence/compliance/sources': { get: { tags: ['Export Intelligence'], summary: 'List registered external intelligence data sources', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Sources retrieved' } } } },
    '/intelligence/countries': { get: { tags: ['Export Intelligence'], summary: 'List cached destination country intelligence profiles', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Countries listed' } } } },
    '/intelligence/countries/{countryCode}': { get: { tags: ['Export Intelligence'], summary: 'Get destination country profile & freshness status', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'countryCode', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Country profile retrieved' } } } },
    '/intelligence/countries/{countryCode}/requirements': { get: { tags: ['Export Intelligence'], summary: 'Get country compliance requirements', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'countryCode', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Country requirements retrieved' } } } },
    '/intelligence/countries/compare': { post: { tags: ['Export Intelligence'], summary: 'Compare requirements across destination countries', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Country comparison completed' } } } },
    '/intelligence/cost-estimates': {
      post: { tags: ['Export Intelligence'], summary: 'Calculate deterministic export & landed cost estimate (decimal.js + Incoterms 2020)', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Cost estimate calculated' } } },
      get: { tags: ['Export Intelligence'], summary: 'List export cost estimates', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Cost estimates listed' } } }
    },
    '/intelligence/cost-estimates/{id}': {
      get: { tags: ['Export Intelligence'], summary: 'Get cost estimate by ID', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Cost estimate retrieved' } } },
      patch: { tags: ['Export Intelligence'], summary: 'Update inputs and create new immutable cost estimate version', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Updated estimate version created' } } }
    },
    '/intelligence/cost-estimates/{id}/recalculate': { post: { tags: ['Export Intelligence'], summary: 'Recalculate cost estimate into a new version using current FX rates', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Estimate recalculated' } } } },
    '/intelligence/exchange-rates': { get: { tags: ['Export Intelligence'], summary: 'Retrieve indicative or company-recorded exchange rates', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Exchange rate lookup completed' } } } },
    '/intelligence/market-research': {
      post: { tags: ['Export Intelligence'], summary: 'Run multi-country market statistics research report', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Market research report created' } } },
      get: { tags: ['Export Intelligence'], summary: 'List market research reports', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Market reports listed' } } }
    },
    '/intelligence/market-research/{id}': { get: { tags: ['Export Intelligence'], summary: 'Get market intelligence report', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Market report retrieved' } } } },
    '/intelligence/market-research/compare-countries': { post: { tags: ['Export Intelligence'], summary: 'Compare product demand & trade statistics across destination countries', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Market comparison report created' } } } },
    '/intelligence/risk-assessments': {
      post: { tags: ['Export Intelligence'], summary: 'Run deterministic export risk assessment on order/shipment/product/buyer', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Risk assessment created' } } },
      get: { tags: ['Export Intelligence'], summary: 'List export risk assessments', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Risk assessments listed' } } }
    },
    '/intelligence/risk-assessments/{id}': { get: { tags: ['Export Intelligence'], summary: 'Get risk assessment by ID', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Risk assessment retrieved' } } } },
    '/intelligence/risk-assessments/{id}/findings': { get: { tags: ['Export Intelligence'], summary: 'List risk findings for a risk assessment', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Risk findings listed' } } } },
    '/intelligence/risk-findings/{id}/resolve': { post: { tags: ['Export Intelligence'], summary: 'Resolve risk finding', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Risk finding resolved' } } } },
    '/intelligence/risk-findings/{id}/accept': { post: { tags: ['Export Intelligence'], summary: 'Accept documented risk finding', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Risk finding accepted' } } } },
    '/intelligence/risk-findings/{id}/reopen': { post: { tags: ['Export Intelligence'], summary: 'Reopen risk finding', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Risk finding reopened' } } } },
    '/intelligence/assistant/query': { post: { tags: ['Export Intelligence'], summary: 'Query contextual AI Export Intelligence Assistant (strictly tenant-isolated)', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Assistant response returned with source citations' } } } },
    '/intelligence/assistant/conversations': { get: { tags: ['Export Intelligence'], summary: 'List user assistant conversations in active company', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Conversations listed' } } } },
    '/intelligence/assistant/conversations/{id}': { get: { tags: ['Export Intelligence'], summary: 'Get assistant conversation history', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Conversation retrieved' } } } },
    '/integrations/email/providers': { get: { tags: ['Phase 8 Email Integration'], summary: 'List supported email providers and OAuth configuration status', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Email providers retrieved' } } } },
    '/integrations/email/connect': { post: { tags: ['Phase 8 Email Integration'], summary: 'Initialize OAuth 2.0 or API-key email account connection', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Email connection initialized' } } } },
    '/integrations/email/connections': { get: { tags: ['Phase 8 Email Integration'], summary: 'List company email connections (tokens redacted)', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Email connections listed' } } } },
    '/integrations/email/connections/{id}/oauth-callback': { post: { tags: ['Phase 8 Email Integration'], summary: 'Complete OAuth callback with CSRF state verification', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'OAuth connection active' } } } },
    '/integrations/email/connections/{id}/sync': { post: { tags: ['Phase 8 Email Integration'], summary: 'Sync emails, validate attachments, classify enquiries', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Messages synced' } } } },
    '/integrations/email/connections/{id}': { delete: { tags: ['Phase 8 Email Integration'], summary: 'Disconnect and wipe stored encrypted OAuth tokens', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Connection disconnected' } } } },
    '/integrations/email/connections/{id}/messages': { get: { tags: ['Phase 8 Email Integration'], summary: 'List imported email messages', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Email messages listed' } } } },
    '/integrations/email/connections/{id}/messages/{messageId}': { get: { tags: ['Phase 8 Email Integration'], summary: 'Get email message detail, attachments, and business links', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }, { name: 'messageId', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Email message detail' } } } },
    '/integrations/email/messages/{id}/link': { post: { tags: ['Phase 8 Email Integration'], summary: 'Link email message to Buyer, Supplier, Enquiry, Quotation, Order, or Shipment', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 201: { description: 'Email linked' } } } },
    '/integrations/email/messages/{id}/create-enquiry-draft': { post: { tags: ['Phase 8 Email Integration'], summary: 'Create a NEW Enquiry draft from email (never auto-confirms orders)', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 201: { description: 'Enquiry draft created' } } } },
    '/communications/templates': {
      get: { tags: ['Phase 8 Communications'], summary: 'List company communication templates', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Templates listed' } } },
      post: { tags: ['Phase 8 Communications'], summary: 'Create versioned communication template', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Template created' } } }
    },
    '/communications/templates/{id}': { patch: { tags: ['Phase 8 Communications'], summary: 'Update communication template', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Template updated' } } } },
    '/communications/preview': { post: { tags: ['Phase 8 Communications'], summary: 'Render template preview and verify all placeholders', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Preview rendered' } } } },
    '/communications/send': { post: { tags: ['Phase 8 Communications'], summary: 'Send external communication enforcing approval gates', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Communication logged/sent' } } } },
    '/communications': { get: { tags: ['Phase 8 Communications'], summary: 'List communication history', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'History listed' } } } },
    '/communications/{id}': { get: { tags: ['Phase 8 Communications'], summary: 'Get communication record by ID', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Communication retrieved' } } } },
    '/integrations/logistics/providers': { get: { tags: ['Phase 8 Logistics Tracking'], summary: 'List supported freight tracking adapters and configuration status', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Logistics providers retrieved' } } } },
    '/integrations/logistics/trackings': {
      post: { tags: ['Phase 8 Logistics Tracking'], summary: 'Register shipment tracking reference', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Tracking registered' } } },
      get: { tags: ['Phase 8 Logistics Tracking'], summary: 'List shipment trackings', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Trackings listed' } } }
    },
    '/integrations/logistics/trackings/{id}': {
      get: { tags: ['Phase 8 Logistics Tracking'], summary: 'Get tracking summary', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Tracking retrieved' } } },
      delete: { tags: ['Phase 8 Logistics Tracking'], summary: 'Soft-delete shipment tracking', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Tracking deleted' } } }
    },
    '/integrations/logistics/trackings/{id}/sync': { post: { tags: ['Phase 8 Logistics Tracking'], summary: 'Sync tracking events from provider, normalize UTC, deduplicate, create CARRIER milestones', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Tracking synced' } } } },
    '/integrations/logistics/trackings/{id}/events': { get: { tags: ['Phase 8 Logistics Tracking'], summary: 'List historical tracking events', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Tracking events listed' } } } },
    '/notifications': { get: { tags: ['Phase 8 Notifications & Reminders'], summary: 'List user notifications in company context', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Notifications listed' } } } },
    '/notifications/preferences': {
      get: { tags: ['Phase 8 Notifications & Reminders'], summary: 'Get notification preferences and UTC quiet hours', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Preferences retrieved' } } },
      patch: { tags: ['Phase 8 Notifications & Reminders'], summary: 'Update notification preferences and quiet hours', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Preferences updated' } } }
    },
    '/notifications/read-all': { post: { tags: ['Phase 8 Notifications & Reminders'], summary: 'Mark all unread notifications read', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Marked all read' } } } },
    '/notifications/{id}/read': { patch: { tags: ['Phase 8 Notifications & Reminders'], summary: 'Mark notification read', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Marked read' } } } },
    '/reminders': {
      get: { tags: ['Phase 8 Notifications & Reminders'], summary: 'List operational reminders', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Reminders listed' } } },
      post: { tags: ['Phase 8 Notifications & Reminders'], summary: 'Create operational reminder with optional deduplication', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Reminder created' } } }
    },
    '/reminders/{id}/complete': { patch: { tags: ['Phase 8 Notifications & Reminders'], summary: 'Complete reminder', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Reminder completed' } } } },
    '/automation/workflows': {
      get: { tags: ['Phase 8 Workflow Automation'], summary: 'List company workflows', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Workflows listed' } } },
      post: { tags: ['Phase 8 Workflow Automation'], summary: 'Create declarative workflow rule', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Workflow created' } } }
    },
    '/automation/workflows/executions': { get: { tags: ['Phase 8 Workflow Automation'], summary: 'List all workflow executions for company', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Executions listed' } } } },
    '/automation/workflows/executions/{id}/cancel': { post: { tags: ['Phase 8 Workflow Automation'], summary: 'Cancel queued/running workflow execution', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Execution cancelled' } } } },
    '/automation/workflows/{id}': {
      get: { tags: ['Phase 8 Workflow Automation'], summary: 'Get workflow by ID', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Workflow retrieved' } } },
      patch: { tags: ['Phase 8 Workflow Automation'], summary: 'Update workflow conditions, actions, or policy', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Workflow updated' } } }
    },
    '/automation/workflows/{id}/activate': { post: { tags: ['Phase 8 Workflow Automation'], summary: 'Activate workflow', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Workflow activated' } } } },
    '/automation/workflows/{id}/pause': { post: { tags: ['Phase 8 Workflow Automation'], summary: 'Pause workflow', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Workflow paused' } } } },
    '/automation/workflows/{id}/test': { post: { tags: ['Phase 8 Workflow Automation'], summary: 'Dry-run condition evaluator without side effects', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Dry-run complete' } } } },
    '/automation/workflows/{id}/execute': { post: { tags: ['Phase 8 Workflow Automation'], summary: 'Manually trigger active workflow with loop & rate checks', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 201: { description: 'Workflow executed' } } } },
    '/automation/workflows/{id}/executions': { get: { tags: ['Phase 8 Workflow Automation'], summary: 'List executions for specific workflow', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Workflow executions listed' } } } },
    '/integrations/webhooks': {
      get: { tags: ['Phase 8 Webhooks'], summary: 'List company webhook endpoints', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Webhooks listed' } } },
      post: { tags: ['Phase 8 Webhooks'], summary: 'Register HTTPS SSRF-validated webhook endpoint', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Webhook created' } } }
    },
    '/integrations/webhooks/{id}': {
      patch: { tags: ['Phase 8 Webhooks'], summary: 'Update webhook URL, events, or status', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Webhook updated' } } },
      delete: { tags: ['Phase 8 Webhooks'], summary: 'Delete webhook endpoint', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Webhook deleted' } } }
    },
    '/integrations/webhooks/{id}/rotate-secret': { post: { tags: ['Phase 8 Webhooks'], summary: 'Rotate HMAC signing secret', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Secret rotated' } } } },
    '/integrations/webhooks/{id}/test': { post: { tags: ['Phase 8 Webhooks'], summary: 'Send signed test webhook delivery', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Test delivery attempted' } } } },
    '/integrations/webhooks/{id}/deliveries': { get: { tags: ['Phase 8 Webhooks'], summary: 'List webhook delivery attempts', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Deliveries listed' } } } },
    '/integrations': { get: { tags: ['Phase 8 Integration Management'], summary: 'Get unified integrations overview for active company', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Overview retrieved' } } } },
    '/integrations/available': { get: { tags: ['Phase 8 Integration Management'], summary: 'List available external integration providers and env configuration status', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Available providers retrieved' } } } },
    '/integrations/sync-logs': { get: { tags: ['Phase 8 Integration Management'], summary: 'List integration sync history', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 200: { description: 'Sync logs listed' } } } },
    '/integrations/connections': { post: { tags: ['Phase 8 Integration Management'], summary: 'Create or update encrypted integration connection', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }], responses: { 201: { description: 'Connection saved' } } } },
    '/integrations/connections/{id}/test': { post: { tags: ['Phase 8 Integration Management'], summary: 'Test configured integration credentials', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Test result returned' } } } },
    '/integrations/connections/{id}/sync': { post: { tags: ['Phase 8 Integration Management'], summary: 'Trigger integration sync and record sync log', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Sync recorded' } } } },
    '/integrations/connections/{id}': { delete: { tags: ['Phase 8 Integration Management'], summary: 'Disconnect integration and wipe credentials', security: [{ BearerAuth: [] }], parameters: [{ $ref: '#/components/parameters/CompanyIdHeader' }, { name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Disconnected' } } } }
  }
};
