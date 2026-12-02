import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { INITIAL_USERS } from '../utils/mockData';
import { Role } from '../types';
import { X, KeyRound, ShieldAlert, CheckCircle2, Lock, ArrowRight } from 'lucide-react';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose }) => {
  const {
    switchRole,
    simulateFailedLogin,
    failedLoginAttempts,
    lockoutRemaining,
    resetLockout
  } = useApp();

  const [inputEmail, setInputEmail] = useState('');
  const [inputPassword, setInputPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  if (!isOpen) return null;

  const handleTestLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutRemaining > 0) {
      setErrorMessage(`System is locked out for ${lockoutRemaining} more seconds.`);
      return;
    }

    const matched = INITIAL_USERS.find(
      (u) => u.email.toLowerCase() === inputEmail.trim().toLowerCase()
    );

    if (matched && inputPassword.trim().length > 0) {
      switchRole(matched.role);
      setErrorMessage('');
      resetLockout();
      onClose();
    } else {
      simulateFailedLogin();
      setErrorMessage(
        `Invalid credentials. Warning: ${4 - failedLoginAttempts > 0
          ? `${4 - failedLoginAttempts} attempts left before 15-min lockout.`
          : 'Account locked out!'
        }`
      );
    }
  };

  const handleQuickFill = (role: Role) => {
    const user = INITIAL_USERS.find((u) => u.role === role);
    if (!user) return;
    setInputEmail(user.email);
    setInputPassword('');
    setErrorMessage('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
      <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.18)] max-w-xl w-full p-7 text-[#030229] space-y-5 animate-in fade-in duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-[17px] text-[#030229]">
              Demo Credentials &amp; Security Simulator
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Click Credentials Matrix */}
        <div className="space-y-2.5">
          <label className="text-[11px] font-bold text-[#6E7191] uppercase tracking-wider">
            1-Click Pre-populated Accounts:
          </label>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {INITIAL_USERS.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => handleQuickFill(u.role)}
                className="text-left p-3.5 rounded-[14px] bg-[#F7F7FB] hover:bg-[#EFEFFF] transition flex flex-col justify-between group"
              >
                <div className="flex items-center justify-between font-bold text-[#030229]">
                  <span className="group-hover:text-[#605BFF] transition">{u.name}</span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 bg-white rounded-full text-[#605BFF]">
                    {u.role}
                  </span>
                </div>
                <div className="text-[11px] text-[#6E7191] font-mono mt-1.5 truncate">
                  {u.email}
                </div>
                <div className="text-[11px] font-semibold text-[#9CA3AF] mt-1">Sign in via main login portal</div>
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Login Form for Brute-force Testing */}
        <form onSubmit={handleTestLogin} className="space-y-3.5 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
              Test Email Address
            </label>
            <input
              type="email"
              value={inputEmail}
              onChange={(e) => setInputEmail(e.target.value)}
              placeholder="user@company.com"
              className="w-full text-xs px-4 py-2.5 border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] font-medium focus:outline-none focus:border-[#605BFF]/40 focus:bg-white font-mono transition"
            />
          </div>

          <div>
            <label className="block text-[12.5px] font-semibold text-[#030229] mb-1.5">
              Password
            </label>
            <input
              type="password"
              value={inputPassword}
              onChange={(e) => setInputPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full text-xs px-4 py-2.5 border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] font-medium focus:outline-none focus:border-[#605BFF]/40 focus:bg-white font-mono transition"
            />
          </div>

          {errorMessage && (
            <div className="p-3.5 rounded-[12px] bg-[#FDECEC] text-[#D11A2A] text-xs font-medium flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <div className="text-xs font-semibold text-[#6E7191]">
              Failed attempts: <strong className="text-[#030229] font-bold">{failedLoginAttempts} / 5</strong>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={simulateFailedLogin}
                className="text-xs bg-[#FDECEC] text-[#D11A2A] hover:bg-[#D11A2A] hover:text-white px-3.5 py-2.5 rounded-[10px] font-semibold transition"
              >
                Simulate Failed Login
              </button>
              <button
                type="submit"
                className="text-xs bg-[#605BFF] text-white hover:bg-[#4B45E5] px-5 py-2.5 rounded-[10px] font-semibold transition"
              >
                Sign In
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
