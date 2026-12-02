import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  X,
  ShieldCheck,
  KeyRound,
  Check,
  RefreshCw
} from 'lucide-react';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  mandatory?: boolean;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  onClose,
  mandatory = false
}) => {
  const { currentUser, login, logAudit, securityPolicy } = useApp();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);

  if (!isOpen) return null;

  // Dynamic Validation checks based on Plant Admin Security Policy (US FDA 21 CFR Part 11 §11.200)
  const minLen = securityPolicy?.min_password_length || 8;
  const reqUpper = securityPolicy?.require_uppercase ?? true;
  const reqNum = securityPolicy?.require_numeric ?? true;
  const reqSpec = securityPolicy?.require_special ?? false;

  const hasMinLength = newPassword.length >= minLen;
  const hasUpper = !reqUpper || /[A-Z]/.test(newPassword);
  const hasLower = /[a-z]/.test(newPassword);
  const hasNumber = !reqNum || /[0-9]/.test(newPassword);
  const hasSpecial = !reqSpec || /[!@#$%^&*()\-_=+\[\]{};:,.<>?]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const isFormValid = hasMinLength && hasUpper && hasLower && hasNumber && hasSpecial && passwordsMatch;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
      const response = await fetch('/api/auth/change_password.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          email: currentUser.email,
          user_id: currentUser.id,
          new_password: newPassword,
          confirm_password: confirmPassword
        })
      });

      const res = await response.json();

      if (response.ok && res.success) {
        setIsSuccess(true);

        // Update token in localStorage
        if (res.data?.token) {
          localStorage.setItem('pharmalabel_token', res.data.token);
        }

        // Update currentUser in AppContext
        login({
          ...currentUser,
          mustChangePassword: false
        });

        logAudit('PASSWORD_CHANGED', 'Security & Access Control', {
          newValue: 'Permanent Password Established',
          reason: mandatory ? 'Mandatory first-login temporary password replacement' : 'Voluntary password update',
          outcome: 'SUCCESS'
        });
      } else {
        if (res.errors && typeof res.errors === 'object') {
          const detail = Object.values(res.errors).filter(Boolean).join(' · ');
          setErrorMessage(detail || res.message || 'Failed to update password.');
        } else {
          setErrorMessage(res.message || 'Failed to update password.');
        }
      }
    } catch (err: any) {
      setErrorMessage('Unable to connect to security server. Please ensure backend is running.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinish = () => {
    setIsSuccess(false);
    setNewPassword('');
    setConfirmPassword('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center bg-[#030229]/45 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.18)] max-w-md w-full p-7 text-[#030229] relative">
        {/* Close Button only if NOT mandatory */}
        {!mandatory && (
          <button
            onClick={onClose}
            className="absolute top-6 right-6 w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {isSuccess ? (
          // Success State
          <div className="text-center py-4 space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#E7F6EC] text-[#2B9A58] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#2B9A58] bg-[#E7F6EC] px-2.5 py-0.5 rounded-full">
                21 CFR Part 11 Compliant
              </span>
              <h3 className="text-xl font-bold text-[#030229] mt-2">
                Permanent Password Established!
              </h3>
              <p className="text-xs text-[#6E7191] mt-1 leading-relaxed max-w-sm mx-auto">
                Your confidential electronic signature credentials have been securely stored with salted bcrypt encryption.
              </p>
            </div>

            <div className="p-3.5 bg-[#E7F6EC] rounded-[12px] text-[11.5px] text-[#030229] text-left space-y-1">
              <div className="font-bold text-[#2B9A58] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Electronic Signature Authority Active</span>
              </div>
              <p className="text-[#6E7191] leading-normal">
                You can now authorize batch records, generate GS1 SSCC labels, and review audit logs under full GxP ALCOA+ accountability.
              </p>
            </div>

            <button
              onClick={handleFinish}
              className="w-full py-3 bg-[#2B9A58] hover:bg-[#238249] text-white font-semibold text-[13px] rounded-[10px] transition active:scale-[0.98]"
            >
              Continue to Plant Dashboard &rarr;
            </button>
          </div>
        ) : (
          // Password Change Form
          <>
            <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#605BFF] bg-[#EFEFFF] px-2.5 py-0.5 rounded-full">
                    {mandatory ? 'Mandatory Security Action' : 'Credential Management'}
                  </span>
                </div>
                <h3 className="font-bold text-[17px] text-[#030229] mt-1">
                  {mandatory ? 'Set Your Permanent Password' : 'Change Security Password'}
                </h3>
              </div>
            </div>

            {/* Mandatory First-Login Regulatory Notice */}
            {mandatory && (
              <div className="mt-4 p-3.5 rounded-[12px] bg-[#FFF8E7] text-[#030229] text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-bold text-[#D97706]">21 CFR Part 11 §11.200 Security Mandate</span>
                  <p className="text-[11.5px] text-[#6E7191] leading-normal">
                    You logged in using an auto-generated temporary password. Regulatory guidelines require replacing it with a private permanent password before accessing production data.
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {/* Field 1: New Permanent Password */}
              <div>
                <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                  New Permanent Password *
                </label>
                <div className="relative flex items-center bg-[#F7F7F8] border border-transparent rounded-[10px] overflow-hidden focus-within:bg-white focus-within:border-[#605BFF]/40 transition">
                  <input
                    type={showNew ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars with Aa, 0-9 & symbols"
                    className="flex-1 bg-transparent px-4 py-2.5 text-[13px] text-[#030229] font-medium focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    className="px-3.5 text-[#9CA3AF] hover:text-[#030229]"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Field 2: Confirm Permanent Password */}
              <div>
                <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
                  Confirm New Password *
                </label>
                <div className="relative flex items-center bg-[#F7F7F8] border border-transparent rounded-[10px] overflow-hidden focus-within:bg-white focus-within:border-[#605BFF]/40 transition">
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-type new password"
                    className="flex-1 bg-transparent px-4 py-2.5 text-[13px] text-[#030229] font-medium focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm(!showConfirm)}
                    className="px-3.5 text-[#9CA3AF] hover:text-[#030229]"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* 21 CFR Part 11 Rule Checklist */}
              <div className="bg-[#F7F7FB] rounded-[12px] p-3.5 text-[11.5px] space-y-2">
                <div className="text-[10.5px] font-bold text-[#6E7191] uppercase tracking-wider">
                  21 CFR Part 11 Password Standard
                </div>
                <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5">
                  <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-[#2B9A58] font-bold' : 'text-[#6E7191]'}`}>
                    <Check className={`w-3.5 h-3.5 ${hasMinLength ? 'text-[#2B9A58]' : 'text-[#9CA3AF]'}`} />
                    <span>{minLen}+ Characters</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasUpper && hasLower ? 'text-[#2B9A58] font-bold' : 'text-[#6E7191]'}`}>
                    <Check className={`w-3.5 h-3.5 ${hasUpper && hasLower ? 'text-[#2B9A58]' : 'text-[#9CA3AF]'}`} />
                    <span>{reqUpper ? 'Upper & Lowercase' : 'Lowercase (a-z)'}</span>
                  </div>
                  {reqNum && (
                    <div className={`flex items-center gap-1.5 ${hasNumber ? 'text-[#2B9A58] font-bold' : 'text-[#6E7191]'}`}>
                      <Check className={`w-3.5 h-3.5 ${hasNumber ? 'text-[#2B9A58]' : 'text-[#9CA3AF]'}`} />
                      <span>Number (0-9)</span>
                    </div>
                  )}
                  {reqSpec && (
                    <div className={`flex items-center gap-1.5 ${hasSpecial ? 'text-[#2B9A58] font-bold' : 'text-[#6E7191]'}`}>
                      <Check className={`w-3.5 h-3.5 ${hasSpecial ? 'text-[#2B9A58]' : 'text-[#9CA3AF]'}`} />
                      <span>Special Symbol (!@#$)</span>
                    </div>
                  )}
                </div>
                {newPassword && confirmPassword && (
                  <div className={`pt-1.5 border-t border-slate-200/70 flex items-center gap-1.5 ${passwordsMatch ? 'text-[#2B9A58] font-bold' : 'text-[#D11A2A]'}`}>
                    <Check className={`w-3.5 h-3.5 ${passwordsMatch ? 'text-[#2B9A58]' : 'text-[#D11A2A]'}`} />
                    <span>{passwordsMatch ? 'Passwords match' : 'Passwords do not match'}</span>
                  </div>
                )}
              </div>

              {/* Error Message */}
              {errorMessage && (
                <div className="p-3.5 rounded-[12px] bg-[#FDECEC] text-[#D11A2A] text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5">
                {!mandatory && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 bg-[#F7F7F8] hover:bg-slate-200/70 text-[#030229] text-[13px] font-semibold rounded-[10px] transition"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!isFormValid || isSubmitting}
                  className="w-full py-2.5 bg-[#605BFF] hover:bg-[#4B45E5] text-white text-[13px] font-semibold rounded-[10px] transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Hashing &amp; Saving Permanent Password...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Establish Permanent Password</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
