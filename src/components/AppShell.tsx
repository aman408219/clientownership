import React, { useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  CalendarClock,
  CheckCheck,
  FileSearch,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCircle,
  UserPlus,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { NotificationRecord, PublicUser } from '../types';
import { formatDateTime, Modal } from './SharedUI';

export type NavKey =
  | 'dashboard'
  | 'check'
  | 'register'
  | 'clients'
  | 'expiry'
  | 'disputes'
  | 'brokers'
  | 'kyc'
  | 'projects'
  | 'pipeline'
  | 'duplicates'
  | 'logs'
  | 'integrations'
  | 'settings'
  | 'profile'
  | 'help';

interface NavItem {
  key: NavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
}

const ADMIN_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Registry' },
  { key: 'clients', label: 'Clients', icon: Users, group: 'Registry' },
  { key: 'check', label: 'Check Client', icon: FileSearch, group: 'Registry' },
  { key: 'expiry', label: 'Expiry & Renewals', icon: CalendarClock, group: 'Registry' },
  { key: 'disputes', label: 'Disputes', icon: Scale, group: 'Operations' },
  { key: 'duplicates', label: 'Duplicate Attempts', icon: ShieldAlert, group: 'Operations' },
  { key: 'pipeline', label: 'Sales Pipeline', icon: FolderKanban, group: 'Operations' },
  { key: 'projects', label: 'Projects & Units', icon: Building2, group: 'Operations' },
  { key: 'brokers', label: 'Brokers & Agents', icon: UserCheck, group: 'Administration' },
  { key: 'kyc', label: 'KYC Queue', icon: ShieldCheck, group: 'Administration' },
  { key: 'logs', label: 'Search & Audit Logs', icon: ScrollText, group: 'Administration' },
  { key: 'integrations', label: 'Integrations (GHL)', icon: Webhook, group: 'Administration' },
  { key: 'settings', label: 'Settings', icon: Settings, group: 'Administration' },
  { key: 'profile', label: 'My Profile', icon: UserCircle, group: 'Account' },
  { key: 'help', label: 'Help Center', icon: HelpCircle, group: 'Account' },
];

const MEMBER_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
  { key: 'check', label: 'Check Client', icon: FileSearch, group: 'Workspace' },
  { key: 'register', label: 'Register Client', icon: UserPlus, group: 'Workspace' },
  { key: 'clients', label: 'My Registrations', icon: Users, group: 'Workspace' },
  { key: 'expiry', label: 'My Expiry', icon: CalendarClock, group: 'Workspace' },
  { key: 'disputes', label: 'Disputes', icon: Scale, group: 'Workspace' },
  { key: 'projects', label: 'Projects', icon: Building2, group: 'Reference' },
  { key: 'duplicates', label: 'Duplicate Attempts', icon: ShieldAlert, group: 'Reference' },
  { key: 'logs', label: 'Search Logs', icon: ScrollText, group: 'Reference' },
  { key: 'profile', label: 'Profile & KYC', icon: UserCircle, group: 'Account' },
  { key: 'help', label: 'Help Center', icon: HelpCircle, group: 'Account' },
];

interface AppShellProps {
  user: PublicUser;
  companyName: string;
  activeNav: NavKey;
  onNavigate: (key: NavKey) => void;
  onLogout: () => void;
  refreshSignal: number;
  children: React.ReactNode;
}

const SIDEBAR_PREF_KEY = 'emperium_sidebar_open';

export function AppShell({
  user,
  companyName,
  activeNav,
  onNavigate,
  onLogout,
  refreshSignal,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Floating tooltip for collapsed icon rail (never clipped by scroll container)
  const [railTooltip, setRailTooltip] = useState<{ label: string; top: number; left: number } | null>(
    null
  );

  const navItems = user.role === 'admin' ? ADMIN_NAV : MEMBER_NAV;
  const activeItem = navItems.find((i) => i.key === activeNav) || navItems[0];
  const groups = Array.from(new Set(navItems.map((i) => i.group)));

  function toggleDesktopSidebar() {
    setRailTooltip(null);
    setDesktopOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_PREF_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  function showTooltip(e: React.MouseEvent<HTMLElement>, label: string) {
    if (desktopOpen) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setRailTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  }

  async function loadNotifications() {
    try {
      const res = await api.listNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // silently ignore transient notification fetch errors
    }
  }

  useEffect(() => {
    loadNotifications();
  }, [user.id, refreshSignal]);

  // Below lg the document is the scroller, so start each page at the top
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeNav]);

  useEffect(() => {
    if (desktopOpen) setRailTooltip(null);
  }, [desktopOpen]);

  async function handleReadAll() {
    try {
      await api.readAllNotifications();
      toast.success('All notifications marked as read.');
      loadNotifications();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to update notifications.');
    }
  }

  async function handleReadOne(id: string) {
    try {
      await api.readNotification(id);
      loadNotifications();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to update notifications.');
    }
  }

  async function handleDeleteOne(id: string) {
    try {
      await api.deleteNotification(id);
      toast.success('Notification deleted.');
      loadNotifications();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to update notifications.');
    }
  }

  const roleLabel =
    user.role === 'admin'
      ? 'Administrator'
      : user.role === 'agent'
      ? 'Company Agent'
      : 'External Broker';

  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen bg-white text-[#111827] lg:flex lg:h-[100dvh] lg:overflow-hidden">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px] animate-fade-in lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Floating unclipped tooltip for collapsed icon rail */}
      {!desktopOpen && railTooltip && (
        <div
          style={{ top: railTooltip.top, left: railTooltip.left }}
          className="pointer-events-none fixed z-50 hidden -translate-y-1/2 items-center rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-white shadow-lg animate-fade-in lg:flex whitespace-nowrap"
        >
          {railTooltip.label}
        </div>
      )}

      {/* Collapsible Sidebar (off-canvas mobile, smooth icon-rail collapse desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-[100dvh] shrink-0 flex-col border-r border-slate-800 bg-[#111827] text-slate-200 transition-[width,transform] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] lg:static lg:h-full lg:translate-x-0 no-print ${
          mobileOpen ? 'w-[252px] translate-x-0 shadow-2xl' : 'w-[252px] -translate-x-full'
        } ${desktopOpen ? 'lg:w-[252px]' : 'lg:w-[74px]'}`}
      >
        {/* Brand Header */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-slate-800/90 transition-all duration-200 ${
            desktopOpen ? 'justify-between px-5' : 'lg:justify-center lg:px-2 px-5 justify-between'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onNavigate('dashboard');
              setMobileOpen(false);
            }}
            onMouseEnter={(e) => showTooltip(e, 'Emperium — Dashboard')}
            onMouseLeave={() => setRailTooltip(null)}
            className="group flex items-center text-left focus:outline-none"
          >
            {/* Full logo for expanded desktop sidebar & mobile drawer */}
            <div
              className={`items-center justify-center rounded-lg bg-white px-2.5 py-1 shadow-sm transition-opacity duration-150 group-hover:opacity-95 ${
                desktopOpen ? 'inline-flex' : 'inline-flex lg:hidden'
              }`}
            >
              <img
                src="/assets/aistudio/emperium-logo_b8bd3575.png"
                alt="Emperium Building Values"
                className="h-10 w-auto object-contain"
              />
            </div>

            {/* Cleanly cropped tower emblem for collapsed desktop icon rail */}
            <div
              className={`h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white shadow-sm transition-transform duration-150 group-hover:scale-105 ${
                desktopOpen ? 'hidden' : 'hidden lg:block'
              }`}
            >
              <img
                src="/assets/aistudio/emperium-logo_b8bd3575.png"
                alt="Emperium"
                className="-ml-[32.5%] -mt-[5%] h-[165%] w-[165%] max-w-none object-contain"
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>

          {desktopOpen && (
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label="Collapse sidebar to icons"
              className="hidden h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-all duration-150 hover:bg-slate-800 hover:text-white lg:flex"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav
          onScroll={() => setRailTooltip(null)}
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 ${desktopOpen ? 'px-3' : 'lg:px-2.5 px-3'}`}
        >
          {groups.map((group, gIdx) => (
            <div key={group} className={gIdx === groups.length - 1 ? '' : 'mb-4'}>
              {desktopOpen ? (
                <p className="mb-1.5 px-3 text-[11px] font-medium text-slate-500">
                  {group}
                </p>
              ) : (
                <>
                  <p className="mb-1.5 px-3 text-[11px] font-medium text-slate-500 lg:hidden">
                    {group}
                  </p>
                  {gIdx > 0 && (
                    <div className="mx-auto my-3 hidden h-px w-8 bg-slate-800 lg:block" />
                  )}
                </>
              )}

              <div className="space-y-1">
                {navItems
                  .filter((i) => i.group === group)
                  .map((item) => {
                    const Icon = item.icon;
                    const active = item.key === activeNav;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          onNavigate(item.key);
                          setMobileOpen(false);
                          setRailTooltip(null);
                        }}
                        onMouseEnter={(e) => showTooltip(e, item.label)}
                        onMouseLeave={() => setRailTooltip(null)}
                        aria-label={item.label}
                        className={`group flex w-full items-center rounded-lg text-sm transition-all duration-150 whitespace-nowrap ${
                          desktopOpen
                            ? 'gap-2.5 px-3 py-2 text-left'
                            : 'lg:mx-auto lg:h-10 lg:w-10 lg:justify-center lg:px-0 gap-2.5 px-3 py-2'
                        } ${
                          active
                            ? 'bg-[#0F766E] font-medium text-white'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <Icon
                          className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 ${
                            active
                              ? 'text-white'
                              : 'text-slate-400 group-hover:scale-105 group-hover:text-white'
                          }`}
                        />
                        <span className={`truncate ${desktopOpen ? '' : 'lg:hidden'}`}>
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom User & Sign Out */}
        <div
          className={`shrink-0 border-t border-slate-800/90 ${
            desktopOpen ? 'p-4' : 'lg:flex lg:flex-col lg:items-center lg:gap-2.5 lg:p-3 p-4'
          }`}
        >
          <div
            onMouseEnter={(e) => showTooltip(e, `${user.name} · ${roleLabel}`)}
            onMouseLeave={() => setRailTooltip(null)}
            className={`flex items-center gap-3 min-w-0 ${desktopOpen ? 'mb-3' : 'lg:mb-0 mb-3'}`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 font-display text-xs font-semibold text-teal-300 ring-1 ring-slate-700/70">
              {initials}
            </div>
            <div className={`min-w-0 ${desktopOpen ? '' : 'lg:hidden'}`}>
              <p className="truncate text-sm font-medium text-white">{user.name}</p>
              <p className="truncate text-xs text-slate-400">
                {roleLabel} · {user.loginId}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setRailTooltip(null);
              setSignOutConfirmOpen(true);
            }}
            onMouseEnter={(e) => showTooltip(e, 'Sign Out')}
            onMouseLeave={() => setRailTooltip(null)}
            aria-label="Sign Out"
            className={`flex items-center justify-center rounded-lg border border-slate-700/90 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-slate-500 hover:bg-slate-800 hover:text-white ${
              desktopOpen ? 'w-full gap-2 px-3 py-2' : 'lg:h-10 lg:w-10 lg:px-0 w-full gap-2 px-3 py-2'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={desktopOpen ? '' : 'lg:hidden'}>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:h-full lg:overflow-hidden">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 lg:static lg:px-8 no-print">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile drawer toggle */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Desktop expand/collapse icon-rail toggle */}
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label={desktopOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              aria-expanded={desktopOpen}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 lg:flex"
            >
              {desktopOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>

            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline whitespace-nowrap">
                {companyName}
              </span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <h1 className="truncate font-display text-base font-semibold text-slate-900">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user.role !== 'admin' && activeNav !== 'register' && (
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="hidden items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-all duration-150 hover:-translate-y-px hover:bg-[#115E59] hover:shadow whitespace-nowrap sm:inline-flex"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Register Client
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) loadNotifications();
                }}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B91C1C] px-1 font-mono text-[10px] font-medium text-white tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute right-0 z-20 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl animate-popover-enter">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                      <span className="text-sm font-semibold text-slate-900">
                        Notifications ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleReadAll}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto overscroll-contain divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-8 text-center text-sm text-slate-500">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`px-4 py-3 text-sm transition-colors hover:bg-slate-50 ${
                              n.read ? 'bg-white' : 'bg-teal-50/40'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium text-slate-900">{n.title}</p>
                              <div className="flex items-center gap-1 shrink-0">
                                {!n.read && (
                                  <button
                                    type="button"
                                    onClick={() => handleReadOne(n.id)}
                                    title="Mark as read"
                                    className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-[#0F766E]"
                                  >
                                    <CheckCheck className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOne(n.id)}
                                  title="Delete notification"
                                  className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-[#B91C1C]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                            <p className="mt-1 font-mono text-[11px] text-slate-400">
                              {formatDateTime(n.createdAt)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Below lg the document scrolls. A scroll container here would swallow touch swipes. */}
        <div className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain">
          <main
            key={activeNav}
            className="mx-auto w-full max-w-[1440px] px-5 py-6 lg:px-8 lg:py-8 animate-view-enter"
          >
            {children}
          </main>
        </div>
      </div>

      <Modal
        open={signOutConfirmOpen}
        title="Confirm Sign Out"
        onClose={() => setSignOutConfirmOpen(false)}
        maxWidth="max-w-sm"
      >
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-[#B91C1C]">
              <LogOut className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900">
                Are you sure you want to sign out?
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Signed in as <span className="font-medium text-slate-700">{user.name}</span> (
                <span className="font-mono">{user.loginId}</span>).
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setSignOutConfirmOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setSignOutConfirmOpen(false);
                onLogout();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B91C1C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#991B1B]"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
