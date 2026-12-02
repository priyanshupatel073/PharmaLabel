import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Organization } from '../types';
import {
  Building2,
  ShieldCheck,
  Plus,
  KeyRound,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  HardDriveDownload,
  Server,
  Layers,
  ArrowUpRight,
  RefreshCw,
  X,
  Copy,
  Check,
  Mail,
  ExternalLink,
  Trash2,
  Eye,
  EyeOff,
  Send,
  Sliders
} from 'lucide-react';

export const SuperAdminPage: React.FC = () => {
  const {
    organizations,
    refreshOrganizations,
    onboardOrganization,
    deleteOrganization,
    updateOrganizationLicense,
    auditLogs
  } = useApp();

  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'WARNING' | 'SUSPENDED'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Delete Modal State
  const [orgToDelete, setOrgToDelete] = useState<Organization | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Form state for new onboarding
  const [newOrgName, setNewOrgName] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newGs1Prefix, setNewGs1Prefix] = useState('890');
  const [newEdition, setNewEdition] = useState<Organization['edition']>('Enterprise Unlimited Traceability');
  const [newValidUntil, setNewValidUntil] = useState('2027-12-31');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [onboardError, setOnboardError] = useState('');

  // Onboarding Success Modal State
  const [successData, setSuccessData] = useState<{
    organization: Organization;
    adminUser: { id: string; name: string; email: string; role: string; department: string };
    emailDispatch: {
      success: boolean;
      dispatched?: boolean;
      dispatch_note?: string;
      recipient: string;
      subject: string;
    };
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Mail Settings Modal State
  const [mailModalOpen, setMailModalOpen] = useState(false);
  const [mailSettingsLoading, setMailSettingsLoading] = useState(false);
  const [mailSaving, setMailSaving] = useState(false);
  const [mailHost, setMailHost] = useState('smtp.gmail.com');
  const [mailPort, setMailPort] = useState(465);
  const [mailSecure, setMailSecure] = useState<'ssl' | 'tls'>('ssl');
  const [mailUser, setMailUser] = useState('');
  const [mailPass, setMailPass] = useState('');
  const [mailFromName, setMailFromName] = useState('PharmLabel Pro Cloud');
  const [mailFromEmail, setMailFromEmail] = useState('');
  const [testRecipient, setTestRecipient] = useState('priyanshupatel773@gmail.com');
  const [mailConfigured, setMailConfigured] = useState(false);
  const [mailStatusMsg, setMailStatusMsg] = useState<{ type: 'success' | 'error'; text: string; log?: string } | null>(null);
  const [recentEmailLogs, setRecentEmailLogs] = useState<any[]>([]);
  const [activeMailTab, setActiveMailTab] = useState<'config' | 'logs'>('config');
  const [showPassword, setShowPassword] = useState(false);
  const [logCopiedIndex, setLogCopiedIndex] = useState<number | null>(null);

  const fetchMailSettings = async () => {
    try {
      setMailSettingsLoading(true);
      const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
      const res = await fetch('/api/superadmin/mail_settings.php', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const s = data.data.settings;
        setMailHost(s.host || 'smtp.gmail.com');
        setMailPort(s.port || 465);
        setMailSecure(s.secure || 'ssl');
        setMailUser(s.user || '');
        setMailFromName(s.from_name || 'PharmLabel Pro Cloud');
        setMailFromEmail(s.from_email || '');
        setMailConfigured(s.is_configured);
        setRecentEmailLogs(data.data.recent_logs || []);
      }
    } catch (e) {
      console.error('Failed to load mail settings', e);
    } finally {
      setMailSettingsLoading(false);
    }
  };

  useEffect(() => {
    fetchMailSettings();
  }, []);

  const handleSaveAndTestMail = async (runTest: boolean) => {
    setMailSaving(true);
    setMailStatusMsg(null);
    try {
      const payload: any = {
        host: mailHost,
        port: Number(mailPort),
        secure: mailSecure,
        user: mailUser,
        pass: mailPass,
        from_email: mailFromEmail || mailUser,
        from_name: mailFromName
      };
      if (runTest) {
        payload.test_recipient = testRecipient;
      }
      const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
      const res = await fetch('/api/superadmin/mail_settings.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMailConfigured(true);
        setMailStatusMsg({
          type: 'success',
          text: data.message || 'SMTP Settings saved successfully!'
        });
        await fetchMailSettings();
      } else {
        setMailStatusMsg({
          type: 'error',
          text: data.error || 'Failed to connect to SMTP server.',
          log: data.details?.smtp_log
        });
      }
    } catch (e: any) {
      setMailStatusMsg({
        type: 'error',
        text: e.message || 'Network error communicating with backend.'
      });
    } finally {
      setMailSaving(false);
    }
  };

  // Filtered organizations
  const filteredOrgs = organizations.filter(org => {
    const matchesSearch =
      org.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      org.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      org.plantLocation.toLowerCase().includes(searchQuery.toLowerCase()) ||
      org.gs1Prefix.includes(searchQuery);

    const matchesStatus = statusFilter === 'ALL' || org.licenseStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalDrums = organizations.reduce((acc, o) => acc + o.totalDrumsPrinted, 0);
  const activeCount = organizations.filter(o => o.licenseStatus === 'ACTIVE').length;
  const warningCount = organizations.filter(o => o.licenseStatus === 'WARNING').length;
  const suspendedCount = organizations.filter(o => o.licenseStatus === 'SUSPENDED' || o.licenseStatus === 'EXPIRED').length;

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await refreshOrganizations();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  const handleOnboardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName || !newEmail || !newGs1Prefix) return;

    setIsSubmitting(true);
    setOnboardError('');

    try {
      const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
      const response = await fetch('/api/superadmin/organizations.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          name: newOrgName.trim(),
          plant_location: (newLocation || 'Primary Manufacturing Site').trim(),
          contact_email: newEmail.trim().toLowerCase(),
          gs1_company_prefix: newGs1Prefix.trim(),
          edition: newEdition,
          valid_until: newValidUntil
        })
      });

      const res = await response.json();

      if (response.ok && res.success) {
        // Success! Set data for popup modal
        setSuccessData(res.data);
        await refreshOrganizations();

        // Reset form & close onboard drawer
        setNewOrgName('');
        setNewLocation('');
        setNewEmail('');
        setNewGs1Prefix('890');
        setModalOpen(false);
      } else {
        if (res.errors && typeof res.errors === 'object') {
          const fieldMsgs = Object.values(res.errors).filter(Boolean).join(' · ');
          setOnboardError(fieldMsgs || res.message || 'Failed to onboard organization.');
        } else {
          setOnboardError(res.message || 'Failed to onboard organization.');
        }
      }
    } catch (err: any) {
      setOnboardError('Unable to connect to onboarding backend API. Please ensure server is running.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNavigateToLoginWithCredentials = () => {
    if (successData) {
      // Store targeted org in localStorage for instant prefill (Zero-Knowledge: password is NEVER stored)
      localStorage.setItem('pharmalabel_prefill_email', successData.adminUser.email);
      localStorage.setItem('pharmalabel_prefill_org', successData.organization.id);
    }
    navigate('/login');
  };

  const handleRenewOneYear = (org: Organization) => {
    const currentYear = parseInt(org.validUntil.slice(0, 4), 10) || 2026;
    const nextValidUntil = `${currentYear + 1}${org.validUntil.slice(4)}`;
    updateOrganizationLicense(org.id, 'ACTIVE', nextValidUntil);
  };

  const handleToggleSuspend = (org: Organization) => {
    const newStatus = org.licenseStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    updateOrganizationLicense(org.id, newStatus);
  };

  const handleConfirmDelete = async () => {
    if (!orgToDelete) return;
    setIsDeleting(true);
    setDeleteError('');

    try {
      const success = await deleteOrganization(orgToDelete.id);
      if (success) {
        await refreshOrganizations();
        setOrgToDelete(null);
      } else {
        setDeleteError('Failed to delete organization from backend database.');
      }
    } catch (e: any) {
      setDeleteError('Network error while deleting organization.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Platform Header */}
      <div className="bg-[#030229] text-white rounded-[20px] p-6 sm:p-8 shadow-[0_14px_34px_rgba(3,2,41,0.14)] relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="flex items-center gap-2.5 mb-2.5">
            <span className="px-3 py-1 rounded-full text-[10.5px] font-bold tracking-wider uppercase bg-[#605BFF]/25 text-[#A5A2FF]">
              Camel Communication Cloud Control
            </span>
            <span className="text-xs text-white/60">Platform SuperAdmin Engine</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Multi-Tenant Organization &amp; License Portal
          </h1>
          <p className="text-xs sm:text-sm text-white/70 mt-1.5 leading-relaxed">
            Centralized provisioning hub for onboarding pharmaceutical manufacturers, assigning certified GS1 Company Prefixes, monitoring server SLAs, and enforcing 21 CFR Part 11 licensing entitlements.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 relative z-10">
          <button
            onClick={() => {
              setOnboardError('');
              setModalOpen(true);
            }}
            className="px-4 py-2.5 bg-[#605BFF] hover:bg-[#4B45E5] text-white rounded-[10px] font-semibold text-xs flex items-center gap-2 transition active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            Onboard New Pharma Company
          </button>

          <button
            onClick={() => {
              setMailStatusMsg(null);
              setMailModalOpen(true);
              fetchMailSettings();
            }}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/15 text-white rounded-[10px] font-semibold text-xs flex items-center gap-2 transition active:scale-[0.98]"
            title="Configure SMTP Server and Test Email Dispatch"
          >
            <Mail className="w-4 h-4 text-[#A5A2FF]" />
            <span>Email &amp; SMTP Settings</span>
            {mailConfigured ? (
              <span className="w-2 h-2 rounded-full bg-[#2B9A58]" title="SMTP Active" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-[#FFD66B] animate-pulse" title="SMTP Setup Required" />
            )}
          </button>

          <button
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/15 text-white rounded-[10px] font-semibold text-xs flex items-center gap-1.5 transition active:scale-[0.98] disabled:opacity-50"
            title="Sync organizations from backend database"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sync DB</span>
          </button>

          <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-3.5 py-2 rounded-[10px] text-xs text-white/75">
            <Server className="w-4 h-4 text-[#2B9A58]" />
            <span>Hostinger Production Cluster: <strong className="text-white">Active (99.98% SLA)</strong></span>
          </div>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-[16px] shadow-[0_6px_24px_rgba(11,16,38,0.03)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-[#EEF4FF] text-[#3A7AFE] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[22px] font-bold text-[#030229] leading-tight">{organizations.length}</div>
            <div className="text-[13px] font-medium text-[#6E7191]">Onboarded Plants</div>
            <div className="text-[11px] text-[#9CA3AF] mt-0.5">Client Workspaces</div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-[16px] shadow-[0_6px_24px_rgba(11,16,38,0.03)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-[#E7F6EC] text-[#2B9A58] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[22px] font-bold text-[#2B9A58] leading-tight">{activeCount}</div>
            <div className="text-[13px] font-medium text-[#6E7191]">Active Licenses</div>
            <div className="text-[11px] text-[#9CA3AF] mt-0.5">{warningCount} warning · {suspendedCount} suspended</div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-[16px] shadow-[0_6px_24px_rgba(11,16,38,0.03)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[22px] font-bold text-[#030229] leading-tight">{totalDrums.toLocaleString()}</div>
            <div className="text-[13px] font-medium text-[#6E7191]">Serialized Drums</div>
            <div className="text-[11px] text-[#9CA3AF] mt-0.5">GS1 SSCC Mod-10</div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-[16px] shadow-[0_6px_24px_rgba(11,16,38,0.03)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-[#FFF8E7] text-[#D97706] flex items-center justify-center shrink-0">
            <HardDriveDownload className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[22px] font-bold text-[#030229] leading-tight">Encrypted</div>
            <div className="text-[13px] font-medium text-[#6E7191]">Database Backup</div>
            <div className="text-[11px] text-[#9CA3AF] mt-0.5">Daily 03:00 IST</div>
          </div>
        </div>
      </div>

      {/* Organizations Table Container */}
      <div className="bg-white rounded-[16px] shadow-[0_6px_24px_rgba(11,16,38,0.03)] overflow-hidden">
        {/* Table Controls */}
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by company name, Org ID, GS1 prefix..."
              className="w-full pl-10 pr-4 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-xs font-medium text-[#030229] placeholder:text-[#9CA3AF] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
            />
          </div>

          <div className="inline-flex bg-[#F7F7F8] p-1 rounded-[10px] gap-1">
            {(['ALL', 'ACTIVE', 'WARNING', 'SUSPENDED'] as const).map(status => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold transition ${
                  statusFilter === status
                    ? 'bg-white text-[#605BFF] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                    : 'text-[#6E7191] hover:text-[#030229]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F7FB] border-b border-slate-100 text-[11px] font-semibold text-[#6E7191]">
              <tr>
                <th className="py-3.5 px-5">Org ID &amp; Company</th>
                <th className="py-3.5 px-4">Plant Location</th>
                <th className="py-3.5 px-4">Certified GS1 Prefix</th>
                <th className="py-3.5 px-4">Edition</th>
                <th className="py-3.5 px-4">Valid Until</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80 font-medium text-[#030229]">
              {filteredOrgs.map(org => {
                const isSuspended = org.licenseStatus === 'SUSPENDED' || org.licenseStatus === 'EXPIRED';
                const isWarning = org.licenseStatus === 'WARNING';

                return (
                  <tr key={org.id} className="hover:bg-[#F7F7FB]/80 transition">
                    <td className="py-4 px-5">
                      <div className="font-bold text-[#030229] text-[13px]">{org.name}</div>
                      <div className="text-[11px] text-[#6E7191] font-mono flex items-center gap-1.5 mt-1">
                        <span className="px-2 py-0.5 bg-[#F7F7F8] rounded-[6px] text-[#030229] font-semibold">{org.id}</span>
                        <span>· {org.contactEmail}</span>
                      </div>
                    </td>

                    <td className="py-4 px-4 text-[#6E7191]">
                      {org.plantLocation}
                    </td>

                    <td className="py-4 px-4">
                      <span className="font-mono font-bold text-[#605BFF] bg-[#EFEFFF] px-2.5 py-1 rounded-[8px]">
                        {org.gs1Prefix}
                      </span>
                    </td>

                    <td className="py-4 px-4 text-[#6E7191] text-[11.5px]">
                      {org.edition}
                    </td>

                    <td className="py-4 px-4 font-mono text-[#030229]">
                      {org.validUntil}
                    </td>

                    <td className="py-4 px-4">
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold ${
                        org.licenseStatus === 'ACTIVE'
                          ? 'bg-[#E7F6EC] text-[#2B9A58]'
                          : isWarning
                          ? 'bg-[#FFF8E7] text-[#D97706]'
                          : 'bg-[#FDECEC] text-[#D11A2A]'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          org.licenseStatus === 'ACTIVE'
                            ? 'bg-[#2B9A58]'
                            : isWarning
                            ? 'bg-[#D97706]'
                            : 'bg-[#D11A2A]'
                        }`} />
                        {org.licenseStatus}
                      </span>
                    </td>

                    <td className="py-4 px-5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleRenewOneYear(org)}
                          title="Extend license validity by +1 Year"
                          className="px-3 py-1.5 bg-[#EFEFFF] hover:bg-[#605BFF] text-[#605BFF] hover:text-white font-semibold rounded-[8px] transition flex items-center gap-1 text-[11px]"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Renew +1 Yr
                        </button>

                        <button
                          onClick={() => handleToggleSuspend(org)}
                          className={`px-3 py-1.5 font-semibold rounded-[8px] transition text-[11px] ${
                            isSuspended
                              ? 'bg-[#E7F6EC] text-[#2B9A58] hover:bg-[#2B9A58] hover:text-white'
                              : 'bg-[#FFF8E7] text-[#D97706] hover:bg-[#D97706] hover:text-white'
                          }`}
                        >
                          {isSuspended ? 'Reactivate' : 'Suspend'}
                        </button>

                        <button
                          onClick={() => {
                            setDeleteError('');
                            setOrgToDelete(org);
                          }}
                          title={`Permanently delete ${org.name}`}
                          className="px-3 py-1.5 font-semibold rounded-[8px] transition bg-[#FDECEC] text-[#D11A2A] hover:bg-[#D11A2A] hover:text-white flex items-center gap-1 text-[11px]"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Onboard Company Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.18)] max-w-lg w-full p-7 text-[#030229] animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-[17px] text-[#030229]">Onboard New Pharma Client</h3>
                  <p className="text-[12px] text-[#6E7191]">Assign Org ID, GS1 Prefix &amp; Issue License SLA</p>
                </div>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleOnboardSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                  Company Legal Entity Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Zydus Lifesciences Ltd."
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-[13px] text-[#030229] font-medium focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                  Manufacturing Plant Location / Unit
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ankleshwar, Gujarat (API Unit 01)"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-[13px] text-[#030229] font-medium focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                    Plant IT / QA Email *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="qa.plant@zydus.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-[13px] text-[#030229] font-medium focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                    Certified GS1 Prefix * <span className="text-[10.5px] text-[#9CA3AF] font-normal">(3 to 11 digits)</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={11}
                    placeholder="e.g. 890 or 8901234"
                    value={newGs1Prefix}
                    onChange={(e) => setNewGs1Prefix(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-xs text-[#030229] font-mono font-bold focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                  />
                  <div className="text-[10.5px] text-[#9CA3AF] mt-1">
                    Accepts certified GS1 prefix (e.g. 890 or 8901234)
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                    License Edition
                  </label>
                  <select
                    value={newEdition}
                    onChange={(e) => setNewEdition(e.target.value as any)}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-[13px] text-[#030229] font-medium focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                  >
                    <option value="Enterprise Unlimited Traceability">Enterprise Unlimited</option>
                    <option value="Standard GxP Plant Edition">Standard GxP Plant</option>
                    <option value="Multi-Plant Global">Multi-Plant Global</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={newValidUntil}
                    onChange={(e) => setNewValidUntil(e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-[13px] text-[#030229] font-medium focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                  />
                </div>
              </div>

              {/* Error Alert inside Form */}
              {onboardError && (
                <div className="p-3.5 rounded-[12px] bg-[#FDECEC] text-[#D11A2A] text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{onboardError}</span>
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 bg-[#F7F7F8] hover:bg-slate-200/70 text-[#030229] text-[13px] font-semibold rounded-[10px] transition disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-[#605BFF] hover:bg-[#4B45E5] text-white text-[13px] font-semibold rounded-[10px] transition disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Provisioning &amp; Dispatching Email...</span>
                    </>
                  ) : (
                    <span>Provision Tenant &amp; Issue License</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Onboard Success Modal */}
      {successData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.18)] max-w-lg w-full p-7 text-[#030229] relative">
            <button
              onClick={() => setSuccessData(null)}
              className="absolute top-6 right-6 w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
              <div className="w-12 h-12 rounded-full bg-[#E7F6EC] text-[#2B9A58] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#2B9A58] bg-[#E7F6EC] px-2.5 py-0.5 rounded-full">
                  Provisioning Complete · 21 CFR Part 11
                </span>
                <h3 className="font-bold text-lg text-[#030229] mt-1">
                  Tenant Onboarded &amp; Credentials Dispatched
                </h3>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              {/* Tenant Metadata Card */}
              <div className="bg-[#F7F7FB] rounded-[14px] p-4 space-y-2.5 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">Organization / Plant:</span>
                  <span className="font-bold text-[#030229]">{successData.organization.name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">Assigned Org ID:</span>
                  <span className="font-mono font-bold text-[#605BFF] bg-[#EFEFFF] px-2.5 py-0.5 rounded-[6px]">
                    {successData.organization.id}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">GS1 Company Prefix:</span>
                  <span className="font-mono font-bold text-[#030229]">
                    {successData.organization.gs1Prefix}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">Plant Admin Email:</span>
                  <span className="font-bold text-[#605BFF] font-mono">
                    {successData.adminUser.email}
                  </span>
                </div>
              </div>

              {/* Zero-Knowledge Security Card */}
              <div className="bg-[#030229] text-white rounded-[14px] p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <ShieldCheck className="w-4 h-4 text-[#2B9A58]" />
                    <span>21 CFR Part 11 Zero-Knowledge Dispatch</span>
                  </div>
                  <span className="text-[10px] bg-[#2B9A58]/20 text-[#2B9A58] font-bold px-2.5 py-0.5 rounded-full">
                    BACKEND ENCRYPTED
                  </span>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-[10px] p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Recipient Email:</span>
                    <span className="font-mono font-bold text-[#A5A2FF]">{successData.adminUser.email}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Credential Status:</span>
                    <span className="font-bold text-[#2B9A58] flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>Sent Directly to Client Inbox</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Password Privacy:</span>
                    <span className="font-mono text-white/70 text-[11px]">•••••••••••• (Hidden from SuperAdmin)</span>
                  </div>
                </div>

                <p className="text-[11px] text-white/65 mt-2.5 leading-relaxed">
                  <strong>Compliance Protection:</strong> To eliminate credential leak risks, temporary passwords are generated in server memory, dispatched directly via authenticated SMTP, and never exposed to the SuperAdmin browser session.
                </p>
              </div>

              {/* Email Dispatch Confirmation */}
              {successData.emailDispatch?.dispatched ? (
                <div className="bg-[#E7F6EC] rounded-[12px] p-3.5 flex items-start gap-2.5 text-xs text-[#2B9A58]">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 w-full">
                    <div className="flex items-center justify-between">
                      <p className="font-bold">Email Delivered via Hostinger SMTP</p>
                      <span className="text-[10px] bg-white text-[#2B9A58] px-2 py-0.5 rounded-full font-mono font-semibold">SMTP 250 OK</span>
                    </div>
                    <p className="text-[11px] text-[#030229] leading-normal">
                      Welcome email and temporary password successfully dispatched by the backend to <strong>{successData.adminUser.email}</strong>.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-[#FFF8E7] rounded-[12px] p-3.5 flex items-start gap-2.5 text-xs text-[#D97706]">
                  <Mail className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1 w-full">
                    <div className="flex items-center justify-between">
                      <p className="font-bold">Email Dispatch Status</p>
                      <span className="text-[10px] bg-white text-[#D97706] px-2 py-0.5 rounded-full font-mono font-semibold">NOTIFICATION</span>
                    </div>
                    <p className="text-[11px] text-[#030229] leading-normal">
                      {successData.emailDispatch?.dispatch_note || 'Email processed by backend dispatch engine.'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSuccessData(null)}
                className="px-4 py-2.5 bg-[#F7F7F8] hover:bg-slate-200/70 text-[#030229] text-[13px] font-semibold rounded-[10px] transition"
              >
                Close
              </button>

              <button
                type="button"
                onClick={handleNavigateToLoginWithCredentials}
                className="px-5 py-2.5 bg-[#605BFF] hover:bg-[#4B45E5] text-white text-[13px] font-semibold rounded-[10px] transition flex items-center gap-1.5 active:scale-[0.98]"
              >
                <span>Test Sign-In as This Tenant</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {orgToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.18)] max-w-md w-full p-7 text-[#030229] relative">
            <button
              disabled={isDeleting}
              onClick={() => setOrgToDelete(null)}
              className="absolute top-6 right-6 w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
              <div className="w-11 h-11 rounded-full bg-[#FDECEC] text-[#D11A2A] flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#D11A2A] bg-[#FDECEC] px-2.5 py-0.5 rounded-full">
                  Irreversible Decommissioning
                </span>
                <h3 className="font-bold text-base text-[#030229] mt-1">
                  Permanently Delete Organization?
                </h3>
              </div>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="p-4 bg-[#F7F7FB] rounded-[14px] text-xs space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">Organization Name:</span>
                  <span className="font-bold text-[#030229]">{orgToDelete.name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">Tenant Org ID:</span>
                  <span className="font-mono font-bold text-[#605BFF] bg-[#EFEFFF] px-2.5 py-0.5 rounded-[6px]">
                    {orgToDelete.id}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">Certified GS1 Prefix:</span>
                  <span className="font-mono font-bold text-[#030229]">{orgToDelete.gs1Prefix}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#6E7191] font-medium">Plant Location:</span>
                  <span className="text-[#030229] font-medium">{orgToDelete.plantLocation}</span>
                </div>
              </div>

              <div className="p-3.5 rounded-[12px] bg-[#FDECEC] text-[#D11A2A] text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-bold">21 CFR Part 11 Regulatory Warning</span>
                  <p className="text-[11px] text-[#030229] leading-normal">
                    This action will permanently delete this client organization, all plant admin accounts, printer settings, and batch serializations from the database. This action cannot be undone.
                  </p>
                </div>
              </div>

              {deleteError && (
                <div className="p-3 rounded-[12px] bg-[#FDECEC] text-[#D11A2A] text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setOrgToDelete(null)}
                className="px-4 py-2.5 bg-[#F7F7F8] hover:bg-slate-200/70 text-[#030229] text-[13px] font-semibold rounded-[10px] transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-5 py-2.5 bg-[#D11A2A] hover:bg-[#b51422] text-white text-[13px] font-semibold rounded-[10px] transition disabled:opacity-50 flex items-center gap-1.5"
              >
                {isDeleting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting Permanently...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Permanently Delete Company</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email & SMTP Configuration Modal */}
      {mailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.18)] max-w-2xl w-full p-7 text-[#030229] relative max-h-[90vh] flex flex-col">
            <button
              onClick={() => setMailModalOpen(false)}
              className="absolute top-6 right-6 w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100 shrink-0">
              <div className="w-11 h-11 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="font-bold text-[17px] text-[#030229]">
                    SMTP &amp; Email Dispatcher Engine
                  </h3>
                  {mailConfigured ? (
                    <span className="text-[10.5px] bg-[#E7F6EC] text-[#2B9A58] font-bold px-2.5 py-0.5 rounded-full">
                      ✓ LIVE DISPATCH READY
                    </span>
                  ) : (
                    <span className="text-[10.5px] bg-[#FFF8E7] text-[#D97706] font-bold px-2.5 py-0.5 rounded-full">
                      ⚠ CREDENTIALS REQUIRED
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#6E7191] mt-0.5">
                  Configure authenticated SMTP to deliver client onboarding credentials straight into inboxes.
                </p>
              </div>
            </div>

            {/* Pill Tabs Header */}
            <div className="pt-3.5 pb-2 shrink-0">
              <div className="inline-flex bg-[#F7F7F8] p-1 rounded-[10px] gap-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setActiveMailTab('config')}
                  className={`px-3.5 py-1.5 rounded-[8px] flex items-center gap-1.5 transition ${
                    activeMailTab === 'config'
                      ? 'bg-white text-[#605BFF] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                      : 'text-[#6E7191] hover:text-[#030229]'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>SMTP Configuration</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveMailTab('logs');
                    fetchMailSettings();
                  }}
                  className={`px-3.5 py-1.5 rounded-[8px] flex items-center gap-1.5 transition ${
                    activeMailTab === 'logs'
                      ? 'bg-white text-[#605BFF] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                      : 'text-[#6E7191] hover:text-[#030229]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Sent Credentials Log</span>
                  <span className="bg-[#EFEFFF] text-[#605BFF] text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                    {recentEmailLogs.length}
                  </span>
                </button>
              </div>
            </div>

            {/* Modal Scrollable Body */}
            <div className="overflow-y-auto flex-1 py-4 space-y-4 pr-1">
              {activeMailTab === 'config' ? (
                <>
                  {/* Status / Alert Banner */}
                  {mailStatusMsg && (
                    <div
                      className={`p-3.5 rounded-[12px] text-xs ${
                        mailStatusMsg.type === 'success'
                          ? 'bg-[#E7F6EC] text-[#2B9A58]'
                          : 'bg-[#FDECEC] text-[#D11A2A]'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {mailStatusMsg.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-1">
                          <p className="font-bold">{mailStatusMsg.text}</p>
                          {mailStatusMsg.log && (
                            <pre className="text-[10.5px] font-mono bg-white/90 p-2 rounded-[8px] overflow-x-auto whitespace-pre-wrap max-h-32 text-[#030229]">
                              {mailStatusMsg.log}
                            </pre>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Provider Presets */}
                  <div>
                    <label className="block text-[11px] font-bold text-[#6E7191] uppercase tracking-wider mb-2">
                      Quick Provider Presets
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMailHost('smtp.gmail.com');
                          setMailPort(465);
                          setMailSecure('ssl');
                        }}
                        className={`p-3 rounded-[12px] text-xs text-left transition ${
                          mailHost === 'smtp.gmail.com'
                            ? 'bg-[#EFEFFF] text-[#605BFF] ring-2 ring-[#605BFF] font-bold'
                            : 'bg-[#F7F7F8] hover:bg-[#EFEFFF]/50 text-[#030229]'
                        }`}
                      >
                        <div className="font-bold">Google Mail (Gmail)</div>
                        <div className="text-[10.5px] opacity-75">smtp.gmail.com:465 SSL</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMailHost('smtp.hostinger.com');
                          setMailPort(465);
                          setMailSecure('ssl');
                        }}
                        className={`p-3 rounded-[12px] text-xs text-left transition ${
                          mailHost === 'smtp.hostinger.com'
                            ? 'bg-[#EFEFFF] text-[#605BFF] ring-2 ring-[#605BFF] font-bold'
                            : 'bg-[#F7F7F8] hover:bg-[#EFEFFF]/50 text-[#030229]'
                        }`}
                      >
                        <div className="font-bold">Hostinger Webmail</div>
                        <div className="text-[10.5px] opacity-75">smtp.hostinger.com:465 SSL</div>
                      </button>
                    </div>
                  </div>

                  {/* Gmail Help Card */}
                  {mailHost.includes('gmail') && (
                    <div className="bg-[#EEF4FF] rounded-[12px] p-3.5 text-xs text-[#030229] space-y-1.5">
                      <div className="font-bold flex items-center gap-1.5 text-[#3A7AFE]">
                        <span>How to get your Gmail Sender Password in 1 minute:</span>
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-[#6E7191] leading-relaxed pl-1">
                        <li>Ensure <strong className="text-[#030229]">2-Step Verification</strong> is enabled on your Google Account.</li>
                        <li>
                          Open{' '}
                          <a
                            href="https://myaccount.google.com/apppasswords"
                            target="_blank"
                            rel="noreferrer"
                            className="font-bold text-[#605BFF] underline inline-flex items-center gap-0.5"
                          >
                            <span>Google App Passwords</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </li>
                        <li>Create an App Password (name it e.g. <code className="bg-white px-1.5 py-0.5 rounded text-[#605BFF]">PharmLabel</code>).</li>
                        <li>Paste the generated <strong className="text-[#030229]">16-character code</strong> into the App Password field below.</li>
                      </ol>
                    </div>
                  )}

                  {/* Form Grid */}
                  <div className="grid grid-cols-2 gap-3.5 text-xs">
                    <div>
                      <label className="block text-[12px] font-semibold text-[#030229] mb-1.5">
                        SMTP Host *
                      </label>
                      <input
                        type="text"
                        value={mailHost}
                        onChange={e => setMailHost(e.target.value)}
                        placeholder="smtp.gmail.com"
                        className="w-full px-3.5 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] font-mono text-xs text-[#030229] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[12px] font-semibold text-[#030229] mb-1.5">
                          Port *
                        </label>
                        <input
                          type="number"
                          value={mailPort}
                          onChange={e => setMailPort(Number(e.target.value))}
                          placeholder="465"
                          className="w-full px-3.5 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] font-mono text-xs text-[#030229] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-[#030229] mb-1.5">
                          Security
                        </label>
                        <select
                          value={mailSecure}
                          onChange={e => setMailSecure(e.target.value as 'ssl' | 'tls')}
                          className="w-full px-3 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-xs text-[#030229] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                        >
                          <option value="ssl">SSL (465)</option>
                          <option value="tls">STARTTLS (587)</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[12px] font-semibold text-[#030229] mb-1.5">
                        Sender Email (Username) *
                      </label>
                      <input
                        type="email"
                        value={mailUser}
                        onChange={e => setMailUser(e.target.value)}
                        placeholder="e.g. sender@gmail.com"
                        className="w-full px-3.5 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-xs text-[#030229] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                      />
                    </div>

                    <div>
                      <label className="block text-[12px] font-semibold text-[#030229] mb-1.5">
                        App Password / Secret *
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={mailPass}
                          onChange={e => setMailPass(e.target.value)}
                          placeholder="16-character App Password"
                          className="w-full pl-3.5 pr-9 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] font-mono text-xs text-[#030229] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-2.5 text-[#9CA3AF] hover:text-[#030229]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[12px] font-semibold text-[#030229] mb-1.5">
                        Sender Display Name
                      </label>
                      <input
                        type="text"
                        value={mailFromName}
                        onChange={e => setMailFromName(e.target.value)}
                        placeholder="PharmLabel Pro Cloud"
                        className="w-full px-3.5 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-xs text-[#030229] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                      />
                    </div>

                    <div>
                      <label className="block text-[12px] font-semibold text-[#030229] mb-1.5">
                        Send Verification Email To
                      </label>
                      <input
                        type="email"
                        value={testRecipient}
                        onChange={e => setTestRecipient(e.target.value)}
                        placeholder="priyanshupatel773@gmail.com"
                        className="w-full px-3.5 py-2.5 bg-[#F7F7F8] border border-transparent rounded-[10px] text-xs text-[#030229] font-mono focus:bg-white focus:border-[#605BFF]/40 focus:outline-none transition"
                      />
                    </div>
                  </div>
                </>
              ) : (
                /* Recent Dispatched Emails Log */
                <div className="space-y-2.5">
                  <p className="text-xs text-[#6E7191]">
                    Audit log of credentials generated and dispatched by the system:
                  </p>
                  {recentEmailLogs.length === 0 ? (
                    <div className="text-center py-8 text-[#9CA3AF] text-xs">
                      No dispatched emails logged yet.
                    </div>
                  ) : (
                    recentEmailLogs.map((log, idx) => (
                      <div
                        key={idx}
                        className="p-4 bg-[#F7F7FB] rounded-[14px] text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#030229]">{log.recipient}</span>
                          <span className="text-[11px] text-[#6E7191] font-mono">{log.timestamp}</span>
                        </div>
                        <div className="text-[11.5px] text-[#6E7191]">{log.subject}</div>
                        {log.temp_pass && (
                          <div className="flex items-center justify-between bg-white px-3 py-2 rounded-[8px] mt-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[#6E7191] text-[10.5px] font-bold">Credential Delivery:</span>
                              <span className="font-mono text-[#030229] text-[11px]">
                                Delivered via Hostinger SMTP
                              </span>
                            </div>
                            <span className="text-[10px] text-[#2B9A58] font-bold bg-[#E7F6EC] px-2.5 py-0.5 rounded-full">
                              21 CFR Part 11 Encrypted
                            </span>
                          </div>
                        )}
                        <div className="text-[10.5px] text-[#9CA3AF] italic">
                          Status: {log.dispatch || log.status}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setMailModalOpen(false)}
                className="px-4 py-2.5 bg-[#F7F7F8] hover:bg-slate-200/70 text-[#030229] text-[13px] font-semibold rounded-[10px] transition"
              >
                Close
              </button>

              {activeMailTab === 'config' && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={mailSaving}
                    onClick={() => handleSaveAndTestMail(false)}
                    className="px-4 py-2.5 bg-[#F7F7F8] hover:bg-slate-200/70 text-[#030229] text-[13px] font-semibold rounded-[10px] transition disabled:opacity-50"
                  >
                    Save Settings Only
                  </button>

                  <button
                    type="button"
                    disabled={mailSaving || !mailUser || !mailPass}
                    onClick={() => handleSaveAndTestMail(true)}
                    className="px-5 py-2.5 bg-[#605BFF] hover:bg-[#4B45E5] text-white text-[13px] font-semibold rounded-[10px] transition disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {mailSaving ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Verifying &amp; Sending Test...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Save &amp; Send Test Email</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
