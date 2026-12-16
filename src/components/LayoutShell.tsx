import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  DatabaseBackup,
  FilePlus2,
  FileSpreadsheet,
  FolderKanban,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Printer,
  ReceiptText,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatRoleLabel, getTanzaniaNowParts, INSTITUTE_INFO } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import type { ModuleId } from '../types/institute';
import { InstituteLogo } from './InstituteLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface NavGroup {
  label: string;
  items: { id: ModuleId; title: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ id: 'dashboard', title: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Management',
    items: [{ id: 'staff-management', title: 'Staff Management', icon: UserCog }],
  },
  {
    label: 'Admissions & Courses',
    items: [
      { id: 'student-registration', title: 'Student Registration', icon: UserPlus },
      { id: 'registration-records', title: 'Registration Records', icon: Users },
      { id: 'courses', title: 'Courses', icon: BookOpen },
      { id: 'course-form', title: 'Course Form', icon: FilePlus2 },
    ],
  },
  {
    label: 'Attendance',
    items: [
      { id: 'attendance', title: 'Attendance', icon: CalendarCheck },
      { id: 'attendance-records', title: 'Attendance Records', icon: ClipboardCheck },
      { id: 'attendance-list', title: 'Attendance List', icon: ClipboardList },
    ],
  },
  {
    label: 'Finance & Payments',
    items: [
      { id: 'payments', title: 'Payments', icon: CreditCard },
      { id: 'payment-form', title: 'Payment Form', icon: ReceiptText },
      { id: 'payment-records', title: 'Payment Records', icon: FolderKanban },
      { id: 'payment-list', title: 'Payment List', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Outreach, Reports & Print',
    items: [
      { id: 'outreach', title: 'Outreach Program', icon: UserCheck },
      { id: 'reports', title: 'Reports', icon: BarChart3 },
      { id: 'print-list', title: 'Print List', icon: Printer },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'activity-logs', title: 'Activity Logs', icon: Activity },
      { id: 'backup-restore', title: 'Backup & Restore', icon: DatabaseBackup },
    ],
  },
];

const MODULE_TITLES: Record<ModuleId, string> = {
  dashboard: 'Dashboard',
  'student-registration': 'Student Registration',
  'registration-records': 'Registration Records',
  courses: 'Courses',
  'course-form': 'Course Form',
  attendance: 'Attendance',
  'attendance-records': 'Attendance Records',
  'attendance-list': 'Attendance List',
  payments: 'Payments',
  'payment-form': 'Payment Form',
  'payment-records': 'Payment Records',
  'payment-list': 'Payment List',
  reports: 'Reports',
  outreach: 'Outreach Program',
  'print-list': 'Print List',
  'staff-management': 'Staff Management',
  'activity-logs': 'Activity Logs',
  'backup-restore': 'Data Backup & Restore',
  profile: 'My Staff Profile',
};

export function LayoutShell({
  activeModule,
  onNavigate,
  children,
}: {
  activeModule: ModuleId;
  onNavigate: (id: ModuleId) => void;
  children: React.ReactNode;
}) {
  const { staffProfile, portalSettings, canAccessModule, switchSharedMember, signOutUser } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const tz = getTanzaniaNowParts();

  const handleSelect = (id: ModuleId) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-left focus:outline-none cursor-pointer min-w-0"
        >
          <InstituteLogo
            alt="FWVI Logo"
            className="w-9 h-9 rounded-lg object-contain border border-white/25 bg-white p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold text-white leading-tight truncate">{INSTITUTE_INFO.name}</div>
            <div className="text-[11px] text-amber-300 mt-0.5 truncate">{INSTITUTE_INFO.location}</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => {
          const allowedItems = group.items.filter((item) => canAccessModule(item.id));
          if (allowedItems.length === 0) return null;
          return (
            <div key={group.label}>
              <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {allowedItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg transition-colors text-left cursor-pointer ${
                        isActive
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-2">
        <button
          type="button"
          onClick={() => handleSelect('profile')}
          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
            activeModule === 'profile' ? 'bg-slate-800 text-white' : 'hover:bg-slate-800/70'
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{staffProfile?.fullName}</div>
            <div className="text-[11px] text-slate-400 truncate">
              {formatRoleLabel(staffProfile?.role)} · {staffProfile?.email}
            </div>
          </div>
        </button>
        <PWAInstallButton variant="full" />
        {portalSettings?.sharedModeEnabled && (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              switchSharedMember();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-amber-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <UserCog className="w-3.5 h-3.5" />
            Switch Role / Badili Mtumiaji
          </button>
        )}
        <button
          type="button"
          onClick={signOutUser}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-red-700 hover:text-white rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 no-print sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <InstituteLogo
              alt="FWVI Logo"
              className="w-7 h-7 rounded-md object-contain border border-slate-200 bg-white p-0.5 lg:hidden shrink-0"
            />

            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => handleSelect('dashboard')}
                className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span className="hidden sm:inline">Dashboard</span>
              </button>
              {activeModule !== 'dashboard' && (
                <>
                  <span className="text-slate-300">/</span>
                  <span className="font-semibold text-slate-900 truncate">{MODULE_TITLES[activeModule]}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
              <span>{tz.dateStr}</span>
              <span aria-hidden="true">·</span>
              <span>EAT (Tanzania)</span>
            </div>
            <PWAInstallButton variant="compact" />
            {activeModule !== 'dashboard' && (
              <button
                type="button"
                onClick={() => handleSelect('dashboard')}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Return to Dashboard
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
