import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Users, Shield, KeyRound, Mail, Plus, Edit3, RotateCcw, Save,
  Check, X, AlertTriangle, Send, RefreshCw, Lock, Sparkles,
  Download, FileSpreadsheet, Building, Layers, Tags, Eye, EyeOff,
  Trash2
} from 'lucide-react';
import { PageHeader, Card, PrimaryBtn, SecondaryBtn } from '../components/ui';

type HubTab = 'users' | 'roles' | 'security' | 'smtp';

interface PlantUserItem {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  department: string;
  status: 'ACTIVE' | 'INACTIVE' | 'LOCKED';
  password_status?: string;
  failed_attempts?: number;
  is_locked?: boolean;
  created_at?: string;
}

interface AdvancePermissionsMap {
  [role: string]: {
    can_download_label_copy: boolean;
    can_export_labels: boolean;
  };
}

export const UserSecurityHubPage: React.FC = () => {
  const { currentUser, currentOrganization, updateRolePermissions, refreshRolePermissions, updateSecurityPolicy } = useApp();

  const [activeTab, setActiveTab] = useState<HubTab>('roles');
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // --------------------------------------------------------------------------
  // TAB 1: ROLE PERMISSIONS STATE
  // --------------------------------------------------------------------------
  const [roles, setRoles] = useState<Array<{ name: string; is_custom: boolean }>>([
    { name: 'Admin', is_custom: false },
    { name: 'Supervisor', is_custom: false },
    { name: 'Operator', is_custom: false },
  ]);

  const [permissionMatrix, setPermissionMatrix] = useState<Record<string, string[]>>({
    Admin: [
      'edit_company_info', 'change_company_logo', 'printer_settings', 'backup_archive', 'license_management',
      'create_batch', 'edit_batch', 'edit_drum_weight',
      'print_labels', 'reprint_labels',
      'edit_templates', 'edit_products',
      'manage_users', 'view_audit'
    ],
    Supervisor: [
      'create_batch', 'edit_batch', 'edit_drum_weight',
      'print_labels', 'reprint_labels',
      'view_audit'
    ],
    Operator: [
      'print_labels'
    ]
  });

  const [advancePermissions, setAdvancePermissions] = useState<AdvancePermissionsMap>({
    Admin: { can_download_label_copy: true, can_export_labels: true },
    Supervisor: { can_download_label_copy: true, can_export_labels: false },
    Operator: { can_download_label_copy: false, can_export_labels: false }
  });

  const [showAddRoleModal, setShowAddRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [showAdvanceModal, setShowAdvanceModal] = useState(false);

  // --------------------------------------------------------------------------
  // TAB 2: USER MANAGEMENT STATE
  // --------------------------------------------------------------------------
  const [usersList, setUsersList] = useState<PlantUserItem[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Modals
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [showDeleteUserModal, setShowDeleteUserModal] = useState(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState<PlantUserItem | null>(null);
  const [deleteReason, setDeleteReason] = useState('Administrative user deprovisioning');

  // Add User Form
  const [newUserForm, setNewUserForm] = useState({
    username: '',
    name: '',
    email: '',
    department: 'Packaging',
    role: 'Operator',
    passwordMode: 'auto' as 'auto' | 'manual',
    manualPassword: ''
  });
  const [createdCredentials, setCreatedCredentials] = useState<{
    username: string;
    tempPass: string;
    role: string;
    email: string;
    emailSent: boolean;
  } | null>(null);

  // Edit User Form
  const [editUserForm, setEditUserForm] = useState({
    id: '',
    name: '',
    department: '',
    role: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE' | 'LOCKED'
  });

  // Reset Password Form
  const [resetPasswordForm, setResetPasswordForm] = useState({
    userId: '',
    userName: '',
    newPassword: '',
    autoGenerate: true
  });
  const [resetResult, setResetResult] = useState<{ tempPass: string; emailSent: boolean } | null>(null);

  // --------------------------------------------------------------------------
  // TAB 3: SECURITY POLICY STATE
  // --------------------------------------------------------------------------
  const [securityPolicy, setSecurityPolicy] = useState({
    max_failed_attempts: 5,
    lockout_duration_min: 15,
    min_password_length: 8,
    require_uppercase: true,
    require_numeric: true,
    require_special: false,
    password_expiry_days: 90,
    password_reuse_blocked: 5,
    session_timeout_min: 60
  });

  // --------------------------------------------------------------------------
  // TAB 4: SMTP & REAL-TIME ALERTS STATE
  // --------------------------------------------------------------------------
  const [smtpSettings, setSmtpSettings] = useState({
    smtp_host: 'smtp.hostinger.com',
    smtp_port: 465,
    smtp_user: 'info@camel-communication.com',
    smtp_pass: '',
    from_address: 'info@camel-communication.com',
    use_tls: true,
    admin_alert_email: '',
    notify_on_operator_print: true,
    notify_on_supervisor_auth: true,
    notify_on_reprint: true,
    notify_all_activities: true,
    eod_report_enabled: true,
    eod_report_time: '18:00'
  });

  const [testEmailAddress, setTestEmailAddress] = useState('');
  const [isSendingEod, setIsSendingEod] = useState(false);
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);

  // Helper to obtain authorization headers with the active bearer token
  const getAuthHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  };

  // --------------------------------------------------------------------------
  // INITIAL DATA FETCHING
  // --------------------------------------------------------------------------
  const orgId = currentOrganization?.id || 'ORG-HARIHAR-265';

  const fetchAllData = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const headers = getAuthHeaders();

      // 1. Fetch Users
      const usersRes = await fetch(`/api/company/users.php?organization_id=${encodeURIComponent(orgId)}`, { headers });
      if (usersRes.ok) {
        const data = await usersRes.json();
        if (data.success && Array.isArray(data.data)) {
          setUsersList(data.data);
          if (data.data.length > 0 && !selectedUserId) {
            setSelectedUserId(data.data[0].id);
          }
        }
      } else {
        const errData = await usersRes.json().catch(() => null);
        if (errData && errData.message) {
          setErrorMessage(errData.message);
        }
      }

      // 2. Fetch Permissions
      const permsRes = await fetch(`/api/company/permissions.php?organization_id=${encodeURIComponent(orgId)}`, { headers });
      if (permsRes.ok) {
        const data = await permsRes.json();
        if (data.success && data.data) {
          if (Array.isArray(data.data.roles)) setRoles(data.data.roles);
          if (data.data.permission_matrix) setPermissionMatrix(data.data.permission_matrix);
          if (data.data.advance_permissions) setAdvancePermissions(data.data.advance_permissions);
        }
      }

      // 3. Fetch Security Policy
      const secRes = await fetch(`/api/company/security_policy.php?organization_id=${encodeURIComponent(orgId)}`, { headers });
      if (secRes.ok) {
        const data = await secRes.json();
        if (data.success && data.data) {
          setSecurityPolicy(data.data);
          updateSecurityPolicy(data.data);
        }
      }

      // 4. Fetch SMTP Settings
      const smtpRes = await fetch(`/api/company/smtp_settings.php?organization_id=${encodeURIComponent(orgId)}`, { headers });
      if (smtpRes.ok) {
        const data = await smtpRes.json();
        if (data.success && data.data) {
          setSmtpSettings(prev => ({
            ...prev,
            ...data.data,
            smtp_pass: ''
          }));
          if (data.data.admin_alert_email) {
            setTestEmailAddress(data.data.admin_alert_email);
          }
        }
      }
    } catch (e) {
      console.error('Error fetching hub data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [orgId]);

  const showToast = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(''), 4500);
  };

  // --------------------------------------------------------------------------
  // ROLE PERMISSION MATRIX HANDLERS
  // --------------------------------------------------------------------------
  const togglePermission = (role: string, permKey: string) => {
    setPermissionMatrix(prev => {
      const currentPerms = prev[role] || [];
      const exists = currentPerms.includes(permKey);
      const nextPerms = exists
        ? currentPerms.filter(k => k !== permKey)
        : [...currentPerms, permKey];

      return {
        ...prev,
        [role]: nextPerms
      };
    });
  };

  const handleSavePermissionMatrix = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/company/permissions.php?organization_id=${encodeURIComponent(orgId)}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          permission_matrix: permissionMatrix,
          advance_permissions: advancePermissions
        })
      });
      const data = await res.json();
      if (data.success) {
        updateRolePermissions(permissionMatrix, advancePermissions);
        showToast('Permission matrix saved and applied across system.');
      } else {
        setErrorMessage(data.message || 'Failed to save matrix.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error saving matrix.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetToDefaults = async () => {
    if (!window.confirm('Reset all roles to 21 CFR Part 11 standard GxP defaults?')) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/company/permissions.php?organization_id=${encodeURIComponent(orgId)}&action=reset`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (data.success) {
        await refreshRolePermissions();
        showToast('Reset to GxP default permissions.');
        fetchAllData();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleAddNewRole = async () => {
    if (!newRoleName.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/company/permissions.php?organization_id=${encodeURIComponent(orgId)}&action=add_role`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          role_name: newRoleName.trim(),
          permissions: ['print_labels'],
          advance_permissions: { can_download_label_copy: false, can_export_labels: false }
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Role "${newRoleName.trim()}" created successfully.`);
        setNewRoleName('');
        setShowAddRoleModal(false);
        fetchAllData();
      } else {
        setErrorMessage(data.message || 'Failed to create role.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error creating role.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAdvancePermissions = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/company/permissions.php?organization_id=${encodeURIComponent(orgId)}&action=save_advance`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ advance_permissions: advancePermissions })
      });
      const data = await res.json();
      if (data.success) {
        updateRolePermissions(permissionMatrix, advancePermissions);
        showToast('Advance permissions updated successfully.');
        setShowAdvanceModal(false);
      } else {
        setErrorMessage(data.message || 'Failed to save advance permissions.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // USER MANAGEMENT HANDLERS
  // --------------------------------------------------------------------------
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/company/users.php?organization_id=${encodeURIComponent(orgId)}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          username: newUserForm.username,
          name: newUserForm.name,
          email: newUserForm.email,
          department: newUserForm.department,
          role: newUserForm.role,
          password: newUserForm.passwordMode === 'manual' ? newUserForm.manualPassword : ''
        })
      });
      const data = await res.json();
      if (data.success) {
        setCreatedCredentials({
          username: data.data.username,
          tempPass: data.data.temporary_password,
          role: data.data.role,
          email: data.data.email,
          emailSent: !!data.data.email_dispatched
        });
        showToast(`User ${data.data.username} created.`);
        fetchAllData();
      } else {
        setErrorMessage(data.message || 'Failed to create user.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error creating user.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEditUser = () => {
    const userToEdit = usersList.find(u => u.id === selectedUserId);
    if (!userToEdit) return;
    setEditUserForm({
      id: userToEdit.id,
      name: userToEdit.name,
      department: userToEdit.department,
      role: userToEdit.role,
      status: userToEdit.status
    });
    setShowEditUserModal(true);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`/api/company/users.php?organization_id=${encodeURIComponent(orgId)}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(editUserForm)
      });
      const data = await res.json();
      if (data.success) {
        showToast('User updated successfully.');
        setShowEditUserModal(false);
        fetchAllData();
      } else {
        setErrorMessage(data.message || 'Failed to update user.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenResetPassword = () => {
    const targetUser = usersList.find(u => u.id === selectedUserId);
    if (!targetUser) return;
    setResetPasswordForm({
      userId: targetUser.id,
      userName: targetUser.name,
      newPassword: '',
      autoGenerate: true
    });
    setResetResult(null);
    setShowResetPasswordModal(true);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`/api/company/users.php?organization_id=${encodeURIComponent(orgId)}&action=reset_password`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          user_id: resetPasswordForm.userId,
          new_password: resetPasswordForm.autoGenerate ? '' : resetPasswordForm.newPassword
        })
      });
      const data = await res.json();
      if (data.success) {
        setResetResult({
          tempPass: data.data.temporary_password,
          emailSent: !!data.data.email_dispatched
        });
        showToast('Password reset successfully.');
        fetchAllData();
      } else {
        setErrorMessage(data.message || 'Failed to reset password.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDeleteUser = (user?: PlantUserItem) => {
    const target = user || usersList.find(u => u.id === selectedUserId);
    if (!target) return;
    setDeleteTargetUser(target);
    setDeleteReason('Administrative user deprovisioning');
    setShowDeleteUserModal(true);
  };

  const handleDeleteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTargetUser) return;
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/company/users.php?organization_id=${encodeURIComponent(orgId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          user_id: deleteTargetUser.id,
          reason: deleteReason
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`User '${deleteTargetUser.name}' (${deleteTargetUser.username}) was permanently deleted.`);
        setShowDeleteUserModal(false);
        setDeleteTargetUser(null);
        if (selectedUserId === deleteTargetUser.id) {
          setSelectedUserId(null);
        }
        fetchAllData();
      } else {
        setErrorMessage(data.message || 'Failed to delete user.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // SECURITY POLICY HANDLER
  // --------------------------------------------------------------------------
  const handleSaveSecurityPolicy = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/company/security_policy.php?organization_id=${encodeURIComponent(orgId)}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(securityPolicy)
      });
      const data = await res.json();
      if (data.success) {
        if (data.data) {
          setSecurityPolicy(data.data);
          updateSecurityPolicy(data.data);
        } else {
          updateSecurityPolicy(securityPolicy);
        }
        showToast('21 CFR Part 11 security policy saved and activated system-wide.');
      } else {
        setErrorMessage(data.message || 'Failed to save security policy.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // SMTP & NOTIFICATION HANDLERS
  // --------------------------------------------------------------------------
  const handleSaveSmtpSettings = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/company/smtp_settings.php?organization_id=${encodeURIComponent(orgId)}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(smtpSettings)
      });
      const data = await res.json();
      if (data.success) {
        showToast('SMTP & notification settings saved.');
      } else {
        setErrorMessage(data.message || 'Failed to save settings.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendTestEmail = async () => {
    setIsTestingSmtp(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/company/smtp_settings.php?organization_id=${encodeURIComponent(orgId)}&action=test`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ test_email: testEmailAddress || smtpSettings.admin_alert_email })
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Test email dispatched successfully.');
      } else {
        setErrorMessage(data.message || 'Failed to deliver test email.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error sending test email.');
    } finally {
      setIsTestingSmtp(false);
    }
  };

  const handleSendEodReportNow = async () => {
    setIsSendingEod(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/audit/eod_report.php?organization_id=${encodeURIComponent(orgId)}`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (data.success) {
        showToast(`EOD Audit summary sent to ${data.data?.recipient || 'Admin inbox'} via Hostinger SMTP.`);
      } else {
        setErrorMessage(data.message || 'Failed to dispatch EOD report.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error dispatching EOD report.');
    } finally {
      setIsSendingEod(false);
    }
  };

  // --------------------------------------------------------------------------
  // PERMISSION SECTIONS SPECIFICATION (Matching Screenshot 1)
  // --------------------------------------------------------------------------
  const permissionCategories = [
    {
      name: 'Company & Setup',
      icon: Building,
      items: [
        { key: 'edit_company_info', label: 'Edit Company Info' },
        { key: 'change_company_logo', label: 'Change Company Logo' },
        { key: 'printer_settings', label: 'Printer Settings' },
        { key: 'backup_archive', label: 'Backup & Archive' },
        { key: 'license_management', label: 'License Management' },
      ]
    },
    {
      name: 'Batch & Production',
      icon: Layers,
      items: [
        { key: 'create_batch', label: 'Create New Batch' },
        { key: 'edit_batch', label: 'Edit Existing Batch' },
        { key: 'edit_drum_weight', label: 'Edit Drum Weights' },
      ]
    },
    {
      name: 'Labels',
      icon: Tags,
      items: [
        { key: 'print_labels', label: 'Print / Export Labels' },
        { key: 'reprint_labels', label: 'Reprint Labels' },
      ]
    },
    {
      name: 'Templates & Products',
      icon: Sparkles,
      items: [
        { key: 'edit_templates', label: 'Edit Label Templates' },
        { key: 'edit_products', label: 'Add / Edit Products' },
      ]
    },
    {
      name: 'Users & Audit',
      icon: Users,
      items: [
        { key: 'manage_users', label: 'Manage Users' },
        { key: 'view_audit', label: 'View Audit Log' },
      ]
    }
  ];

  return (
    <div className="space-y-6">
      {/* Page Title & Breadcrumbs */}
      <PageHeader
        title="Users & Role-Based Access Control (RBAC) Hub"
        subtitle="Compliant with US FDA 21 CFR Part 11 §11.10(d) Authority Checks & §11.200 Electronic Signatures"
        badge={{ label: currentOrganization?.name || 'Plant Site', color: 'purple' }}
      />

      {/* Notifications / Alerts */}
      {successMessage && (
        <div className="p-4 rounded-[14px] bg-[#E7F6EC] text-[#2B9A58] text-xs font-semibold flex items-center gap-2.5 animate-in fade-in">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="p-4 rounded-[14px] bg-[#FDECEC] text-[#D11A2A] text-xs font-semibold flex items-center gap-2.5 animate-in fade-in">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Container with 4 Pill Tab Header */}
      <Card noPad className="overflow-hidden">
        {/* Base SaaS Segmented Tab Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-[#F7F7F8] p-1 rounded-[12px] gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`flex items-center gap-2 px-4 py-2 text-[13px] font-semibold rounded-[10px] transition ${
                activeTab === 'users'
                  ? 'bg-white text-[#030229] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                  : 'text-[#6E7191] hover:text-[#030229]'
              }`}
            >
              <Users className={`w-4 h-4 ${activeTab === 'users' ? 'text-[#605BFF]' : ''}`} />
              User Management
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('roles')}
              className={`flex items-center gap-2 px-4 py-2 text-[13px] font-semibold rounded-[10px] transition ${
                activeTab === 'roles'
                  ? 'bg-white text-[#030229] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                  : 'text-[#6E7191] hover:text-[#030229]'
              }`}
            >
              <Shield className={`w-4 h-4 ${activeTab === 'roles' ? 'text-[#605BFF]' : ''}`} />
              Role Permissions
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('security')}
              className={`flex items-center gap-2 px-4 py-2 text-[13px] font-semibold rounded-[10px] transition ${
                activeTab === 'security'
                  ? 'bg-white text-[#030229] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                  : 'text-[#6E7191] hover:text-[#030229]'
              }`}
            >
              <KeyRound className={`w-4 h-4 ${activeTab === 'security' ? 'text-[#605BFF]' : ''}`} />
              Security Policy
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('smtp')}
              className={`flex items-center gap-2 px-4 py-2 text-[13px] font-semibold rounded-[10px] transition ${
                activeTab === 'smtp'
                  ? 'bg-white text-[#030229] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                  : 'text-[#6E7191] hover:text-[#030229]'
              }`}
            >
              <Mail className={`w-4 h-4 ${activeTab === 'smtp' ? 'text-[#605BFF]' : ''}`} />
              E-Mail / SMTP
            </button>
          </div>
        </div>

        {/* ================================================================== */}
        {/* TAB 1: ROLE PERMISSIONS                                            */}
        {/* ================================================================== */}
        {activeTab === 'roles' && (
          <div className="p-6 space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <p className="text-[13px] text-[#6E7191] font-medium">
                Define which actions each role is allowed to perform.
              </p>
              <div className="flex items-center gap-2.5">
                <SecondaryBtn
                  type="button"
                  onClick={() => setShowAdvanceModal(true)}
                  className="!bg-[#EFEFFF] !text-[#605BFF] hover:!bg-[#605BFF]/15"
                  icon={<Shield className="w-3.5 h-3.5 text-[#605BFF]" />}
                >
                  Advance Permissions
                </SecondaryBtn>
                <SecondaryBtn
                  type="button"
                  onClick={() => setShowAddRoleModal(true)}
                  icon={<Plus className="w-3.5 h-3.5 text-[#605BFF]" />}
                >
                  Add New Role
                </SecondaryBtn>
              </div>
            </div>

            {/* Matrix Table */}
            <div className="border border-slate-100 rounded-[14px] overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F7FB] text-[#6E7191] border-b border-slate-100">
                    <th className="py-3.5 px-5 font-semibold w-1/3">
                      Permission
                    </th>
                    {roles.map(r => (
                      <th
                        key={r.name}
                        className="py-3.5 px-4 text-center font-bold text-[#030229]"
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <span>{r.name}</span>
                          {r.is_custom && (
                            <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-[#FFF8E7] text-[#D97706] font-bold">
                              Custom
                            </span>
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {permissionCategories.map(cat => (
                    <React.Fragment key={cat.name}>
                      {/* Category Header Row */}
                      <tr className="bg-[#F4F3FF] text-[#605BFF] font-bold">
                        <td colSpan={roles.length + 1} className="py-2.5 px-5 flex items-center gap-2">
                          <cat.icon className="w-3.5 h-3.5 text-[#605BFF]" />
                          <span>{cat.name}</span>
                        </td>
                      </tr>

                      {/* Items */}
                      {cat.items.map(item => (
                        <tr
                          key={item.key}
                          className="border-b border-slate-100/80 hover:bg-[#F7F7FB]/80 transition"
                        >
                          <td className="py-3 px-6 font-medium text-[#030229]">
                            {item.label}
                          </td>
                          {roles.map(r => {
                            const isChecked = (permissionMatrix[r.name] || []).includes(item.key);
                            return (
                              <td
                                key={`${r.name}-${item.key}`}
                                className="py-3 px-4 text-center border-l border-slate-100/60"
                              >
                                <button
                                  type="button"
                                  onClick={() => togglePermission(r.name, item.key)}
                                  className={`w-5 h-5 rounded-[6px] border flex items-center justify-center mx-auto transition ${isChecked
                                      ? 'bg-[#605BFF] border-[#605BFF] text-white'
                                      : 'border-slate-300 hover:border-[#605BFF] bg-white'
                                    }`}
                                >
                                  {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleSavePermissionMatrix}
                disabled={loading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#2B9A58] hover:bg-[#238249] text-white text-[13px] font-semibold transition active:scale-[0.98]"
              >
                <Save className="w-4 h-4" />
                Save Permission Matrix
              </button>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 2: USER MANAGEMENT                                             */}
        {/* ================================================================== */}
        {activeTab === 'users' && (
          <div className="p-6 space-y-5">
            {/* Action Bar */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <PrimaryBtn
                type="button"
                onClick={() => {
                  setNewUserForm({
                    username: '',
                    name: '',
                    email: '',
                    department: 'Packaging',
                    role: 'Operator',
                    passwordMode: 'auto',
                    manualPassword: ''
                  });
                  setCreatedCredentials(null);
                  setShowAddUserModal(true);
                }}
                icon={<Plus className="w-4 h-4" />}
              >
                Add User
              </PrimaryBtn>

              <SecondaryBtn
                type="button"
                onClick={handleOpenEditUser}
                disabled={!selectedUserId}
                className="disabled:opacity-40"
                icon={<Edit3 className="w-3.5 h-3.5 text-[#6E7191]" />}
              >
                Edit
              </SecondaryBtn>

              <button
                type="button"
                onClick={handleOpenResetPassword}
                disabled={!selectedUserId}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-[10px] bg-[#FFF8E7] hover:bg-[#D97706] text-[#D97706] hover:text-white text-[13px] font-semibold transition disabled:opacity-40"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Reset Password
              </button>

              <button
                type="button"
                onClick={() => handleOpenDeleteUser()}
                disabled={!selectedUserId}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-[10px] bg-[#FDECEC] hover:bg-[#D11A2A] text-[#D11A2A] hover:text-white text-[13px] font-semibold transition disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete User
              </button>

              <SecondaryBtn
                type="button"
                onClick={fetchAllData}
                icon={<RefreshCw className="w-3.5 h-3.5 text-[#6E7191]" />}
              >
                Refresh
              </SecondaryBtn>
            </div>

            {/* Table */}
            <div className="border border-slate-100 rounded-[14px] overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-[#F7F7FB] text-[#6E7191] text-[11.5px] font-semibold border-b border-slate-100">
                    <th className="py-3.5 px-3.5 text-center w-12">ID</th>
                    <th className="py-3.5 px-3.5">Username</th>
                    <th className="py-3.5 px-3.5">Full Name</th>
                    <th className="py-3.5 px-3.5">Department</th>
                    <th className="py-3.5 px-3.5">Role</th>
                    <th className="py-3.5 px-3.5">E-Mail</th>
                    <th className="py-3.5 px-3.5 text-center">Password</th>
                    <th className="py-3.5 px-3.5 text-center">Status</th>
                    <th className="py-3.5 px-3.5 text-center">Created</th>
                    <th className="py-3.5 px-3.5 text-center w-16">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {usersList.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-[#9CA3AF] font-medium">
                        No users configured for this facility. Click <strong className="text-[#030229]">Add User</strong> to provision credentials.
                      </td>
                    </tr>
                  ) : (
                    usersList.map((u, idx) => {
                      const isSelected = selectedUserId === u.id;
                      return (
                        <tr
                          key={u.id}
                          onClick={() => setSelectedUserId(u.id)}
                          className={`border-b border-slate-100/80 cursor-pointer transition select-none ${
                            isSelected ? 'bg-[#F4F3FF]' : 'hover:bg-[#F7F7FB]/80'
                          }`}
                        >
                          <td className="py-3 px-3.5 text-center text-[#6E7191] font-mono">
                            {idx + 1}
                          </td>
                          <td className={`py-3 px-3.5 font-mono font-bold ${isSelected ? 'text-[#605BFF]' : 'text-[#030229]'}`}>
                            {u.username}
                          </td>
                          <td className="py-3 px-3.5 font-medium text-[#030229]">
                            {u.name}
                          </td>
                          <td className="py-3 px-3.5 text-[#6E7191]">
                            {u.department || 'None'}
                          </td>
                          <td className="py-3 px-3.5">
                            <span className="font-semibold px-2.5 py-0.5 rounded-full bg-[#EFEFFF] text-[#605BFF] text-[11px]">
                              {u.role}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-[#6E7191] font-mono text-[11.5px]">
                            {u.email}
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#030229] text-white">
                              <Check className="w-2.5 h-2.5 stroke-[3]" /> OK
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${u.status === 'ACTIVE'
                                ? 'bg-[#E7F6EC] text-[#2B9A58]'
                                : 'bg-[#FDECEC] text-[#D11A2A]'
                              }`}>
                              {u.status === 'ACTIVE' ? 'Active' : u.status}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-center font-mono text-[11px] text-[#6E7191]">
                            {u.created_at ? u.created_at.replace('T', ' ').substring(0, 19) : '—'}
                          </td>
                          <td className="py-3 px-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleOpenDeleteUser(u)}
                              title={`Delete ${u.username}`}
                              className="p-2 rounded-[8px] text-[#9CA3AF] hover:text-[#D11A2A] hover:bg-[#FDECEC] transition inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 3: SECURITY POLICY                                             */}
        {/* ================================================================== */}
        {activeTab === 'security' && (
          <div className="p-6 space-y-6">
            <div>
              <h2 className="text-[16px] font-bold text-[#030229]">
                Password Policy &amp; Account Lockout
              </h2>
              <p className="text-[12.5px] text-[#6E7191] mt-1">
                Standard US FDA 21 CFR Part 11 §11.200 &amp; §11.300 Electronic Signature Security Controls
              </p>
            </div>

            {/* Policy Parameters Box */}
            <div className="rounded-[16px] p-5 bg-[#F7F7FB] space-y-3.5 max-w-3xl">
              {/* Max Failed Attempts */}
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-semibold text-[#030229]">Max Failed Login Attempts</span>
                <input
                  type="number"
                  min={3}
                  max={10}
                  value={securityPolicy.max_failed_attempts}
                  onChange={(e) => setSecurityPolicy({ ...securityPolicy, max_failed_attempts: parseInt(e.target.value) || 5 })}
                  className="w-24 px-3 py-1.5 bg-white border border-transparent rounded-[10px] text-right font-mono font-bold text-[#605BFF] focus:outline-none focus:border-[#605BFF]/40"
                />
              </div>

              {/* Account Lockout Duration */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Account Lockout Duration (min)</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={securityPolicy.lockout_duration_min}
                  onChange={(e) => setSecurityPolicy({ ...securityPolicy, lockout_duration_min: parseInt(e.target.value) || 15 })}
                  className="w-24 px-3 py-1.5 bg-white border border-transparent rounded-[10px] text-right font-mono font-bold text-[#605BFF] focus:outline-none focus:border-[#605BFF]/40"
                />
              </div>

              {/* Minimum Password Length */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Minimum Password Length</span>
                <input
                  type="number"
                  min={6}
                  max={32}
                  value={securityPolicy.min_password_length}
                  onChange={(e) => setSecurityPolicy({ ...securityPolicy, min_password_length: parseInt(e.target.value) || 8 })}
                  className="w-24 px-3 py-1.5 bg-white border border-transparent rounded-[10px] text-right font-mono font-bold text-[#605BFF] focus:outline-none focus:border-[#605BFF]/40"
                />
              </div>

              {/* Require Uppercase */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Require Uppercase Letter</span>
                <button
                  type="button"
                  onClick={() => setSecurityPolicy({ ...securityPolicy, require_uppercase: !securityPolicy.require_uppercase })}
                  className={`w-5 h-5 rounded-[6px] border flex items-center justify-center transition ${securityPolicy.require_uppercase
                      ? 'bg-[#605BFF] border-[#605BFF] text-white'
                      : 'border-slate-300 bg-white'
                    }`}
                >
                  {securityPolicy.require_uppercase && <Check className="w-3 h-3 stroke-[3]" />}
                </button>
              </div>

              {/* Require Numeric Digit */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Require Numeric Digit</span>
                <button
                  type="button"
                  onClick={() => setSecurityPolicy({ ...securityPolicy, require_numeric: !securityPolicy.require_numeric })}
                  className={`w-5 h-5 rounded-[6px] border flex items-center justify-center transition ${securityPolicy.require_numeric
                      ? 'bg-[#605BFF] border-[#605BFF] text-white'
                      : 'border-slate-300 bg-white'
                    }`}
                >
                  {securityPolicy.require_numeric && <Check className="w-3 h-3 stroke-[3]" />}
                </button>
              </div>

              {/* Require Special Character */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Require Special Character</span>
                <button
                  type="button"
                  onClick={() => setSecurityPolicy({ ...securityPolicy, require_special: !securityPolicy.require_special })}
                  className={`w-5 h-5 rounded-[6px] border flex items-center justify-center transition ${securityPolicy.require_special
                      ? 'bg-[#605BFF] border-[#605BFF] text-white'
                      : 'border-slate-300 bg-white'
                    }`}
                >
                  {securityPolicy.require_special && <Check className="w-3 h-3 stroke-[3]" />}
                </button>
              </div>

              {/* Password Expiry */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Password Expiry (days, 0=never)</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={securityPolicy.password_expiry_days}
                  onChange={(e) => setSecurityPolicy({ ...securityPolicy, password_expiry_days: parseInt(e.target.value) || 90 })}
                  className="w-24 px-3 py-1.5 bg-white border border-transparent rounded-[10px] text-right font-mono font-bold text-[#605BFF] focus:outline-none focus:border-[#605BFF]/40"
                />
              </div>

              {/* Password Reuse Prevention */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Password Reuse Prevention (# previous passwords blocked)</span>
                <input
                  type="number"
                  min={0}
                  max={24}
                  value={securityPolicy.password_reuse_blocked}
                  onChange={(e) => setSecurityPolicy({ ...securityPolicy, password_reuse_blocked: parseInt(e.target.value) || 5 })}
                  className="w-24 px-3 py-1.5 bg-white border border-transparent rounded-[10px] text-right font-mono font-bold text-[#605BFF] focus:outline-none focus:border-[#605BFF]/40"
                />
              </div>

              {/* Session Timeout */}
              <div className="flex items-center justify-between text-[13px] border-t border-slate-200/70 pt-3.5">
                <span className="font-semibold text-[#030229]">Session Timeout (minutes, 0=never)</span>
                <input
                  type="number"
                  min={5}
                  max={480}
                  value={securityPolicy.session_timeout_min}
                  onChange={(e) => setSecurityPolicy({ ...securityPolicy, session_timeout_min: parseInt(e.target.value) || 60 })}
                  className="w-24 px-3 py-1.5 bg-white border border-transparent rounded-[10px] text-right font-mono font-bold text-[#605BFF] focus:outline-none focus:border-[#605BFF]/40"
                />
              </div>
            </div>

            {/* Current Summary Note */}
            <p className="text-xs text-[#6E7191]">
              Current policy: Min {securityPolicy.min_password_length} chars, requires: {securityPolicy.require_uppercase ? 'uppercase, ' : ''}{securityPolicy.require_numeric ? 'number' : ''} | Expires: {securityPolicy.password_expiry_days} days | Lock after {securityPolicy.max_failed_attempts} failed attempts for {securityPolicy.lockout_duration_min} min
            </p>

            {/* Save Button */}
            <button
              type="button"
              onClick={handleSaveSecurityPolicy}
              disabled={loading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#2B9A58] hover:bg-[#238249] text-white text-[13px] font-semibold transition active:scale-[0.98]"
            >
              <Save className="w-4 h-4" />
              Save Security Settings
            </button>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 4: E-MAIL / SMTP + REAL-TIME ALERTS                            */}
        {/* ================================================================== */}
        {activeTab === 'smtp' && (
          <div className="p-6 space-y-6">
            <div>
              <h2 className="text-[16px] font-bold text-[#030229]">
                E-Mail (SMTP) — Outgoing Mail for Password Resets
              </h2>
              <p className="text-[12.5px] text-[#6E7191] mt-1">
                Configure your outgoing mail server so users can receive password-reset tokens by e-mail.
              </p>
            </div>

            <div className="rounded-[16px] p-5 bg-[#F7F7FB] space-y-4 max-w-3xl">
              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  SMTP Host
                </label>
                <input
                  type="text"
                  value={smtpSettings.smtp_host}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, smtp_host: e.target.value })}
                  placeholder="smtp.hostinger.com | smtp.gmail.com"
                  className="w-full px-4 py-2.5 bg-white rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                />
                <span className="text-[11px] text-[#9CA3AF] mt-1 block">e.g. smtp.hostinger.com | smtp.gmail.com | smtp.office365.com</span>
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  SMTP Port
                </label>
                <input
                  type="number"
                  value={smtpSettings.smtp_port}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, smtp_port: parseInt(e.target.value) || 465 })}
                  placeholder="465"
                  className="w-full px-4 py-2.5 bg-white rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                />
                <span className="text-[11px] text-[#9CA3AF] mt-1 block">465 = SSL/TLS | 587 = STARTTLS | 25 = plain</span>
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Login / Username
                </label>
                <input
                  type="text"
                  value={smtpSettings.smtp_user}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, smtp_user: e.target.value })}
                  placeholder="info@camel-communication.com"
                  className="w-full px-4 py-2.5 bg-white rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                />
                <span className="text-[11px] text-[#9CA3AF] mt-1 block">Your e-mail account login</span>
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Password / App Password
                </label>
                <input
                  type="password"
                  value={smtpSettings.smtp_pass}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, smtp_pass: e.target.value })}
                  placeholder="•••••••••••• (Leave blank to keep existing password)"
                  className="w-full px-4 py-2.5 bg-white rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                />
                <span className="text-[11px] text-[#9CA3AF] mt-1 block">Use an App Password for Gmail/Microsoft or Mailbox Password for Hostinger</span>
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  From Address
                </label>
                <input
                  type="text"
                  value={smtpSettings.from_address}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, from_address: e.target.value })}
                  placeholder="info@camel-communication.com"
                  className="w-full px-4 py-2.5 bg-white rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                />
                <span className="text-[11px] text-[#9CA3AF] mt-1 block">e.g. noreply@yourcompany.com (blank = same as Login)</span>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <button
                    type="button"
                    onClick={() => setSmtpSettings({ ...smtpSettings, use_tls: !smtpSettings.use_tls })}
                    className={`w-5 h-5 rounded-[6px] border flex items-center justify-center transition ${smtpSettings.use_tls
                        ? 'bg-[#605BFF] border-[#605BFF] text-white'
                        : 'border-slate-300 bg-white'
                      }`}
                  >
                    {smtpSettings.use_tls && <Check className="w-3 h-3 stroke-[3]" />}
                  </button>
                  <span className="text-[12.5px] font-medium text-[#030229]">
                    Use STARTTLS / SSL (recommended — required for port 465 / 587)
                  </span>
                </label>
              </div>
            </div>

            {/* REAL-TIME ADMIN ACTIVITY ALERTS & EOD AUDIT REPORT */}
            <div className="rounded-[16px] p-5 bg-[#EFEFFF] space-y-4 max-w-3xl">
              <div>
                <span className="text-[10.5px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white text-[#605BFF]">
                  Regulatory Feature
                </span>
                <h3 className="text-[15px] font-bold text-[#030229] mt-2 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#605BFF]" />
                  Real-Time Plant Admin Activity Alerts &amp; Daily EOD Audit Reports
                </h3>
                <p className="text-[12px] text-[#6E7191] mt-0.5">
                  Automatically dispatches email alerts to the Plant Administrator whenever operators or supervisors perform actions.
                </p>
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Plant Admin Alert Recipient Email
                </label>
                <input
                  type="email"
                  value={smtpSettings.admin_alert_email}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, admin_alert_email: e.target.value })}
                  placeholder="admin@pharma.com"
                  className="w-full px-4 py-2.5 rounded-[10px] text-xs font-mono text-[#030229] bg-white border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                />
                <span className="text-[11px] text-[#6E7191] mt-1 block">
                  All live activity alerts and daily EOD summaries will be delivered to this inbox.
                </span>
              </div>

              {/* Toggles */}
              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={smtpSettings.notify_on_operator_print}
                    onChange={(e) => setSmtpSettings({ ...smtpSettings, notify_on_operator_print: e.target.checked })}
                    className="w-4 h-4 rounded text-[#605BFF] accent-[#605BFF]"
                  />
                  <span className="text-[12.5px] font-medium text-[#030229]">
                    Notify Admin when Operator starts printing labels
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={smtpSettings.notify_on_supervisor_auth}
                    onChange={(e) => setSmtpSettings({ ...smtpSettings, notify_on_supervisor_auth: e.target.checked })}
                    className="w-4 h-4 rounded text-[#605BFF] accent-[#605BFF]"
                  />
                  <span className="text-[12.5px] font-medium text-[#030229]">
                    Notify Admin when Supervisor authenticates or approves batch / template / clearance
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={smtpSettings.notify_on_reprint}
                    onChange={(e) => setSmtpSettings({ ...smtpSettings, notify_on_reprint: e.target.checked })}
                    className="w-4 h-4 rounded text-[#605BFF] accent-[#605BFF]"
                  />
                  <span className="text-[12.5px] font-medium text-[#030229]">
                    Notify Admin on label reprint request or drum damage invalidation
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={smtpSettings.eod_report_enabled}
                    onChange={(e) => setSmtpSettings({ ...smtpSettings, eod_report_enabled: e.target.checked })}
                    className="w-4 h-4 rounded text-[#605BFF] accent-[#605BFF]"
                  />
                  <span className="text-[12.5px] font-medium text-[#030229]">
                    Automatically compile and dispatch daily End-of-Day (EOD) GxP Audit Trail Report
                  </span>
                </label>
              </div>

              {/* Instant EOD Trigger Button */}
              <div className="pt-3 border-t border-[#605BFF]/15 flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs text-[#6E7191] font-medium">
                  Test or manually send today&apos;s daily audit report:
                </span>
                <PrimaryBtn
                  type="button"
                  onClick={handleSendEodReportNow}
                  disabled={isSendingEod}
                  icon={<Send className={`w-3.5 h-3.5 ${isSendingEod ? 'animate-spin' : ''}`} />}
                >
                  {isSendingEod ? 'Compiling & Dispatching...' : 'Send EOD Audit Report Now'}
                </PrimaryBtn>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleSaveSmtpSettings}
                disabled={loading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#2B9A58] hover:bg-[#238249] text-white text-[13px] font-semibold transition active:scale-[0.98]"
              >
                <Save className="w-4 h-4" />
                Save SMTP Settings
              </button>

              <button
                type="button"
                onClick={handleSendTestEmail}
                disabled={isTestingSmtp}
                className="flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#030229] hover:bg-[#171645] text-white text-[13px] font-semibold transition disabled:opacity-50"
              >
                <Send className={`w-3.5 h-3.5 text-[#A5A2FF] ${isTestingSmtp ? 'animate-spin' : ''}`} />
                {isTestingSmtp ? 'Sending...' : 'Send Test E-Mail'}
              </button>
            </div>
          </div>
        )}
      </Card>

      {/* ==================================================================== */}
      {/* MODAL 1: ADD USER MODAL                                              */}
      {/* ==================================================================== */}
      {showAddUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-7 pt-6 pb-4 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-[17px] text-[#030229]">Add New Plant Personnel</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdCredentials ? (
              <div className="p-7 space-y-4">
                <div className="p-4 rounded-[12px] bg-[#E7F6EC] text-[#2B9A58]">
                  <div className="font-bold text-sm flex items-center gap-2">
                    <Check className="w-4 h-4" /> User Created Successfully!
                  </div>
                  <p className="text-xs mt-1 text-[#030229]">
                    {createdCredentials.emailSent
                      ? `Credentials and temporary password have been dispatched to ${createdCredentials.email} via Hostinger SMTP.`
                      : 'Please provide the user with their initial sign-in credentials below:'}
                  </p>
                </div>

                <div className="bg-[#F7F7FB] rounded-[12px] p-4 font-mono text-xs space-y-2.5">
                  <div className="flex justify-between">
                    <span className="text-[#6E7191]">Username:</span>
                    <span className="font-bold text-[#030229]">{createdCredentials.username}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6E7191]">Assigned Role:</span>
                    <span className="font-bold text-[#605BFF]">{createdCredentials.role}</span>
                  </div>
                  <div className="flex justify-between items-center pt-2.5 border-t border-slate-200">
                    <span className="text-[#6E7191]">Temporary Password:</span>
                    <span className="font-bold text-[#605BFF] bg-[#EFEFFF] px-2.5 py-1 rounded-[6px]">
                      {createdCredentials.tempPass}
                    </span>
                  </div>
                </div>

                <PrimaryBtn
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  className="w-full"
                >
                  Done
                </PrimaryBtn>
              </div>
            ) : (
              <form onSubmit={handleCreateUser} className="p-7 space-y-4">
                <div>
                  <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                    Username <span className="text-[#D11A2A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. operator_line1"
                    value={newUserForm.username}
                    onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                  />
                  <span className="text-[11px] text-[#9CA3AF] mt-1 block">Used for daily login to shopfloor terminal</span>
                </div>

                <div>
                  <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                    Full Name <span className="text-[#D11A2A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Kumar"
                    value={newUserForm.name}
                    onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                      Department
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Packaging Floor"
                      value={newUserForm.department}
                      onChange={(e) => setNewUserForm({ ...newUserForm, department: e.target.value })}
                      className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                    />
                  </div>

                  <div>
                    <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                      Role <span className="text-[#D11A2A]">*</span>
                    </label>
                    <select
                      value={newUserForm.role}
                      onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
                      className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] font-semibold text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                    >
                      {roles.map(r => (
                        <option key={r.name} value={r.name}>{r.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                    Email Address <span className="text-[#9CA3AF] font-normal">(Optional for notifications)</span>
                  </label>
                  <input
                    type="email"
                    placeholder="operator@pharma.com"
                    value={newUserForm.email}
                    onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                  />
                </div>

                {/* Password Mode */}
                <div className="pt-2 border-t border-slate-100">
                  <label className="text-[12.5px] font-semibold text-[#030229] block mb-2">
                    Initial Password Assignment
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setNewUserForm({ ...newUserForm, passwordMode: 'auto' })}
                      className={`py-2.5 px-3.5 rounded-[10px] font-semibold text-left transition ${newUserForm.passwordMode === 'auto'
                          ? 'bg-[#EFEFFF] text-[#605BFF] ring-1 ring-[#605BFF]/30'
                          : 'bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229]'
                        }`}
                    >
                      Auto-Generate Secure Temp Pass
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewUserForm({ ...newUserForm, passwordMode: 'manual' })}
                      className={`py-2.5 px-3.5 rounded-[10px] font-semibold text-left transition ${newUserForm.passwordMode === 'manual'
                          ? 'bg-[#EFEFFF] text-[#605BFF] ring-1 ring-[#605BFF]/30'
                          : 'bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229]'
                        }`}
                    >
                      Manually Set Password
                    </button>
                  </div>

                  {newUserForm.passwordMode === 'manual' && (
                    <input
                      type="text"
                      required
                      placeholder="Enter minimum 8 chars password"
                      value={newUserForm.manualPassword}
                      onChange={(e) => setNewUserForm({ ...newUserForm, manualPassword: e.target.value })}
                      className="w-full mt-2.5 px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                    />
                  )}
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                  <SecondaryBtn
                    type="button"
                    onClick={() => setShowAddUserModal(false)}
                  >
                    Cancel
                  </SecondaryBtn>
                  <PrimaryBtn
                    type="submit"
                    disabled={loading}
                  >
                    {loading ? 'Creating...' : 'Create User & Provision Access'}
                  </PrimaryBtn>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: EDIT USER MODAL                                             */}
      {/* ==================================================================== */}
      {showEditUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-7 pt-6 pb-4 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-[17px] text-[#030229]">Edit User Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditUserModal(false)}
                className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateUser} className="p-7 space-y-4">
              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editUserForm.name}
                  onChange={(e) => setEditUserForm({ ...editUserForm, name: e.target.value })}
                  className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                />
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Department
                </label>
                <input
                  type="text"
                  value={editUserForm.department}
                  onChange={(e) => setEditUserForm({ ...editUserForm, department: e.target.value })}
                  className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                />
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Role
                </label>
                <select
                  value={editUserForm.role}
                  onChange={(e) => setEditUserForm({ ...editUserForm, role: e.target.value })}
                  className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] font-semibold text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                >
                  {roles.map(r => (
                    <option key={r.name} value={r.name}>{r.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Account Status
                </label>
                <select
                  value={editUserForm.status}
                  onChange={(e) => setEditUserForm({ ...editUserForm, status: e.target.value as any })}
                  className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] font-semibold text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive (Suspended)</option>
                  <option value="LOCKED">Locked</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <SecondaryBtn
                  type="button"
                  onClick={() => setShowEditUserModal(false)}
                >
                  Cancel
                </SecondaryBtn>
                <PrimaryBtn
                  type="submit"
                  disabled={loading}
                >
                  Save Changes
                </PrimaryBtn>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: RESET PASSWORD MODAL                                        */}
      {/* ==================================================================== */}
      {showResetPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-7 pt-6 pb-4 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#FFF8E7] text-[#D97706] flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-[17px] text-[#030229]">Reset Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowResetPasswordModal(false)}
                className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetResult ? (
              <div className="p-7 space-y-4">
                <div className="p-4 rounded-[12px] bg-[#E7F6EC] text-[#2B9A58]">
                  <div className="font-bold text-sm flex items-center gap-2">
                    <Check className="w-4 h-4" /> Password Reset Successful!
                  </div>
                  <p className="text-xs mt-1 text-[#030229]">
                    {resetResult.emailSent
                      ? 'The user was sent their new password via Hostinger SMTP.'
                      : 'Provide this temporary password to the user. They must change it upon login.'}
                  </p>
                </div>

                <div className="bg-[#F7F7FB] rounded-[12px] p-4 font-mono text-xs flex justify-between items-center">
                  <span className="text-[#6E7191]">New Password:</span>
                  <span className="font-bold text-[#605BFF] bg-[#EFEFFF] px-3 py-1 rounded-[6px]">
                    {resetResult.tempPass}
                  </span>
                </div>

                <PrimaryBtn
                  type="button"
                  onClick={() => setShowResetPasswordModal(false)}
                  className="w-full"
                >
                  Done
                </PrimaryBtn>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="p-7 space-y-4">
                <p className="text-[13px] text-[#6E7191]">
                  Reset password for <strong className="text-[#030229]">{resetPasswordForm.userName}</strong>.
                </p>

                <div className="space-y-2.5">
                  <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-[#030229]">
                    <input
                      type="radio"
                      checked={resetPasswordForm.autoGenerate}
                      onChange={() => setResetPasswordForm({ ...resetPasswordForm, autoGenerate: true })}
                      className="text-[#605BFF] accent-[#605BFF]"
                    />
                    Auto-Generate Cryptographically Secure Password
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-[#030229]">
                    <input
                      type="radio"
                      checked={!resetPasswordForm.autoGenerate}
                      onChange={() => setResetPasswordForm({ ...resetPasswordForm, autoGenerate: false })}
                      className="text-[#605BFF] accent-[#605BFF]"
                    />
                    Type Custom Password
                  </label>
                </div>

                {!resetPasswordForm.autoGenerate && (
                  <input
                    type="text"
                    required
                    placeholder="Enter new password"
                    value={resetPasswordForm.newPassword}
                    onChange={(e) => setResetPasswordForm({ ...resetPasswordForm, newPassword: e.target.value })}
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-xs font-mono text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                  />
                )}

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                  <SecondaryBtn
                    type="button"
                    onClick={() => setShowResetPasswordModal(false)}
                  >
                    Cancel
                  </SecondaryBtn>
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-5 py-2.5 rounded-[10px] bg-[#D97706] hover:bg-[#b86204] text-white text-[13px] font-semibold transition"
                  >
                    {loading ? 'Resetting...' : 'Execute Reset'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3.5: DELETE USER CONFIRMATION MODAL (21 CFR Part 11 Compliant) */}
      {/* ==================================================================== */}
      {showDeleteUserModal && deleteTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-7 pt-6 pb-4 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#FDECEC] text-[#D11A2A] flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-[17px] text-[#030229]">Delete User Account</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowDeleteUserModal(false);
                  setDeleteTargetUser(null);
                }}
                className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDeleteUser} className="p-7 space-y-4">
              <div className="p-4 rounded-[12px] bg-[#FDECEC] text-[#030229] text-xs space-y-2">
                <div className="font-bold text-sm flex items-center gap-1.5 text-[#D11A2A]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Permanent Deprovisioning Warning
                </div>
                <p className="leading-relaxed">
                  Are you sure you want to permanently delete user{' '}
                  <strong className="font-mono text-[#030229] font-bold bg-white px-2 py-0.5 rounded-[6px]">
                    {deleteTargetUser.username}
                  </strong>{' '}
                  ({deleteTargetUser.name})?
                </p>
                <div className="text-[11px] text-[#D11A2A] pt-1.5 border-t border-[#D11A2A]/15 leading-relaxed">
                  <strong>21 CFR Part 11 ALCOA+ Audit Trail:</strong> The user's account credentials and login authorization will be permanently removed. All historical signatures, printed labels, batch records, and audit log entries generated by this user will remain permanently archived in compliance with regulatory integrity mandates.
                </div>
              </div>

              {/* Target Details Summary Card */}
              <div className="bg-[#F7F7FB] rounded-[12px] p-4 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-[#6E7191]">Full Name:</span>
                  <span className="font-bold text-[#030229]">{deleteTargetUser.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E7191]">Role:</span>
                  <span className="font-bold text-[#605BFF]">{deleteTargetUser.role}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E7191]">Department:</span>
                  <span className="text-[#030229]">{deleteTargetUser.department || 'Operations'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E7191]">Email:</span>
                  <span className="font-mono text-[11px] text-[#6E7191]">{deleteTargetUser.email}</span>
                </div>
              </div>

              {/* Prevent Self Deletion */}
              {(deleteTargetUser.id === currentUser.id ||
                deleteTargetUser.email.toLowerCase() === currentUser.email.toLowerCase()) ? (
                <div className="p-3.5 bg-[#FFF8E7] rounded-[12px] text-[#D97706] text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Security Restriction: You cannot delete your own active administrator account.</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-[12.5px] font-semibold text-[#030229]">
                    Reason for Deletion (Mandatory for Audit Trail) *
                  </label>
                  <input
                    type="text"
                    required
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    placeholder="e.g. Employee separation, account deprecated..."
                    className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#D11A2A]/40"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <SecondaryBtn
                  type="button"
                  onClick={() => {
                    setShowDeleteUserModal(false);
                    setDeleteTargetUser(null);
                  }}
                >
                  Cancel
                </SecondaryBtn>
                <button
                  type="submit"
                  disabled={
                    loading ||
                    deleteTargetUser.id === currentUser.id ||
                    deleteTargetUser.email.toLowerCase() === currentUser.email.toLowerCase() ||
                    !deleteReason.trim()
                  }
                  className="px-5 py-2.5 rounded-[10px] bg-[#D11A2A] hover:bg-[#b51422] text-white text-[13px] font-semibold transition disabled:opacity-40 flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {loading ? 'Deleting...' : 'Permanently Delete User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 4: ADD NEW ROLE MODAL                                          */}
      {/* ==================================================================== */}
      {showAddRoleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-7 pt-6 pb-4 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-[17px] text-[#030229]">Add New Custom Role</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddRoleModal(false)}
                className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-7 space-y-4">
              <div>
                <label className="text-[12.5px] font-semibold text-[#030229] block mb-1.5">
                  Role Title / Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. QA Inspector or Line Incharge"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#F7F7F8] rounded-[10px] text-[13px] font-semibold text-[#030229] border border-transparent focus:outline-none focus:bg-white focus:border-[#605BFF]/40"
                />
                <span className="text-[11px] text-[#9CA3AF] mt-1.5 block">
                  This role will be added as a configurable column in the permission matrix.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <SecondaryBtn
                  type="button"
                  onClick={() => setShowAddRoleModal(false)}
                >
                  Cancel
                </SecondaryBtn>
                <PrimaryBtn
                  type="button"
                  onClick={handleAddNewRole}
                  disabled={loading || !newRoleName.trim()}
                >
                  Create Role Column
                </PrimaryBtn>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 5: ADVANCE PERMISSIONS MODAL                                   */}
      {/* ==================================================================== */}
      {showAdvanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-7 pt-6 pb-4 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center">
                  <Shield className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-[17px] text-[#030229]">Advance Permissions — Label Export &amp; Copy Controls</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvanceModal(false)}
                className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-7 space-y-4">
              <p className="text-[12.5px] text-[#6E7191]">
                Under US FDA 21 CFR Part 11 and GxP data integrity rules, downloading label digital proofs (PDF/image) and exporting raw label datasets (CSV/Excel) are high-privilege operations. Control which roles are authorized:
              </p>

              <div className="border border-slate-100 rounded-[14px] overflow-hidden text-xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F7F7FB] text-[#6E7191] font-semibold border-b border-slate-100">
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Download className="w-3.5 h-3.5 text-[#605BFF]" />
                          <span>Download Label Copy (PDF/Image)</span>
                        </div>
                      </th>
                      <th className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#2B9A58]" />
                          <span>Export Labels (CSV / Datasets)</span>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {roles.map(r => {
                      const adv = advancePermissions[r.name] || { can_download_label_copy: false, can_export_labels: false };
                      return (
                        <tr key={r.name} className="border-b border-slate-100 hover:bg-[#F7F7FB]/70 transition">
                          <td className="py-3 px-4 font-bold text-[#030229]">
                            {r.name}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setAdvancePermissions(prev => ({
                                  ...prev,
                                  [r.name]: {
                                    ...adv,
                                    can_download_label_copy: !adv.can_download_label_copy
                                  }
                                }));
                              }}
                              className={`w-5 h-5 rounded-[6px] border flex items-center justify-center mx-auto transition ${adv.can_download_label_copy
                                  ? 'bg-[#605BFF] border-[#605BFF] text-white'
                                  : 'border-slate-300 bg-white'
                                }`}
                            >
                              {adv.can_download_label_copy && <Check className="w-3 h-3 stroke-[3]" />}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setAdvancePermissions(prev => ({
                                  ...prev,
                                  [r.name]: {
                                    ...adv,
                                    can_export_labels: !adv.can_export_labels
                                  }
                                }));
                              }}
                              className={`w-5 h-5 rounded-[6px] border flex items-center justify-center mx-auto transition ${adv.can_export_labels
                                  ? 'bg-[#2B9A58] border-[#2B9A58] text-white'
                                  : 'border-slate-300 bg-white'
                                }`}
                            >
                              {adv.can_export_labels && <Check className="w-3 h-3 stroke-[3]" />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <SecondaryBtn
                  type="button"
                  onClick={() => setShowAdvanceModal(false)}
                >
                  Cancel
                </SecondaryBtn>
                <PrimaryBtn
                  type="button"
                  onClick={handleSaveAdvancePermissions}
                  disabled={loading}
                >
                  Save Advance Permissions
                </PrimaryBtn>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
