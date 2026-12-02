import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { APP_ROUTES, getRouteForTab } from '../routes';
import {
  LayoutDashboard, Building2, Package, Layers,
  FileCode, Printer, History, BarChart3,
  HardDriveDownload, FlaskConical, ShieldCheck, UserCog,
  LogOut, PanelLeftClose, PanelLeftOpen
} from 'lucide-react';

interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ collapsed = false, onToggleCollapse }) => {
  const { currentUser, products, templates, batches, hasPermission, logout, currentOrganization } = useApp();

  const isSuperAdmin = currentUser.role === 'SuperAdmin';
  const pendingProducts  = products.filter(p => p.status === 'Pending Approval').length;
  const pendingTemplates = templates.filter(t => t.status === 'In Review' || t.status === 'Draft').length;
  const pendingRequests  = batches.reduce((acc, b) => acc + b.drums.filter(d => !!d.pendingRequestType).length, 0);

  const canAccessTab = (tabId: string): boolean => {
    if (isSuperAdmin) return true;
    switch (tabId) {
      case 'dashboard':
        return true;
      case 'printing':
        return hasPermission('print_labels') || hasPermission('reprint_labels');
      case 'batches':
        return hasPermission('create_batch') || hasPermission('edit_batch');
      case 'products':
        return hasPermission('edit_products');
      case 'templates':
        return hasPermission('edit_templates');
      case 'company':
        return hasPermission('edit_company_info');
      case 'securityHub':
        return hasPermission('manage_users');
      case 'audit':
      case 'reports':
        return hasPermission('view_audit');
      case 'backup':
        return hasPermission('backup_archive') || hasPermission('license_management');
      default:
        return true;
    }
  };

  const groups = isSuperAdmin
    ? [
        {
          heading: 'PLATFORM',
          items: [
            { id: 'superadmin', label: 'Platform & Licenses', icon: ShieldCheck, roles: APP_ROUTES.superadmin.roles },
          ]
        },
        {
          heading: 'GOVERNANCE',
          items: [
            { id: 'audit',   label: 'Global Audit Trail',   icon: History,           roles: APP_ROUTES.audit.roles },
            { id: 'backup',  label: 'Cloud Backup & SLA',   icon: HardDriveDownload, roles: APP_ROUTES.backup.roles },
          ]
        }
      ]
    : [
        {
          heading: 'MAIN',
          items: [
            { id: 'dashboard', label: APP_ROUTES.dashboard.title, icon: LayoutDashboard, roles: APP_ROUTES.dashboard.roles },
            {
              id: 'batches',
              label: APP_ROUTES.batches.title,
              icon: Layers,
              roles: APP_ROUTES.batches.roles,
              badge: pendingRequests > 0 ? String(pendingRequests) : undefined
            },
            { id: 'printing',  label: APP_ROUTES.printing.title,  icon: Printer, roles: APP_ROUTES.printing.roles },
            {
              id: 'products',
              label: APP_ROUTES.products.title,
              icon: Package,
              roles: APP_ROUTES.products.roles,
              badge: pendingProducts > 0 ? String(pendingProducts) : undefined
            },
            {
              id: 'templates',
              label: APP_ROUTES.templates.title,
              icon: FileCode,
              roles: APP_ROUTES.templates.roles,
              badge: pendingTemplates > 0 ? String(pendingTemplates) : undefined
            },
          ]
        },
        {
          heading: 'MANAGEMENT',
          items: [
            { id: 'company', label: APP_ROUTES.company.title, icon: Building2, roles: APP_ROUTES.company.roles },
            { id: 'securityHub', label: APP_ROUTES.securityHub.title, icon: UserCog, roles: APP_ROUTES.securityHub.roles },
            { id: 'audit',   label: APP_ROUTES.audit.title,   icon: History,           roles: APP_ROUTES.audit.roles },
            { id: 'reports', label: APP_ROUTES.reports.title, icon: BarChart3,         roles: APP_ROUTES.reports.roles },
            { id: 'backup',  label: APP_ROUTES.backup.title,  icon: HardDriveDownload, roles: APP_ROUTES.backup.roles },
          ]
        },
      ];

  return (
    <aside
      className={`${
        collapsed ? 'w-[80px]' : 'w-[236px]'
      } bg-white flex flex-col shrink-0 sticky top-0 h-screen z-20 transition-all duration-200 shadow-[4px_0_24px_rgba(3,2,41,0.025)]`}
    >
      {/* Brand Header matching Base SaaS Logo Mark */}
      <div className={`h-20 flex items-center ${collapsed ? 'justify-center px-3' : 'justify-between px-6'} shrink-0`}>
        <Link
          to={isSuperAdmin ? APP_ROUTES.superadmin.path : APP_ROUTES.dashboard.path}
          className="flex items-center gap-3 min-w-0 group"
          title={isSuperAdmin ? 'Camel Cloud' : 'PharmLabel Pro'}
        >
          <div className="w-10 h-10 rounded-full bg-[#605BFF] flex items-center justify-center shadow-[0_6px_18px_rgba(96,91,255,0.32)] shrink-0 transition-transform group-hover:scale-105">
            {isSuperAdmin ? <ShieldCheck className="w-5 h-5 text-white" /> : <FlaskConical className="w-5 h-5 text-white" />}
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-extrabold text-[17px] text-[#030229] tracking-tight truncate">
                {isSuperAdmin ? 'Camel Cloud' : 'PharmLabel'}
              </div>
            </div>
          )}
        </Link>

        {!collapsed && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            className="w-7 h-7 rounded-lg text-[#9CA3AF] hover:text-[#605BFF] hover:bg-[#F4F3FF] flex items-center justify-center transition"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {collapsed && onToggleCollapse && (
        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            className="w-8 h-8 rounded-lg text-[#9CA3AF] hover:text-[#605BFF] hover:bg-[#F4F3FF] flex items-center justify-center transition"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto py-2 space-y-5">
        {groups.map(group => {
          const visibleItems = group.items.filter(item => item.roles.includes(currentUser.role) && canAccessTab(item.id));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.heading}>
              {!collapsed && (
                <div className="text-[10px] font-bold text-[#9CA3AF] tracking-widest uppercase px-6 mb-2">
                  {group.heading}
                </div>
              )}
              <div className="space-y-1">
                {visibleItems.map(item => {
                  const Icon = item.icon;

                  return (
                    <NavLink
                      key={item.id}
                      to={getRouteForTab(item.id)}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `w-full flex items-center ${collapsed ? 'justify-center px-3' : 'gap-3.5 px-6'} py-3 text-[13px] transition-all ${
                          isActive
                            ? 'nav-active font-bold text-[#605BFF]'
                            : 'font-semibold text-[#7D8592] hover:text-[#030229] hover:bg-[#F7F7FB]/70'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#605BFF]' : 'text-[#9CA3AF]'}`} />
                          {!collapsed && <span className="flex-1 text-left truncate">{item.label}</span>}
                          {!collapsed && item.badge && (
                            <span className="bg-[#FEE2E2] text-[#D11A2A] text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Bottom Compliance Card (matches Base SaaS bottom highlight card) & User Strip */}
      <div className={`${collapsed ? 'px-3 pb-4' : 'px-5 pb-5'} pt-3 space-y-4 shrink-0`}>
        {!collapsed && (
          <div className="rounded-[16px] bg-gradient-to-b from-[#F4F3FF] to-[#EEF2FF] p-4 text-center">
            <div className="w-10 h-10 rounded-full bg-white shadow-xs flex items-center justify-center mx-auto mb-2.5 text-[#605BFF]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="text-[11px] font-extrabold text-[#030229]">
              21 CFR Part 11 Active
            </div>
            <div className="text-[10px] text-[#6E7191] mt-0.5 truncate">
              {isSuperAdmin ? 'Platform Governance Mode' : (currentOrganization?.name || 'GxP Serialization')}
            </div>
            <Link
              to={isSuperAdmin ? APP_ROUTES.superadmin.path : APP_ROUTES.backup.path}
              className="mt-3 block w-full py-2 rounded-[10px] bg-[#605BFF] hover:bg-[#4B45E5] text-white text-[11px] font-bold shadow-[0_6px_14px_rgba(96,91,255,0.24)] transition"
            >
              {isSuperAdmin ? 'Manage Tenants' : 'Backup & License'}
            </Link>
          </div>
        )}

        {/* User Footer Row */}
        <div className={`flex items-center ${collapsed ? 'flex-col gap-2.5' : 'justify-between gap-2.5'} pt-1`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EFEFFF] text-[#605BFF] font-extrabold text-sm flex items-center justify-center shrink-0">
              {currentUser.name.charAt(0).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-bold text-xs text-[#030229] truncate">{currentUser.name}</div>
                <div className="text-[11px] text-[#6E7191] font-medium truncate">{currentUser.role}</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={logout}
            title="Sign Out"
            className="w-8 h-8 rounded-lg text-[#9CA3AF] hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
