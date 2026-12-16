'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Calculator,
  CheckCircle2,
  CheckSquare,
  Compass,
  Factory,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Globe,
  Layers,
  Lock,
  Menu,
  MessageSquareMore,
  Package,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Ship,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { ExportMateLogo } from '@/components/brand/ExportMateLogo';
import { FadeEntrance, RevealSection, StaggerGrid, StaggerItem } from '@/components/motion/MotionPrimitives';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';

const NAV_LINKS = [
  { href: '#home', label: 'Home' },
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#ai-capabilities', label: 'AI Capabilities' },
  { href: '#about', label: 'About' },
  { href: '#contact', label: 'Contact' },
];

const PAIN_POINTS = [
  {
    title: 'Manual Documentation Loops',
    detail: 'Re-typing exporter, buyer, SKU, and bank references into separate invoices and packing lists invites costly human typos.',
  },
  {
    title: 'Cross-Document Inconsistencies',
    detail: 'Small mismatches between a Purchase Order, Commercial Invoice, and Packing List delay customs clearance or payments.',
  },
  {
    title: 'Scattered Shipment Visibility',
    detail: 'Tracking consignments, milestones, and overdue buyer follow-ups across spreadsheets leaves teams reactive.',
  },
  {
    title: 'Opaque Compliance & Costing',
    detail: 'Guessing HS headings or missing Incoterm freight charges shrinks export margins unexpectedly.',
  },
];

const SOLUTION_PILLARS = [
  {
    title: 'Single Verified Export Record',
    detail: 'Buyers, enquiries, quotations, orders, and shipments stay linked inside one tenant-isolated company workspace.',
  },
  {
    title: 'Deterministic Discrepancy Checks',
    detail: 'Compare Purchase Orders, Proforma Invoices, Commercial Invoices, Packing Lists, and COO drafts before cargo dispatches.',
  },
  {
    title: 'AI Assistance with Human Approval',
    detail: 'Extract fields with page evidence and confidence scores while requiring authorized team sign-off before locking records.',
  },
  {
    title: 'Audit-Ready Governance',
    detail: 'Role-based permissions, immutable document versions, and audit logs preserve full accountability across teams.',
  },
];

const PLATFORM_FEATURES = [
  {
    title: 'Buyer & Supplier Management',
    description: 'Centralized importer and domestic vendor directories with duplicate guards, tax IDs, and activity tracking.',
    icon: Users,
    href: '/buyers',
    category: 'CRM & Sourcing',
  },
  {
    title: 'Product Catalog & HS Staging',
    description: 'Store SKUs, materials, net/gross weights, packaging specs, and keep candidate vs. verified HS codes separate.',
    icon: Package,
    href: '/products',
    category: 'Catalog',
  },
  {
    title: 'Enquiry & Quotation Workflow',
    description: 'Capture buyer enquiries, build multi-currency quotations with Decimal accuracy, and require approval before sending.',
    icon: FileSpreadsheet,
    href: '/quotations',
    category: 'Sales Cycle',
  },
  {
    title: 'Order Management',
    description: 'Convert approved quotations to confirmed export orders linked to buyer Purchase Orders and line-item pricing.',
    icon: ShoppingCart,
    href: '/orders',
    category: 'Execution',
  },
  {
    title: 'Shipment & Milestone Tracking',
    description: 'Plan SEA/AIR/MULTIMODAL corridors, assign ports and carriers, visualize global routes, and log customs milestones.',
    icon: Ship,
    href: '/shipments',
    category: 'Logistics',
  },
  {
    title: 'Private Document Vault',
    description: 'Upload-intent storage with SHA-256 verification, immutable version history, and tenant-scoped signed downloads.',
    icon: FileText,
    href: '/documents',
    category: 'Storage',
  },
  {
    title: 'AI Document Extraction',
    description: 'Parse Purchase Orders, Invoices, and Packing Lists via OCR + structured AI outputs with source page evidence.',
    icon: Sparkles,
    href: '/documents',
    category: 'AI Processing',
  },
  {
    title: 'Export Document Generation',
    description: 'Generate A4 PDF drafts for Proforma Invoices, Commercial Invoices, Packing Lists, and watermarked COO drafts.',
    icon: FileCheck2,
    href: '/document-generation',
    category: 'PDF Engine',
  },
  {
    title: 'Cross-Document Validation',
    description: 'Deterministic JavaScript rules flag quantity, price, currency, HS, and weight discrepancies for human resolution.',
    icon: CheckSquare,
    href: '/validations',
    category: 'Quality Gate',
  },
  {
    title: 'Export Intelligence',
    description: 'Destination country profiles, compliance checklists, landed cost calculator, market comparisons, and risk scoring.',
    icon: Compass,
    href: '/intelligence',
    category: 'Advisory',
  },
  {
    title: 'Automation & Integrations',
    description: 'Reminders, event-triggered workflows, in-app/email alert controls, carrier adapters, and SSRF-guarded webhooks.',
    icon: Workflow,
    href: '/automation',
    category: 'Orchestration',
  },
];

const AI_CAPABILITIES = [
  {
    title: 'AI Export Copilot',
    detail: 'Ask natural questions against your company orders, shipments, documents, validations, and compliance records.',
    icon: Bot,
  },
  {
    title: 'Document Data Extraction',
    detail: 'Structure OCR text from commercial PDFs into reviewable fields complete with page references and evidence snippets.',
    icon: FileText,
  },
  {
    title: 'HS Code Recommendations',
    detail: 'Match product attributes against tariff reference schedules while requiring human verification before saving.',
    icon: Compass,
  },
  {
    title: 'Document Discrepancy Detection',
    detail: 'Surface numeric, unit, currency, or Incoterm conflicts across PO, Invoice, Packing List, and Order snapshots.',
    icon: AlertTriangle,
  },
  {
    title: 'Export Costing Assistance',
    detail: 'Explain landed cost inputs, freight, insurance, FX assumptions, and deterministic margin calculations.',
    icon: Calculator,
  },
  {
    title: 'Market Research Assistance',
    detail: 'Compare destination market import values and growth trends strictly from sourced trade statistics records.',
    icon: TrendingUp,
  },
  {
    title: 'Compliance Information',
    detail: 'Inspect destination documentation and certification requirements alongside official source references.',
    icon: Globe,
  },
  {
    title: 'Risk Analysis',
    detail: 'Identify open trade-route, counterparty, or documentation risks with transparent severity and resolution tracking.',
    icon: ShieldAlert,
  },
];

const WORKFLOW_STEPS = [
  'Create your company workspace',
  'Add buyers, suppliers and products',
  'Receive enquiries and create quotations',
  'Convert accepted quotations into orders',
  'Manage shipments & milestones',
  'Upload export documents privately',
  'Use AI to extract structured information',
  'Review and approve extracted data',
  'Generate export document PDF drafts',
  'Validate and complete export compliance',
];

const WHY_ADVANTAGES = [
  {
    title: 'Centralized Export Operations',
    detail: 'Keep buyers, SKUs, quotations, orders, shipments, and documents organized per company without scattered sheets.',
    icon: Layers,
  },
  {
    title: 'Reduced Repetitive Entry',
    detail: 'Reuse verified company, buyer, and order snapshots across downstream documents and validation checks.',
    icon: Factory,
  },
  {
    title: 'Organized Document Versions',
    detail: 'Every upload and generated PDF preserves immutable version history and SHA-256 integrity.',
    icon: FileCheck2,
  },
  {
    title: 'Clear Shipment Visibility',
    detail: 'Track active consignments, corridors, milestones, and pending actions from one simplified command center.',
    icon: BarChart3,
  },
  {
    title: 'AI-Assisted Decision Support',
    detail: 'Turn documents and trade records into structured guidance without letting models invent missing figures.',
    icon: Sparkles,
  },
  {
    title: 'Controlled Human Approval',
    detail: 'Role-based permissions ensure only authorized reviewers approve quotations, HS codes, and final documents.',
    icon: Lock,
  },
];

export default function LandingView() {
  const { authenticated } = useAuth();
  const prefersReduced = useReducedMotion();

  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalModal, setLegalModal] = useState(null); // 'privacy' | 'terms' | null

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div id="home" className="min-h-screen bg-[#F5F8FA] text-[#172B43]">
      {/* 1. Sticky Navigation */}
      <header
        className={`sticky top-0 z-40 transition-all duration-200 ${
          scrolled
            ? 'border-b border-[#E5EDF2] bg-white/95 shadow-sm backdrop-blur-md'
            : 'border-b border-transparent bg-[#F5F8FA]/90 backdrop-blur-sm'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="shrink-0">
            <ExportMateLogo variant="light" />
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[#172B43] lg:flex" aria-label="Primary Navigation">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="transition-colors hover:text-[#08B6A5]"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-2.5 lg:flex">
            {authenticated ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85]"
              >
                Go to Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-lg border border-[#E5EDF2] bg-white px-4 py-2 text-xs font-semibold text-[#082B4C] transition-colors hover:border-[#08B6A5] hover:text-[#078F85]"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85]"
                >
                  Get Started
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg border border-[#E5EDF2] bg-white p-2 text-[#082B4C] lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#061D35]/65 backdrop-blur-xs"
            />
            <motion.aside
              initial={prefersReduced ? false : { x: '100%' }}
              animate={{ x: 0 }}
              exit={prefersReduced ? undefined : { x: '100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-y-0 right-0 z-10 flex w-72 max-w-[85vw] flex-col bg-white p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#E5EDF2] pb-4">
                <ExportMateLogo variant="light" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-[#718096] hover:bg-[#F5F8FA]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="mt-5 flex flex-1 flex-col gap-1.5" aria-label="Mobile Navigation">
                {NAV_LINKS.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#172B43] hover:bg-[#DDF7F2]/50 hover:text-[#078F85]"
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
              <div className="space-y-2 border-t border-[#E5EDF2] pt-4">
                {authenticated ? (
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2.5 text-xs font-semibold text-white"
                  >
                    Go to Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block w-full rounded-lg border border-[#E5EDF2] bg-white px-4 py-2.5 text-center text-xs font-semibold text-[#082B4C]"
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/register"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block w-full rounded-lg bg-[#08B6A5] px-4 py-2.5 text-center text-xs font-semibold text-white"
                    >
                      Get Started
                    </Link>
                  </>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* 2. Hero Section */}
      <section className="relative overflow-hidden border-b border-[#E5EDF2] bg-gradient-to-b from-white via-[#F5F8FA] to-[#F5F8FA] py-14 sm:py-20 lg:py-24">
        <div
          className="pointer-events-none absolute -right-28 -top-28 h-96 w-96 rounded-full bg-[#08B6A5]/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -left-28 bottom-0 h-80 w-80 rounded-full bg-[#082B4C]/8 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <FadeEntrance className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#08B6A5]/30 bg-[#DDF7F2]/80 px-3.5 py-1 text-xs font-semibold text-[#078F85]">
              <Sparkles className="h-3.5 w-3.5" />
              Intelligent Export Operations Platform
            </div>

            <h1 className="text-3xl font-bold leading-[1.15] tracking-tight text-[#082B4C] sm:text-4xl lg:text-[46px]">
              Your Entire Export Business. One Intelligent Platform.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#718096] sm:text-lg">
              Manage buyers, quotations, orders, shipments and export documents with intelligent automation and AI-powered assistance.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={authenticated ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-2 rounded-xl bg-[#08B6A5] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#078F85] hover:shadow-md"
              >
                {authenticated ? 'Open Dashboard' : 'Get Started'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 rounded-xl border border-[#E5EDF2] bg-white px-6 py-3 text-sm font-semibold text-[#082B4C] shadow-xs transition-colors hover:border-[#08B6A5] hover:text-[#078F85]"
              >
                Explore Features
              </a>
              {!authenticated && (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 px-2 py-2 text-xs font-semibold text-[#078F85] hover:underline"
                >
                  Try seeded workspace demo
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-2 text-xs text-[#172B43] sm:grid-cols-3">
              {[
                'Multi-company RBAC isolation',
                'Human review before approval',
                'A4 PDF drafts & validation',
              ].map((badge) => (
                <div key={badge} className="flex items-center gap-1.5 font-medium text-[#718096]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#08B6A5]" />
                  <span>{badge}</span>
                </div>
              ))}
            </div>
          </FadeEntrance>

          {/* Hero Maritime + Product Workflow Showcase */}
          <FadeEntrance delay={0.1} className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-[#E5EDF2] bg-[#082B4C] p-3 shadow-[0_24px_60px_-20px_rgba(8,43,76,0.3)] sm:p-4">
              <div className="relative h-56 overflow-hidden rounded-xl sm:h-64">
                <Image
                  src="/brand/auth-hero-bg.jpg"
                  alt="International container port and cargo operations"
                  fill
                  className="origin-[8%_92%] scale-[2.05] object-cover object-left-bottom"
                  priority
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#061D35] via-[#061D35]/45 to-[#082B4C]/35" />
                <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3 text-white">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5CE8D5]">
                      PO-to-Delivery Control Center
                    </p>
                    <p className="text-sm font-bold sm:text-base">
                      Centralized Export & Compliance Pipeline
                    </p>
                  </div>
                  <span className="rounded-full bg-[#08B6A5] px-2.5 py-1 text-[11px] font-semibold text-white">
                    Human-Verified Workflow
                  </span>
                </div>
              </div>

              {/* Clean Product Architecture Snapshot Cards */}
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {[
                  {
                    label: 'Trade Pipeline',
                    detail: 'Buyers → Enquiries → Quotations → Orders',
                    icon: ShoppingCart,
                  },
                  {
                    label: 'Document Vault + AI',
                    detail: 'OCR Extraction + Page Evidence Review',
                    icon: FileText,
                  },
                  {
                    label: 'Consistency Engine',
                    detail: 'Cross-Document Validation & PDF Drafts',
                    icon: CheckSquare,
                  },
                ].map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <div
                      key={tile.label}
                      className="rounded-xl border border-white/10 bg-[#102B50]/85 p-3 text-white"
                    >
                      <div className="mb-1.5 flex items-center gap-2 text-[#5CE8D5]">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="text-xs font-semibold">{tile.label}</span>
                      </div>
                      <p className="text-[11px] leading-snug text-slate-300">{tile.detail}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </FadeEntrance>
        </div>
      </section>

      {/* 3. Problem and Solution */}
      <section id="about" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <RevealSection className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-[#08B6A5]">
            Problem &amp; Solution
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#082B4C] sm:text-3xl">
            Built to Replace Scattered Spreadsheets and Costly Re-Work
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#718096]">
            International trade fails when critical details live in disconnected emails and PDFs. ExportMate AI structures every step while keeping your team in control.
          </p>
        </RevealSection>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <RevealSection className="rounded-2xl border border-[#E5EDF2] bg-white p-6 shadow-card sm:p-8">
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-[#172B43]">Manual Export Bottlenecks</h3>
            </div>
            <div className="space-y-4">
              {PAIN_POINTS.map((item) => (
                <div key={item.title} className="rounded-xl border border-[#E5EDF2] bg-[#F5F8FA]/80 p-4">
                  <p className="text-sm font-semibold text-[#172B43]">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#718096]">{item.detail}</p>
                </div>
              ))}
            </div>
          </RevealSection>

          <RevealSection delay={0.08} className="rounded-2xl border border-[#8CE2D6] bg-white p-6 shadow-card sm:p-8">
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#DDF7F2] text-[#078F85]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-[#082B4C]">The ExportMate AI Approach</h3>
            </div>
            <div className="space-y-4">
              {SOLUTION_PILLARS.map((item) => (
                <div key={item.title} className="rounded-xl border border-[#8CE2D6]/60 bg-[#DDF7F2]/30 p-4">
                  <p className="text-sm font-semibold text-[#082B4C]">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#172B43]/80">{item.detail}</p>
                </div>
              ))}
            </div>
          </RevealSection>
        </div>
      </section>

      {/* 4. Platform Features (11 Real Modules) */}
      <section id="features" className="border-y border-[#E5EDF2] bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <RevealSection className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#08B6A5]">
              Platform Features
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#082B4C] sm:text-3xl">
              Every Export Module Connected Under One Workspace
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#718096]">
              All 11 operational modules share strict company isolation, consistent role permissions, and a single source of verified data.
            </p>
          </RevealSection>

          <StaggerGrid className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <StaggerItem key={feat.title}>
                  <Link
                    href={authenticated ? feat.href : `/login?next=${encodeURIComponent(feat.href)}`}
                    className="group flex h-full flex-col justify-between rounded-2xl border border-[#E5EDF2] bg-[#F5F8FA]/50 p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#08B6A5] hover:bg-white hover:shadow-elevated"
                  >
                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDF7F2] text-[#078F85] transition-colors group-hover:bg-[#08B6A5] group-hover:text-white">
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className="rounded-full border border-[#E5EDF2] bg-white px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                          {feat.category}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#082B4C]">{feat.title}</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#718096]">
                        {feat.description}
                      </p>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#078F85] group-hover:text-[#08B6A5]">
                      Explore module
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        </div>
      </section>

      {/* 5. AI Capabilities */}
      <section id="ai-capabilities" className="bg-[#082B4C] py-16 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <RevealSection className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#08B6A5]/40 bg-[#08B6A5]/15 px-3 py-1 text-xs font-semibold text-[#5CE8D5]">
              <Bot className="h-3.5 w-3.5" />
              AI Capabilities &amp; Human Governance
            </span>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Grounded Export Intelligence That Never Overwrites Your Authority
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              ExportMate AI pairs an internal Python FastAPI AI service with deterministic financial and validation engines in Node.js.
            </p>
          </RevealSection>

          <StaggerGrid className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AI_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <StaggerItem key={cap.title}>
                  <div className="h-full rounded-2xl border border-white/10 bg-[#102B50]/75 p-5 transition-colors hover:border-[#08B6A5]/50">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#08B6A5]/20 text-[#5CE8D5]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-sm font-bold text-white">{cap.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{cap.detail}</p>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGrid>

          <RevealSection delay={0.1} className="mt-8 rounded-2xl border border-[#08B6A5]/35 bg-[#061D35]/80 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
            <div className="flex items-start gap-3">
              <Scale className="mt-0.5 h-5 w-5 shrink-0 text-[#5CE8D5]" />
              <div className="text-xs leading-relaxed text-slate-200">
                <strong className="text-white">Responsible AI &amp; Compliance Boundary:</strong>{' '}
                AI extraction, HS code recommendations, and risk or compliance summaries are strictly advisory. Authorized users review and approve before official use, and ExportMate AI does not claim official customs certification or legal compliance guarantees.
              </div>
            </div>
            <Link
              href={authenticated ? '/ai-assistant' : '/login?next=%2Fai-assistant'}
              className="mt-4 inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#078F85] sm:mt-0"
            >
              Open AI Copilot
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </RevealSection>
        </div>
      </section>

      {/* 6. How It Works (10-Step Workflow Timeline) */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <RevealSection className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-[#08B6A5]">
            How It Works
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#082B4C] sm:text-3xl">
            From Workspace Setup to Validated Export Delivery
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#718096]">
            Follow a structured 10-step trade workflow—or enter independently at Orders, Shipments, or Documents whenever needed.
          </p>
        </RevealSection>

        <StaggerGrid className="mt-10 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {WORKFLOW_STEPS.map((step, index) => (
            <StaggerItem key={step}>
              <div className="flex h-full flex-col justify-between rounded-2xl border border-[#E5EDF2] bg-white p-4 shadow-card">
                <div className="flex items-center justify-between">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#082B4C] text-xs font-bold text-white">
                    {index + 1}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#08B6A5]">
                    Step {index + 1}
                  </span>
                </div>
                <p className="mt-3 text-xs font-semibold leading-snug text-[#172B43]">{step}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </section>

      {/* 7. Why ExportMate AI */}
      <section className="border-t border-[#E5EDF2] bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <RevealSection className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#08B6A5]">
              Why ExportMate AI
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#082B4C] sm:text-3xl">
              Designed for Clarity, Traceability &amp; Operational Control
            </h2>
          </RevealSection>

          <StaggerGrid className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WHY_ADVANTAGES.map((adv) => {
              const Icon = adv.icon;
              return (
                <StaggerItem key={adv.title}>
                  <div className="h-full rounded-2xl border border-[#E5EDF2] bg-[#F5F8FA]/60 p-6">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDF7F2] text-[#078F85]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-bold text-[#082B4C]">{adv.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#718096]">{adv.detail}</p>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        </div>
      </section>

      {/* 8. Final CTA */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <RevealSection className="overflow-hidden rounded-3xl bg-gradient-to-r from-[#082B4C] via-[#102B50] to-[#082B4C] px-6 py-12 text-center text-white shadow-elevated sm:px-12">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Make Your Export Operations Smarter.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-300">
            Create your company workspace or sign in to explore orders, shipments, documents, deterministic validation, and AI assistance.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link
              href={authenticated ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 rounded-xl bg-[#08B6A5] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85]"
            >
              Start Using ExportMate AI
              <ArrowRight className="h-4 w-4" />
            </Link>
            {!authenticated && (
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20"
              >
                Sign In to Existing Account
              </Link>
            )}
          </div>
        </RevealSection>
      </section>

      {/* 9. Footer */}
      <footer id="contact" className="border-t border-[#E5EDF2] bg-[#061D35] py-12 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <ExportMateLogo variant="dark" />
            <p className="text-xs leading-relaxed text-slate-400">
              Intelligent export operations SaaS built for trade teams managing buyers, shipments, documents, validation checks, and compliance intelligence.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Product</h3>
            <ul className="mt-3 space-y-2 text-xs">
              <li><a href="#home" className="hover:text-[#5CE8D5]">Overview</a></li>
              <li><a href="#how-it-works" className="hover:text-[#5CE8D5]">How It Works</a></li>
              <li><a href="#ai-capabilities" className="hover:text-[#5CE8D5]">AI Export Copilot</a></li>
              <li><Link href="/login" className="hover:text-[#5CE8D5]">Sign In</Link></li>
              <li><Link href="/register" className="hover:text-[#5CE8D5]">Create Account</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Core Modules</h3>
            <ul className="mt-3 space-y-2 text-xs">
              <li><a href="#features" className="hover:text-[#5CE8D5]">Buyers, Products &amp; Orders</a></li>
              <li><a href="#features" className="hover:text-[#5CE8D5]">Shipments &amp; Tracking</a></li>
              <li><a href="#features" className="hover:text-[#5CE8D5]">Document Vault &amp; PDFs</a></li>
              <li><a href="#features" className="hover:text-[#5CE8D5]">Validation Center</a></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Governance &amp; Support</h3>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Workspace administrators can configure team RBAC, company settings, and audit policies inside the portal after sign-in.
            </p>
            <div className="mt-3 flex flex-wrap gap-3 text-xs">
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="font-medium text-[#5CE8D5] hover:underline"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => setLegalModal('terms')}
                className="font-medium text-[#5CE8D5] hover:underline"
              >
                Terms &amp; Conditions
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-10 flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 pt-6 text-xs text-slate-400 sm:px-6 lg:px-8">
          <p>&copy; {new Date().getFullYear()} ExportMate AI. All rights reserved.</p>
          <p>Human-reviewed export documentation · Multi-company tenant isolation</p>
        </div>
      </footer>

      <Modal
        open={Boolean(legalModal)}
        onClose={() => setLegalModal(null)}
        title={legalModal === 'privacy' ? 'Privacy Policy Summary' : 'Terms & Conditions Summary'}
      >
        {legalModal === 'privacy' ? (
          <div className="space-y-3 text-xs leading-relaxed text-[#718096]">
            <p>
              ExportMate AI isolates operational data per company (`companyId`) and protects user sessions using HttpOnly authentication cookies and server-side BFF proxying.
            </p>
            <p>
              Uploaded trade files are stored privately and never exposed as unauthenticated public URLs. AI processing operates only on authorized company documents and preserves extracted evidence separately from approved records.
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-xs leading-relaxed text-[#718096]">
            <p>
              ExportMate AI provides operational tooling, structured draft PDF generation, validation checks, and advisory AI assistance.
            </p>
            <p>
              Generated documents (including Certificate of Origin Drafts) and AI-suggested HS codes, market data, or compliance alerts do not constitute official government certification or legal customs rulings and require authorized human review prior to submission.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
