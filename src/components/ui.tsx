import React from 'react';
import { X } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  badge?: { label: string; color: 'blue' | 'amber' | 'emerald' | 'rose' | 'purple' };
}

const badgeColors = {
  blue:    'bg-[#EEF4FF] text-[#3A7AFE]',
  amber:   'bg-[#FFF6E5] text-[#D97706]',
  emerald: 'bg-[#E7F6EC] text-[#2B9A58]',
  rose:    'bg-[#FDECEC] text-[#D11A2A]',
  purple:  'bg-[#EFEFFF] text-[#605BFF]',
};

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, action, badge }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-7">
    <div>
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-extrabold text-[#030229] tracking-tight">{title}</h1>
        {badge && (
          <span className={`text-[11px] font-bold px-3 py-1 rounded-full ${badgeColors[badge.color]}`}>
            {badge.label}
          </span>
        )}
      </div>
      {subtitle && <p className="text-[13px] text-[#6E7191] mt-1 font-medium">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

// Reusable card wrapper (Base SaaS airy white surface)
export const Card: React.FC<{ children: React.ReactNode; className?: string; noPad?: boolean }> = ({ children, className = '', noPad }) => (
  <div className={`bg-white rounded-[16px] shadow-card border border-slate-100/80 ${noPad ? '' : 'p-6'} ${className}`}>
    {children}
  </div>
);

// Reusable primary button (#605BFF signature SaaS accent)
export const PrimaryBtn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ReactNode }> = ({
  children, icon, className = '', style, ...rest
}) => (
  <button
    {...rest}
    style={{ backgroundColor: '#605BFF', color: '#ffffff', ...style }}
    className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#605BFF] hover:bg-[#4B45E5]
      text-white rounded-[10px] text-xs font-bold shadow-[0_6px_18px_rgba(96,91,255,0.22)] transition-all active:scale-[0.98]
      disabled:opacity-40 disabled:cursor-not-allowed ${className}`}
  >
    {icon && <span style={{ color: '#ffffff' }} className="text-white shrink-0 flex items-center">{icon}</span>}
    <span style={{ color: '#ffffff' }} className="text-white font-bold">{children}</span>
  </button>
);

// Reusable secondary button
export const SecondaryBtn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ReactNode }> = ({
  children, icon, className = '', style, ...rest
}) => (
  <button
    {...rest}
    style={{ backgroundColor: '#ffffff', color: '#030229', ...style }}
    className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-white hover:bg-[#F7F7FB]
      text-[#030229] rounded-[10px] text-xs font-bold shadow-2xs transition-all active:scale-[0.98]
      disabled:opacity-40 disabled:cursor-not-allowed border border-slate-200/90 ${className}`}
  >
    {icon && <span className="text-[#6E7191] shrink-0 flex items-center">{icon}</span>}
    <span className="text-[#030229] font-bold">{children}</span>
  </button>
);

// Status badge matching Base SaaS soft pill pills
export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const map: Record<string, string> = {
    'Active':            'bg-[#E7F6EC] text-[#2B9A58]',
    'Approved/Effective':'bg-[#E7F6EC] text-[#2B9A58]',
    'Completed':         'bg-[#E7F6EC] text-[#2B9A58]',
    'Printed':           'bg-[#E7F6EC] text-[#2B9A58]',
    'Pending Approval':  'bg-[#FFF4E5] text-[#D97706]',
    'In Review':         'bg-[#FFF4E5] text-[#D97706]',
    'Pending':           'bg-[#FFF4E5] text-[#D97706]',
    'In Progress':       'bg-[#EFEFFF] text-[#605BFF]',
    'Draft':             'bg-[#EEF4FF] text-[#3A7AFE]',
    'Damaged':           'bg-[#FDECEC] text-[#D11A2A]',
    'Cancelled':         'bg-[#FDECEC] text-[#D11A2A]',
    'Obsolete':          'bg-slate-100 text-[#6E7191]',
    'Inactive':          'bg-slate-100 text-[#6E7191]',
  };
  const cls = map[status] || 'bg-slate-100 text-[#6E7191]';
  return (
    <span className={`inline-flex items-center justify-center px-3 py-1 rounded-full text-[11px] font-bold ${cls}`}>
      {status}
    </span>
  );
};

// Modal wrapper (airy rounded-[20px] dialog)
export const Modal: React.FC<{ onClose: () => void; title: string; subtitle?: string; children: React.ReactNode; maxW?: string }> = ({
  onClose, title, subtitle, children, maxW = 'max-w-xl'
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4 overflow-y-auto">
    <div className={`bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] border border-slate-100 ${maxW} w-full my-6 overflow-hidden animate-in fade-in zoom-in-95 duration-150`}>
      <div className="flex items-center justify-between px-7 py-5 border-b border-slate-100">
        <div>
          <h3 className="font-extrabold text-lg text-[#030229] tracking-tight">{title}</h3>
          {subtitle && <p className="text-xs text-[#6E7191] mt-0.5 font-medium">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-[#FDECEC]/60 hover:bg-[#FDECEC] text-[#D11A2A] flex items-center justify-center transition"
          aria-label="Close modal"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="px-7 py-6">{children}</div>
    </div>
  </div>
);

// Right Slide-Over Drawer (matching Add Product.png / Add Customer.png)
export const Drawer: React.FC<{ onClose: () => void; title: string; subtitle?: string; children: React.ReactNode; widthClass?: string }> = ({
  onClose, title, subtitle, children, widthClass = 'max-w-md'
}) => (
  <div className="fixed inset-0 z-50 flex justify-end modal-backdrop">
    <div className={`bg-white w-full ${widthClass} h-full shadow-[-12px_0_40px_rgba(3,2,41,0.12)] flex flex-col overflow-hidden animate-in slide-in-from-right duration-200`}>
      <div className="flex items-center justify-between px-7 py-6 border-b border-slate-100 shrink-0">
        <div>
          <h3 className="font-extrabold text-lg text-[#030229] tracking-tight">{title}</h3>
          {subtitle && <p className="text-xs text-[#6E7191] mt-0.5 font-medium">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-[#FDECEC] hover:bg-rose-200 text-[#D11A2A] flex items-center justify-center transition"
          aria-label="Close drawer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-7 py-6">{children}</div>
    </div>
  </div>
);

// Form field
export const FormField: React.FC<{
  label: string; children: React.ReactNode; hint?: string; required?: boolean
}> = ({ label, children, hint, required }) => (
  <div>
    <label className="block text-xs font-bold text-[#030229] mb-2">
      {label} {required && <span className="text-rose-500 font-black">*</span>}
    </label>
    {children}
    {hint && <div className="text-[11px] text-[#6E7191] font-medium mt-1.5">{hint}</div>}
  </div>
);

// Soft filled Input (matching Add Product.png / Login.png)
export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({ className = '', ...rest }) => (
  <input
    {...rest}
    className={`w-full px-4 py-2.5 text-xs border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] font-medium
      focus:outline-none focus:ring-2 focus:ring-[#605BFF]/20 focus:border-[#605BFF] focus:bg-white
      transition placeholder:text-[#9CA3AF] font-sans ${className}`}
  />
);

// Soft filled Textarea
export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className = '', ...rest }) => (
  <textarea
    {...rest}
    className={`w-full px-4 py-2.5 text-xs border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] font-medium
      focus:outline-none focus:ring-2 focus:ring-[#605BFF]/20 focus:border-[#605BFF] focus:bg-white
      transition placeholder:text-[#9CA3AF] resize-none ${className}`}
  />
);

// Soft filled Select
export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className = '', ...rest }) => (
  <select
    {...rest}
    className={`w-full px-4 py-2.5 text-xs border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] font-semibold
      focus:outline-none focus:ring-2 focus:ring-[#605BFF]/20 focus:border-[#605BFF] focus:bg-white
      transition ${className}`}
  />
);
