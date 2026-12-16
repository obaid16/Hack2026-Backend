'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Bell,
  Bot,
  Building2,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Factory,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Globe,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquareMore,
  Package,
  Search,
  Settings,
  ShieldCheck,
  Ship,
  ShoppingCart,
  Sparkles,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { ExportMateLogo } from '@/components/brand/ExportMateLogo';
import { LoadingSpinner } from '@/components/ui/States';
import { PERMISSIONS, ROLE_LABELS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { DEMO_ACCOUNT, populateSampleWorkspace } from '@/lib/demoWorkspace';
import { formatDate } from '@/lib/format';

const NAV_GROUPS = [
  {
    section: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/ai-assistant', label: 'AI Export Copilot', icon: Bot, perm: PERMISSIONS.INTELLIGENCE_ASSISTANT_USE },
      { href: '/company', label: 'Company', icon: Building2 },
    ],
  },
  {
    section: 'Trade Pipeline',
    items: [
      { href: '/buyers', label: 'Buyers', icon: Users, perm: PERMISSIONS.BUYERS_READ },
      { href: '/suppliers', label: 'Suppliers', icon: Factory, perm: PERMISSIONS.SUPPLIERS_READ },
      { href: '/products', label: 'Products', icon: Package, perm: PERMISSIONS.PRODUCTS_READ },
      { href: '/enquiries', label: 'Enquiries', icon: MessageSquareMore, perm: PERMISSIONS.ENQUIRIES_READ },
      { href: '/quotations', label: 'Quotations', icon: FileSpreadsheet, perm: PERMISSIONS.QUOTATIONS_READ },
      { href: '/orders', label: 'Orders', icon: ShoppingCart, perm: PERMISSIONS.ORDERS_READ },
      { href: '/shipments', label: 'Shipments', icon: Ship, perm: PERMISSIONS.SHIPMENTS_READ },
    ],
  },
  {
    section: 'Compliance & AI',
    items: [
      { href: '/documents', label: 'Documents', icon: FileText, perm: PERMISSIONS.DOCUMENTS_VIEW },
      {
        href: '/document-generation',
        label: 'Document Generation',
        icon: FileCheck2,
        perm: PERMISSIONS.DOCUMENT_GENERATION_VIEW,
      },
      { href: '/validations', label: 'Validation Center', icon: CheckSquare, perm: PERMISSIONS.VALIDATIONS_VIEW },
      { href: '/intelligence', label: 'Export Intelligence', icon: Compass },
    ],
  },
  {
    section: 'System',
    items: [
      { href: '/automation', label: 'Automation & Integrations', icon: Workflow },
      { href: '/audit-logs', label: 'Audit Logs', icon: ShieldCheck, perm: PERMISSIONS.AUDIT_READ },
    ],
  },
];

const QUICK_SEARCH_ROUTES = [
  { label: 'Buyers matching', path: '/buyers' },
  { label: 'Shipments matching', path: '/shipments' },
  { label: 'Orders matching', path: '/orders' },
  { label: 'Products matching', path: '/products' },
  { label: 'Documents matching', path: '/documents' },
];

export function AppShell({ title, subtitle, actions = null, breadcrumbs = null, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const prefersReduced = useReducedMotion();
  const {
    loading,
    authenticated,
    user,
    memberships,
    activeCompanyId,
    activeCompany,
    activeRole,
    can,
    login,
    refreshSession,
    switchCompany,
    logout,
    logoutAll,
  } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [switchingCompany, setSwitchingCompany] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);
  const [switchingToDemo, setSwitchingToDemo] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [language, setLanguage] = useState('EN');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const profileRef = useRef(null);
  const notifRef = useRef(null);
  const canRef = useRef(can);
  canRef.current = can;

  useEffect(() => {
    if (!loading && !authenticated) {
      router.replace(`/login?next=${encodeURIComponent(pathname || '/dashboard')}`);
    }
  }, [loading, authenticated, pathname, router]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadNotifications() {
      if (!authenticated || !activeCompanyId || !canRef.current(PERMISSIONS.NOTIFICATIONS_VIEW)) {
        setUnreadCount(0);
        setRecentNotifications([]);
        return;
      }
      try {
        const res = await apiClient.get('/notifications', { params: { limit: 6 } });
        if (active) {
          const items = res?.data?.items || res?.data?.notifications || [];
          setRecentNotifications(items);
          const unreadRes = items.filter((n) => !n.isRead).length;
          setUnreadCount(res?.data?.unreadCount ?? res?.meta?.unreadCount ?? unreadRes);
        }
      } catch {
        // Silent background badge refresh
      }
    }
    loadNotifications();
    return () => {
      active = false;
    };
  }, [authenticated, activeCompanyId]);

  const activeMemberships = useMemo(
    () => (memberships || []).filter((m) => m.status === 'ACTIVE' && m.companyId),
    [memberships]
  );

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((grp) => ({
        ...grp,
        items: grp.items.filter((item) => !item.perm || !activeCompanyId || can(item.perm)),
      })).filter((grp) => grp.items.length > 0),
    [activeCompanyId, can]
  );

  const computedBreadcrumbs = useMemo(() => {
    if (Array.isArray(breadcrumbs) && breadcrumbs.length > 0) return breadcrumbs;
    if (!pathname || pathname === '/dashboard') return [];
    const currentItem = NAV_GROUPS.flatMap((g) => g.items).find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
    );
    return [
      { label: 'Dashboard', href: '/dashboard' },
      { label: currentItem?.label || title || 'Module' },
    ];
  }, [breadcrumbs, pathname, title]);

  const userInitials = useMemo(() => {
    const source = user?.name || user?.email || 'U';
    return source
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
  }, [user]);

  const handleCompanyChange = async (e) => {
    const nextId = e.target.value;
    if (!nextId || nextId === activeCompanyId) return;
    setSwitchingCompany(true);
    try {
      await switchCompany(nextId);
      toast.success('Switched workspace company');
      router.refresh();
    } catch (err) {
      toast.error(err.message || 'Unable to switch company');
    } finally {
      setSwitchingCompany(false);
    }
  };

  const handleGlobalSearchSubmit = (e) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (!q) return;
    setSearchFocused(false);
    router.push(`/shipments?search=${encodeURIComponent(q)}`);
  };

  const handleMarkNotificationRead = async (notifId) => {
    try {
      await apiClient.post(`/notifications/${notifId}/read`, {});
      setRecentNotifications((prev) =>
        prev.map((n) => (n._id === notifId ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Ignore silent failure
    }
  };

  const handleSeedOwnWorkspace = async () => {
    setSeedingSample(true);
    try {
      await populateSampleWorkspace({ activeCompanyId, switchCompany, refreshSession });
      toast.success('Sample exporter workspace created & populated!');
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      toast.error(err.message || 'Could not populate sample data');
    } finally {
      setSeedingSample(false);
    }
  };

  const handleSwitchToDemoAccount = async () => {
    if (!login) return;
    setProfileMenuOpen(false);
    setSwitchingToDemo(true);
    try {
      await logout();
      await login({
        email: DEMO_ACCOUNT.email,
        password: DEMO_ACCOUNT.password,
        rememberMe: true,
      });
      toast.success(`Switched to ${DEMO_ACCOUNT.companyName} live demo`);
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      toast.error(err.message || 'Unable to open pre-seeded demo account');
    } finally {
      setSwitchingToDemo(false);
    }
  };

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    await logout();
    router.replace('/login');
  };

  const handleLogoutAll = async () => {
    setProfileMenuOpen(false);
    await logoutAll();
    router.replace('/login');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-canvas">
        <LoadingSpinner label="Verifying secure session..." />
      </div>
    );
  }

  if (!authenticated) {
    return null;
  }

  const renderSidebar = (isMobileDrawer = false) => {
    const collapsed = isMobileDrawer ? false : sidebarCollapsed;
    return (
      <div className="flex h-full flex-col bg-[#082B4C] text-slate-200">
        {/* Sidebar Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 bg-[#061D35] px-4">
          <Link href="/dashboard" className="min-w-0">
            <ExportMateLogo variant="dark" collapsed={collapsed} />
          </Link>
          {!isMobileDrawer && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          )}
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4" aria-label="Primary Sidebar Navigation">
          {visibleGroups.map((grp, gIdx) => (
            <div key={grp.section} className={gIdx > 0 && collapsed ? 'border-t border-white/10 pt-3' : ''}>
              {!collapsed && (
                <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400/80">
                  {grp.section}
                </p>
              )}
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    (item.href !== '/dashboard' && pathname?.startsWith(`${item.href}/`));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`group relative flex items-center ${
                        collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                      } rounded-lg py-2 text-[13px] font-medium transition-all duration-150 ${
                        active
                          ? 'bg-[#08B6A5] text-white shadow-sm'
                          : 'text-slate-200/85 hover:bg-[#102B50] hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-white' : 'text-slate-300 group-hover:text-[#08B6A5]'
                        }`}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Workspace Pill */}
        <div className="border-t border-white/10 bg-[#061D35]/85 p-3">
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#102B50]/75 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#08B6A5]/20 text-xs font-bold text-[#5CE8D5]">
                  {userInitials || 'EM'}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {user?.name || user?.email}
                  </p>
                  <p className="truncate text-[11px] text-[#8CE2D6]">
                    {ROLE_LABELS[activeRole] || activeRole || 'Workspace Member'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="mx-auto flex rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-surface-canvas text-ink-primary">
      {/* Desktop / Tablet Fixed Left Sidebar */}
      <aside
        className={`hidden shrink-0 transition-all duration-200 lg:sticky lg:top-0 lg:block lg:h-screen ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#061D35]/70 backdrop-blur-[1px]"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={prefersReduced ? false : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={prefersReduced ? undefined : { x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 h-full w-64 max-w-[82vw] shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-4 z-20 rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
              {renderSidebar(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Navigation Bar */}
        <header className="sticky top-0 z-30 border-b border-surface-border bg-white/95 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            {/* Left: Mobile Drawer Button + Global Search */}
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-surface-border bg-white p-2 text-ink-primary hover:bg-surface-canvas lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="relative hidden w-full max-w-md sm:block">
                <form onSubmit={handleGlobalSearchSubmit}>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary" />
                  <input
                    type="search"
                    value={globalSearch}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Search buyers, shipments, documents..."
                    className="w-full rounded-lg border border-surface-border bg-surface-canvas py-2 pl-9 pr-3 text-xs text-ink-primary placeholder:text-ink-secondary transition-colors focus:border-[#08B6A5] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08B6A5]/20"
                  />
                </form>

                {searchFocused && globalSearch.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-surface-border bg-white py-1.5 shadow-elevated">
                    {QUICK_SEARCH_ROUTES.map((item) => (
                      <button
                        key={item.path}
                        type="button"
                        onMouseDown={() => {
                          router.push(`${item.path}?search=${encodeURIComponent(globalSearch.trim())}`);
                          setSearchFocused(false);
                        }}
                        className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs text-ink-primary hover:bg-[#DDF7F2]/40"
                      >
                        <span>
                          {item.label} <strong className="text-[#078F85]">&ldquo;{globalSearch.trim()}&rdquo;</strong>
                        </span>
                        <span className="text-[11px] text-ink-secondary">{item.path}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <span className="truncate text-sm font-semibold text-ink-primary sm:hidden">
                {title || 'ExportMate AI'}
              </span>
            </div>

            {/* Right: Workspace Selector + Language + Notifications Popover + Profile */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Company Workspace Switcher */}
              {activeMemberships.length > 0 ? (
                <div className="hidden items-center gap-1.5 rounded-lg border border-surface-border bg-surface-canvas px-2.5 py-1.5 md:flex">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-[#078F85]" />
                  <select
                    id="workspace-company-select"
                    aria-label="Company workspace"
                    value={activeCompanyId || ''}
                    disabled={switchingCompany}
                    onChange={handleCompanyChange}
                    className="max-w-[175px] truncate bg-transparent text-xs font-semibold text-ink-primary focus:outline-none"
                  >
                    {activeMemberships.map((m) => {
                      const id = String(m.companyId._id || m.companyId);
                      const name = m.companyId.companyName || `Company ${id.slice(-6)}`;
                      return (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      );
                    })}
                  </select>
                </div>
              ) : (
                <Link
                  href="/company"
                  className="hidden rounded-lg border border-[#08B6A5] bg-[#DDF7F2]/60 px-3 py-1.5 text-xs font-semibold text-[#078F85] hover:bg-[#DDF7F2] md:inline-flex"
                >
                  + Create Company
                </Link>
              )}

              {/* Language Selector */}
              <div className="hidden items-center gap-1 rounded-lg border border-surface-border bg-white px-2 py-1.5 sm:flex">
                <Globe className="h-3.5 w-3.5 text-ink-secondary" />
                <select
                  aria-label="Interface language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-ink-primary focus:outline-none"
                >
                  <option value="EN">EN</option>
                  <option value="DE">DE</option>
                  <option value="ES">ES</option>
                  <option value="FR">FR</option>
                </select>
              </div>

              {/* Interactive Notification Popover */}
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotifMenuOpen((v) => !v)}
                  className="relative rounded-lg border border-surface-border bg-white p-2 text-ink-secondary transition-colors hover:bg-surface-canvas hover:text-ink-primary"
                  title="Notifications"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {notifMenuOpen && (
                    <motion.div
                      initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={prefersReduced ? undefined : { opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="absolute right-0 top-full z-40 mt-2 w-80 overflow-hidden rounded-xl border border-surface-border bg-white shadow-elevated"
                    >
                      <div className="flex items-center justify-between border-b border-surface-border px-4 py-2.5">
                        <span className="text-xs font-bold text-[#082B4C]">Notifications</span>
                        <Link
                          href="/automation?tab=notifications"
                          onClick={() => setNotifMenuOpen(false)}
                          className="text-[11px] font-semibold text-[#08B6A5] hover:text-[#078F85]"
                        >
                          Manage all
                        </Link>
                      </div>
                      {recentNotifications.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-ink-secondary">
                          No recent alerts or notifications.
                        </div>
                      ) : (
                        <div className="max-h-72 divide-y divide-surface-border overflow-y-auto">
                          {recentNotifications.map((n) => (
                            <div
                              key={n._id}
                              className={`flex items-start justify-between gap-2 px-4 py-2.5 text-xs ${
                                n.isRead ? 'bg-white' : 'bg-[#DDF7F2]/25'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-ink-primary">{n.title}</p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-secondary">
                                  {n.message}
                                </p>
                                <p className="mt-1 text-[10px] text-ink-secondary">
                                  {formatDate(n.createdAt)}
                                </p>
                              </div>
                              {!n.isRead && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkNotificationRead(n._id)}
                                  title="Mark read"
                                  className="shrink-0 rounded p-1 text-[#08B6A5] hover:bg-[#DDF7F2]"
                                >
                                  <CheckCheck className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Profile Menu */}
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="flex items-center gap-2 rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-primary transition-colors hover:bg-surface-canvas"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#082B4C] text-[10px] font-bold text-white">
                    {userInitials || 'U'}
                  </span>
                  <span className="hidden max-w-[115px] truncate lg:inline">
                    {user?.name || 'Account'}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
                </button>

                <AnimatePresence>
                  {profileMenuOpen && (
                    <motion.div
                      initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={prefersReduced ? undefined : { opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-xl border border-surface-border bg-white py-1.5 shadow-elevated"
                    >
                      <div className="border-b border-surface-border px-4 py-2.5">
                        <p className="truncate text-xs font-semibold text-ink-primary">{user?.name}</p>
                        <p className="truncate text-[11px] text-ink-secondary">{user?.email}</p>
                        {activeCompany && (
                          <p className="mt-1 truncate text-[11px] font-medium text-[#078F85]">
                            {activeCompany.companyName}
                          </p>
                        )}
                      </div>
                      <Link
                        href="/"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2 text-xs text-ink-primary hover:bg-surface-canvas"
                      >
                        <Home className="h-3.5 w-3.5 text-ink-secondary" />
                        Public Product Overview
                      </Link>
                      <Link
                        href="/company?tab=security"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2 text-xs text-ink-primary hover:bg-surface-canvas"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-ink-secondary" />
                        Profile &amp; Sessions
                      </Link>
                      <Link
                        href="/company"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2 text-xs text-ink-primary hover:bg-surface-canvas"
                      >
                        <Settings className="h-3.5 w-3.5 text-ink-secondary" />
                        Company Settings
                      </Link>
                      {user?.email !== DEMO_ACCOUNT.email && login && (
                        <button
                          type="button"
                          disabled={switchingToDemo}
                          onClick={handleSwitchToDemoAccount}
                          className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-semibold text-[#082B4C] hover:bg-[#DDF7F2]/40"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#08B6A5]" />
                          Open Pre-Seeded Demo Account
                        </button>
                      )}
                      <div className="my-1 border-t border-surface-border" />
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                      <button
                        type="button"
                        onClick={handleLogoutAll}
                        className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs text-ink-secondary hover:bg-rose-50 hover:text-rose-700"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Logout All Sessions
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* Page Header Bar with Breadcrumbs */}
          {(title || subtitle || actions) && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-border bg-white px-4 py-3.5 sm:px-6 lg:px-8">
              <div className="min-w-0">
                {computedBreadcrumbs.length > 0 && (
                  <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary">
                    {computedBreadcrumbs.map((crumb, idx) => (
                      <span key={crumb.label} className="inline-flex items-center gap-1.5">
                        {idx > 0 && <ChevronRight className="h-3 w-3 text-slate-400" />}
                        {crumb.href ? (
                          <Link href={crumb.href} className="hover:text-[#08B6A5]">
                            {crumb.label}
                          </Link>
                        ) : (
                          <span className="font-semibold text-[#082B4C]">{crumb.label}</span>
                        )}
                      </span>
                    ))}
                  </nav>
                )}
                {title && <h1 className="truncate text-lg font-bold tracking-tight text-ink-primary">{title}</h1>}
                {subtitle && <p className="truncate text-xs text-ink-secondary">{subtitle}</p>}
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
          )}
        </header>

        {!activeCompanyId && pathname !== '/company' && pathname !== '/dashboard' && (
          <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8CE2D6] bg-[#DDF7F2]/40 px-4 py-3 text-xs text-[#082B4C] sm:mx-6 lg:mx-8">
            <span>
              Your account does not have an active company workspace yet. Initialize sample data or open the pre-seeded demo workspace to explore ExportMate AI immediately.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={seedingSample || switchingToDemo}
                onClick={handleSeedOwnWorkspace}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-3 py-1.5 font-semibold text-white hover:bg-[#078F85] disabled:opacity-60"
              >
                {seedingSample && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Initialize Sample Workspace
              </button>
              {login && (
                <button
                  type="button"
                  disabled={seedingSample || switchingToDemo}
                  onClick={handleSwitchToDemoAccount}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#082B4C] px-3 py-1.5 font-semibold text-white hover:bg-[#102B50] disabled:opacity-60"
                >
                  {switchingToDemo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Open Pre-Seeded Demo
                </button>
              )}
              <Link
                href="/company"
                className="rounded-lg border border-surface-border bg-white px-3 py-1.5 font-semibold text-ink-primary hover:bg-surface-canvas"
              >
                Set Up Manually
              </Link>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
