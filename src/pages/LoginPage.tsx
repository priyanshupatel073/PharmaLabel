import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { INITIAL_USERS } from '../utils/mockData';
import { User } from '../types';
import {
  FlaskConical,
  Building2,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  ChevronDown,
  X,
  Check,
  ShieldCheck,
  Barcode,
  FileCheck2
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const {
    login,
    organizations,
    recordFailedLoginForEmail,
    triggerLockoutForEmail,
    clearLockoutForEmail,
    securityPolicy
  } = useApp();

  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'company' | 'superadmin'>('company');
  const [selectedOrgId, setSelectedOrgId] = useState<string>(organizations[0]?.id || 'ORG-HARIHAR-265');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [agreeTerms, setAgreeTerms] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [activeLockout, setActiveLockout] = useState<number>(0);
  const [heroSlide, setHeroSlide] = useState<number>(0);
  const [showForgotHelp, setShowForgotHelp] = useState<boolean>(false);
  const [currentPolicy, setCurrentPolicy] = useState(securityPolicy || {
    max_failed_attempts: 10,
    lockout_duration_min: 5,
    min_password_length: 8,
    require_uppercase: true,
    require_numeric: true,
    require_special: false,
    password_expiry_days: 90,
    password_reuse_blocked: 5,
    session_timeout_min: 60
  });

  useEffect(() => {
    if (securityPolicy) {
      setCurrentPolicy(securityPolicy);
    }
  }, [securityPolicy]);

  useEffect(() => {
    if (!selectedOrgId && organizations.length > 0) {
      setSelectedOrgId(organizations[0].id);
    }
  }, [organizations, selectedOrgId]);

  useEffect(() => {
    if (activeTab === 'company' && selectedOrgId) {
      fetch(`/api/company/security_policy.php?organization_id=${encodeURIComponent(selectedOrgId)}`)
        .then(res => res.json())
        .then(json => {
          if (json.success && json.data) {
            setCurrentPolicy(json.data);
          }
        })
        .catch(() => {});
    }
  }, [selectedOrgId, activeTab]);

  // Check for prefilled credentials from SuperAdmin onboarding
  useEffect(() => {
    const prefillEmail = localStorage.getItem('pharmalabel_prefill_email');
    const prefillOrg = localStorage.getItem('pharmalabel_prefill_org');
    if (prefillEmail && prefillOrg) {
      setActiveTab('company');
      setSelectedOrgId(prefillOrg);
      setEmail(prefillEmail);
      localStorage.removeItem('pharmalabel_prefill_email');
      localStorage.removeItem('pharmalabel_prefill_org');
      localStorage.removeItem('pharmalabel_prefill_pass');
    }
  }, []);

  const handleOrgChange = (orgId: string) => {
    setSelectedOrgId(orgId);
    setErrorMessage('');
    setEmail('');
    setPassword('');
    setActiveLockout(0);
  };

  const handleTabChange = (tab: 'company' | 'superadmin') => {
    setActiveTab(tab);
    setErrorMessage('');
    setEmail('');
    setPassword('');
    setActiveLockout(0);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeLockout > 0) {
      setErrorMessage(`System lockout active for ${email}. Please wait ${Math.floor(activeLockout / 60)}m ${activeLockout % 60}s.`);
      return;
    }

    if (!agreeTerms) {
      setErrorMessage('You must acknowledge the 21 CFR Part 11 Electronic Signature terms.');
      return;
    }

    if (activeTab === 'company') {
      const matchedOrg = organizations.find(o => o.id === selectedOrgId);
      if (matchedOrg) {
        const isDateExpired = matchedOrg.validUntil && matchedOrg.validUntil < new Date().toISOString().split('T')[0];
        if (matchedOrg.licenseStatus === 'EXPIRED' || matchedOrg.licenseStatus === 'SUSPENDED' || isDateExpired) {
          const reason = matchedOrg.licenseStatus === 'SUSPENDED' ? 'SUSPENDED' : 'EXPIRED';
          setErrorMessage(`Access Denied: ${matchedOrg.name} license is ${reason}. Please contact Camel Communication for renewal.`);
          return;
        }
      }
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const response = await fetch('/api/auth/login.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
          organization_id: activeTab === 'company' ? selectedOrgId : undefined
        })
      });

      const res = await response.json();

      if (response.ok && res.success) {
        clearLockoutForEmail(email);
        setActiveLockout(0);

        if (res.data?.token) {
          localStorage.setItem('pharmalabel_token', res.data.token);
          localStorage.setItem('token', res.data.token);
        }

        const dbUser = res.data.user;
        const matchedMock = INITIAL_USERS.find(u => u.email.toLowerCase() === dbUser.email.toLowerCase()) || INITIAL_USERS.find(u => u.role === dbUser.role);

        const dynamicPermissions = Array.isArray(dbUser.permissions)
          ? dbUser.permissions
          : (matchedMock ? matchedMock.permissions : ['print_labels', 'view_audit']);

        const loggedInUser: User = {
          id: dbUser.id,
          name: dbUser.name,
          email: dbUser.email,
          role: dbUser.role,
          department: dbUser.department,
          permissions: dynamicPermissions,
          status: 'ACTIVE',
          lastLogin: res.timestamp,
          mustChangePassword: dbUser.role !== 'SuperAdmin' && !!dbUser.must_change_password
        };

        const targetOrg = organizations.find(o => o.id === (res.data.organization?.id || selectedOrgId)) || organizations[0];

        login(loggedInUser, activeTab === 'superadmin' ? undefined : targetOrg, res.data?.security_policy);

        if (loggedInUser.role === 'SuperAdmin') {
          navigate('/superadmin');
        } else if (loggedInUser.role === 'Operator') {
          navigate('/printing');
        } else {
          navigate('/dashboard');
        }
      } else {
        const maxAttempts = currentPolicy.max_failed_attempts || 10;
        const lockoutMin = currentPolicy.lockout_duration_min || 5;
        const lockoutSec = lockoutMin * 60;

        if (res.errors?.license_blocked || res.message?.includes('EXPIRED') || res.message?.includes('SUSPENDED')) {
          setErrorMessage(res.message);
        } else if (response.status === 403 && (res.errors?.locked || res.message?.includes('locked') || res.message?.includes('consecutive'))) {
          const remainingSec = res.errors?.remaining_seconds || lockoutSec;
          triggerLockoutForEmail(email, remainingSec);
          setActiveLockout(remainingSec);
          setErrorMessage(res.message);
        } else {
          const nextAttempts = recordFailedLoginForEmail(email);
          if (nextAttempts >= maxAttempts) {
            triggerLockoutForEmail(email, lockoutSec);
            setActiveLockout(lockoutSec);
            setErrorMessage(res.message || `Account locked out for ${lockoutMin} minutes due to ${maxAttempts} consecutive failed attempts.`);
          } else {
            const left = maxAttempts - nextAttempts;
            setErrorMessage(res.message || `Invalid credentials. ${left} attempt${left === 1 ? '' : 's'} remaining before ${lockoutMin}-minute 21 CFR Part 11 account lockout.`);
          }
        }
      }
    } catch {
      setErrorMessage('Unable to communicate with authentication server. Please check backend.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOverrideUnlock = async () => {
    try {
      await fetch('/api/auth/login.php?action=unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() })
      });
    } catch {}
    clearLockoutForEmail(email);
    setActiveLockout(0);
    setErrorMessage('');
  };

  const selectedOrg = organizations.find(o => o.id === selectedOrgId);

  const heroSlides = [
    {
      title: 'Seamless Serialization',
      desc: 'Effortlessly track API batches, drum weights, and GS1 SSCC-18 barcodes in real-time.'
    },
    {
      title: 'QA Line Clearance',
      desc: 'Enforce dual-control Maker-Checker approval across every production lot.'
    },
    {
      title: '21 CFR Part 11 Verified',
      desc: 'Tamper-evident electronic records built for GxP manufacturing compliance.'
    }
  ];

  const activeSlide = heroSlides[heroSlide] || heroSlides[0];
  const minPassLen = currentPolicy.min_password_length || 8;
  const maxFailedAttempts = currentPolicy.max_failed_attempts || 10;
  const meetsLengthCheck = password.length >= minPassLen;

  return (
    <div className="min-h-screen bg-[#F3F4FA] flex items-center justify-center p-4 sm:p-6 font-sans text-[#030229] selection:bg-[#4E4CF3] selection:text-white">
      {/* Medium Centered Split Auth Card */}
      <div className="w-full max-w-[840px] bg-white rounded-[24px] shadow-[0_22px_64px_rgba(15,23,42,0.08)] p-3 sm:p-3.5 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
        {/* Left Blue Flow Gradient Showcase Panel */}
        <div className="md:col-span-6 relative rounded-[18px] overflow-hidden bg-gradient-to-b from-[#1A73FF] via-[#2F52F4] to-[#4A47EC] text-white min-h-[250px] md:min-h-[550px] flex flex-col justify-between px-7 py-9 text-center select-none">
          {/* Flowing Organic Mesh Wave Contour SVG (matching uploaded design) */}
          <svg
            viewBox="0 0 420 560"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none opacity-85"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="waveRibbonA" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="waveRibbonB" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#93C5FD" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.03" />
              </linearGradient>
            </defs>
            {/* Layered soft ribbons */}
            <path
              d="M-40 245 C 55 180, 145 275, 235 210 C 315 152, 375 180, 460 135 L 460 390 L -40 390 Z"
              fill="url(#waveRibbonA)"
            />
            <path
              d="M-40 295 C 40 340, 155 215, 255 270 C 335 312, 385 240, 460 215 L 460 440 L -40 440 Z"
              fill="url(#waveRibbonB)"
            />
            {/* Fine topographic flowing contour lines */}
            {[0, 12, 24, 36, 48, 60, 72, 84, 96, 108].map((offset, idx) => (
              <path
                key={`w1-${idx}`}
                d={`M-50 ${175 + offset} C ${75 + idx * 4} ${115 + offset}, ${175 - idx * 3} ${245 + offset}, ${285 + idx * 2} ${165 + offset} C ${345} ${120 + offset}, 395 ${165 + offset}, 470 ${125 + offset}`}
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1.2"
              />
            ))}
            {[0, 14, 28, 42, 56, 70, 84].map((offset, idx) => (
              <path
                key={`w2-${idx}`}
                d={`M-50 ${310 + offset * 0.7} C 65 ${355 + offset * 0.6}, 170 ${240 + offset * 0.8}, 270 ${295 + offset * 0.7} C 350 ${335 + offset * 0.5}, 405 ${270 + offset * 0.6}, 470 ${250 + offset * 0.7}`}
                stroke="rgba(255,255,255,0.11)"
                strokeWidth="1.1"
              />
            ))}
          </svg>

          {/* Top Welcome Heading */}
          <div className="relative z-10 pt-2">
            <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-white">
              Welcome to PharmaLabel
            </h1>
            <p className="text-[12.5px] text-white/85 font-normal mt-1">
              Your Gateway to Effortless Serialization.
            </p>
          </div>

          {/* Bottom Interactive Highlight & Pagination Dots */}
          <div className="relative z-10 pb-1">
            <h2 className="text-[18px] font-bold text-white tracking-tight">
              {activeSlide.title}
            </h2>
            <p className="text-[12px] text-white/85 mt-1.5 max-w-[260px] mx-auto leading-relaxed">
              {activeSlide.desc}
            </p>
            <div className="flex items-center justify-center gap-1.5 mt-4">
              {heroSlides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setHeroSlide(idx)}
                  aria-label={`Highlight ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    heroSlide === idx
                      ? 'w-5 bg-white'
                      : 'w-1.5 bg-white/45 hover:bg-white/75'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right Form Column (Medium Compact Proportions) */}
        <div className="md:col-span-6 flex flex-col justify-between px-5 py-7 sm:px-9">
          <div className="w-full max-w-[310px] mx-auto my-auto">
            {/* Compact Brand Header */}
            <div className="flex items-center justify-center gap-2 mb-5">
              <div className="w-7 h-7 rounded-[7px] bg-gradient-to-br from-[#2B66FF] to-[#524EEE] text-white flex items-center justify-center shadow-[0_4px_12px_rgba(79,70,229,0.28)]">
                <FlaskConical className="w-4 h-4" />
              </div>
              <span className="text-[16px] font-bold text-[#030229] tracking-tight">
                PharmaLabel
              </span>
            </div>

            {/* Pill Toggle Switcher */}
            <div className="bg-[#F1F2FA] p-1 rounded-[10px] grid grid-cols-2 mb-5">
              <button
                type="button"
                onClick={() => handleTabChange('company')}
                className={`py-2 px-3 rounded-[8px] text-[12px] font-semibold transition-all ${
                  activeTab === 'company'
                    ? 'bg-[#4E4CF3] text-white shadow-[0_4px_12px_rgba(78,76,243,0.28)]'
                    : 'text-[#6E7191] hover:text-[#030229]'
                }`}
              >
                Company User
              </button>
              <button
                type="button"
                onClick={() => handleTabChange('superadmin')}
                className={`py-2 px-3 rounded-[8px] text-[12px] font-semibold transition-all ${
                  activeTab === 'superadmin'
                    ? 'bg-[#4E4CF3] text-white shadow-[0_4px_12px_rgba(78,76,243,0.28)]'
                    : 'text-[#6E7191] hover:text-[#030229]'
                }`}
              >
                SuperAdmin
              </button>
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-3.5">
              {/* Organization Select */}
              {activeTab === 'company' && (
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#030229] mb-1">
                    Organization / Plant
                  </label>
                  <div className="relative flex items-center bg-white rounded-[8px] border border-slate-200 focus-within:border-[#4E4CF3] focus-within:ring-2 focus-within:ring-[#4E4CF3]/15 transition">
                    <Building2 className="w-3.5 h-3.5 text-[#6E7191] ml-3 shrink-0" />
                    <select
                      value={selectedOrgId}
                      onChange={(e) => handleOrgChange(e.target.value)}
                      className="flex-1 bg-transparent px-2.5 py-2 text-[12px] text-[#030229] font-medium appearance-none focus:outline-none cursor-pointer truncate"
                    >
                      {organizations.map(org => (
                        <option key={org.id} value={org.id}>
                          {org.name} ({org.id})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-[#6E7191] mr-3 shrink-0 pointer-events-none" />
                  </div>

                  {selectedOrg && (
                    <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[#6E7191]">
                      <span className="truncate max-w-[175px]">{selectedOrg.plantLocation}</span>
                      <span
                        className={`font-semibold px-2 py-0.5 rounded-full text-[9.5px] ${
                          selectedOrg.licenseStatus === 'ACTIVE'
                            ? 'bg-[#E7F6EC] text-[#2B9A58]'
                            : selectedOrg.licenseStatus === 'WARNING'
                            ? 'bg-[#FFF8E7] text-[#D97706]'
                            : 'bg-[#FDECEC] text-[#D11A2A]'
                        }`}
                      >
                        {selectedOrg.licenseStatus}
                      </span>
                    </div>
                  )}

                  {selectedOrg && (selectedOrg.licenseStatus === 'EXPIRED' || selectedOrg.licenseStatus === 'SUSPENDED') && (
                    <div className="mt-2 p-2.5 rounded-[8px] bg-[#FDECEC] text-[#D11A2A] text-[11px] flex items-center gap-2 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Plant license is <strong>{selectedOrg.licenseStatus}</strong>. Contact SuperAdmin.</span>
                    </div>
                  )}
                </div>
              )}

              {/* Email / Username */}
              <div>
                <label className="block text-[11.5px] font-semibold text-[#030229] mb-1">
                  {activeTab === 'superadmin' ? 'SuperAdmin Email Id' : 'Email Id'}
                </label>
                <div className="relative flex items-center bg-white rounded-[8px] border border-slate-200 focus-within:border-[#4E4CF3] focus-within:ring-2 focus-within:ring-[#4E4CF3]/15 transition">
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={activeTab === 'superadmin' ? 'superadmin@camelcomm.in' : 'Enter Email or Username'}
                    className="flex-1 bg-transparent px-3.5 py-2 text-[12.5px] text-[#030229] font-medium placeholder:text-[#9CA3AF] focus:outline-none"
                  />
                  {email && (
                    <button
                      type="button"
                      onClick={() => setEmail('')}
                      className="pr-3 text-[#9CA3AF] hover:text-[#D11A2A] transition"
                      aria-label="Clear email"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11.5px] font-semibold text-[#030229]">Password</label>
                  <button
                    type="button"
                    onClick={() => setShowForgotHelp(prev => !prev)}
                    className="text-[10.5px] text-[#6E7191] hover:text-[#4E4CF3] underline underline-offset-2 transition"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative flex items-center bg-white rounded-[8px] border border-slate-200 focus-within:border-[#4E4CF3] focus-within:ring-2 focus-within:ring-[#4E4CF3]/15 transition">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter Password"
                    className="flex-1 bg-transparent px-3.5 py-2 text-[12.5px] text-[#030229] font-medium placeholder:text-[#9CA3AF] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="pr-3 text-[#9CA3AF] hover:text-[#4E4CF3] transition shrink-0"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {showForgotHelp && (
                  <div className="mt-1.5 p-2 rounded-[8px] bg-[#EFEFFF] text-[#030229] text-[10.5px] leading-snug">
                    Please contact your <strong className="text-[#4E4CF3]">Plant Administrator</strong> to trigger an SMTP password reset in User Hub.
                  </div>
                )}

                {/* Compact Policy Checklist (matching reference checklist below Password) */}
                <div className="mt-2 space-y-1 text-[10.5px] text-[#6E7191]">
                  <div className={`flex items-center gap-1.5 ${meetsLengthCheck ? 'text-[#2B9A58] font-medium' : ''}`}>
                    <Check className={`w-3 h-3 shrink-0 ${meetsLengthCheck ? 'text-[#2B9A58]' : 'text-[#9CA3AF]'}`} />
                    <span>At least {minPassLen} characters required</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Check className="w-3 h-3 shrink-0 text-[#9CA3AF]" />
                    <span>Lockout enforced after {maxFailedAttempts} failed attempts</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Check className={`w-3 h-3 shrink-0 ${agreeTerms ? 'text-[#2B9A58]' : 'text-[#9CA3AF]'}`} />
                    <span>21 CFR Part 11 audit trail monitoring active</span>
                  </div>
                </div>
              </div>

              {/* Terms Checkbox */}
              <div className="pt-0.5 flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <button
                    type="button"
                    onClick={() => setAgreeTerms(!agreeTerms)}
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition ${
                      agreeTerms
                        ? 'bg-[#4E4CF3] border-[#4E4CF3] text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {agreeTerms && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </button>
                  <span className="text-[11px] text-[#6E7191]">
                    Accept <span className="text-[#4E4CF3] font-semibold">21 CFR Part 11</span> audit terms
                  </span>
                </label>
              </div>

              {errorMessage && (
                <div className="p-2.5 rounded-[8px] bg-[#FDECEC] text-[#D11A2A] text-[11px] flex items-start gap-2 font-medium animate-in fade-in">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {activeLockout > 0 && (
                <div className="p-2.5 rounded-[8px] bg-[#FFF8E7] text-[#D97706] text-[11px] flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Locked: {Math.floor(activeLockout / 60)}m {activeLockout % 60}s</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOverrideUnlock}
                    className="px-2.5 py-0.5 rounded-full bg-white text-[#D97706] text-[10px] font-bold shadow-2xs hover:bg-amber-100 transition"
                  >
                    Override
                  </button>
                </div>
              )}

              {/* Primary Indigo CTA Button */}
              <button
                type="submit"
                disabled={isSubmitting || activeLockout > 0}
                className="w-full py-2.5 rounded-[8px] text-white font-semibold text-[12.5px] bg-[#4E4CF3] hover:bg-[#3F3DE0] transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_6px_16px_rgba(78,76,243,0.22)]"
              >
                {isSubmitting ? 'Verifying Credentials...' : activeTab === 'superadmin' ? 'Sign In to Master Console' : 'Sign In'}
              </button>
            </form>

            {/* Bottom Divider & Compliance Strip (mirroring reference image's bottom 3 tiles) */}
            <div className="mt-4">
              <div className="relative flex items-center justify-center my-3.5">
                <div className="border-t border-slate-200/80 w-full" />
                <span className="bg-white px-2.5 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider shrink-0">
                  Validated
                </span>
                <div className="border-t border-slate-200/80 w-full" />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="border border-slate-200/90 rounded-[8px] py-2 px-1 flex items-center justify-center gap-1 text-[10.5px] font-semibold text-[#030229] bg-white">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#4E4CF3] shrink-0" />
                  <span>Part 11</span>
                </div>
                <div className="border border-slate-200/90 rounded-[8px] py-2 px-1 flex items-center justify-center gap-1 text-[10.5px] font-semibold text-[#030229] bg-white">
                  <Barcode className="w-3.5 h-3.5 text-[#2B9A58] shrink-0" />
                  <span>GS1</span>
                </div>
                <div className="border border-slate-200/90 rounded-[8px] py-2 px-1 flex items-center justify-center gap-1 text-[10.5px] font-semibold text-[#030229] bg-white">
                  <FileCheck2 className="w-3.5 h-3.5 text-[#3A7AFE] shrink-0" />
                  <span>ALCOA+</span>
                </div>
              </div>
            </div>
          </div>

          <div className="text-center text-[10px] text-[#9CA3AF] mt-5 leading-relaxed">
            By signing in you agree to follow facility{' '}
            <span className="text-[#030229] font-semibold">21 CFR Part 11</span> &amp;{' '}
            <span className="text-[#030229] font-semibold">GxP Audit Policy</span>.
          </div>
        </div>
      </div>
    </div>
  );
};
