import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  Building2,
  Save,
  Barcode,
  Printer,
  ShieldAlert,
  CheckCircle2,
  Calculator,
  Check,
  AlertCircle,
  RefreshCw,
  Sliders,
  FolderOpen,
  Copy,
  Layers,
  Sparkles,
  Zap,
  Eye,
  CheckCheck,
  X,
  Upload,
  Trash2,
  Image as ImageIcon
} from 'lucide-react';
import { PageHeader, Card, PrimaryBtn, SecondaryBtn, FormField, Input, Select, Modal } from '../components/ui';
import { generateCode128SvgBars } from '../utils/barcode';

// GS1 Mod-10 Check Digit Calculation Helper
export const calculateGs1Mod10 = (core17: string): number => {
  const clean = core17.replace(/\D/g, '');
  if (clean.length < 17) return 0;
  const digits = clean.slice(0, 17).split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    // GS1 SSCC weighting from right to left: position 16 has weight 3, 15 has 1, 14 has 3, etc.
    const weight = (16 - i) % 2 === 0 ? 3 : 1;
    sum += digits[i] * weight;
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
};

export const CompanySettingsPage: React.FC = () => {
  const { companySettings, updateCompanySettings, fetchCompanySettings, currentUser, currentOrganization } = useApp();
  const [activeSubTab, setActiveSubTab] = useState<'identity' | 'printer'>('identity');
  const [form, setForm] = useState({ ...companySettings });
  const [reasonModal, setReasonModal] = useState(false);
  const [reason, setReason] = useState('');
  const [saved, setSaved] = useState(false);
  const [copiedSSCC, setCopiedSSCC] = useState(false);

  // Printer Detection State (Live OS Spooler)
  const [isDetectingPrinters, setIsDetectingPrinters] = useState(false);
  const [printerDetectionNotice, setPrinterDetectionNotice] = useState<string | null>(null);
  const [detectedPrinters, setDetectedPrinters] = useState<Array<{ name: string; status: string; driver: string }>>([]);

  // Test Print Calibration Modal State
  const [showTestPrintModal, setShowTestPrintModal] = useState(false);
  const [isTestPrinting, setIsTestPrinting] = useState(false);
  const [testPrintSuccess, setTestPrintSuccess] = useState(false);

  // Interactive SSCC-18 Calculator State
  const [calcExt, setCalcExt] = useState(companySettings.extensionDigit || '1');
  const [calcPrefix, setCalcPrefix] = useState(companySettings.gs1CompanyPrefix || '');
  const [calcSerial, setCalcSerial] = useState(String(companySettings.nextSerialReference || '1'));
  const [calculatedSSCC, setCalculatedSSCC] = useState<string>('');
  const [calcDetails, setCalcDetails] = useState<{ core17: string; checkDigit: number; totalSum: number } | null>(null);

  // Interactive SSCC-18 Validator State
  const [valInput, setValInput] = useState('');
  const [valResult, setValResult] = useState<{
    valid: boolean;
    enteredCheck: number;
    expectedCheck: number;
    extDigit: string;
    prefix: string;
    serial: string;
  } | null>(null);

  const loadSystemPrinters = async (showNotice = false) => {
    setIsDetectingPrinters(true);
    if (showNotice) setPrinterDetectionNotice(null);
    try {
      const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
      const orgId = currentOrganization?.id || 'ORG-HARIHAR-265';
      const res = await fetch(`/api/company/settings.php?action=detect_printers&organization_id=${encodeURIComponent(orgId)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const json = await res.json();
        const list = Array.isArray(json.data) ? json.data : [];
        setDetectedPrinters(list);
        if (showNotice) {
          setPrinterDetectionNotice(
            list.length > 0
              ? `${list.length} installed printer(s) detected from system spooler.`
              : 'No local printers detected on this host. You can still use Browser Print Dialog.'
          );
          setTimeout(() => setPrinterDetectionNotice(null), 5000);
        }
      }
    } catch {
      if (showNotice) {
        setPrinterDetectionNotice('Unable to query OS printer spooler.');
        setTimeout(() => setPrinterDetectionNotice(null), 5000);
      }
    } finally {
      setIsDetectingPrinters(false);
    }
  };

  useEffect(() => {
    fetchCompanySettings();
    loadSystemPrinters(false);
  }, []);

  useEffect(() => {
    setForm({ ...companySettings });
    setCalcExt(companySettings.extensionDigit || '1');
    setCalcPrefix(companySettings.gs1CompanyPrefix || '');
    setCalcSerial(String(companySettings.nextSerialReference || '1'));
  }, [companySettings]);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoSaved, setLogoSaved] = useState(false);

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoError(null);
    setLogoSaved(false);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoError('Please select a valid image file (PNG, JPG, SVG, or WebP).');
      return;
    }
    if (file.size > 1024 * 1024) {
      setLogoError('Logo image must be under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (dataUrl) {
        setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
        await updateCompanySettings({ logoUrl: dataUrl }, 'Company logo uploaded/updated');
        setLogoSaved(true);
        setTimeout(() => setLogoSaved(false), 3500);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveLogo = async () => {
    setLogoError(null);
    setForm((prev) => ({ ...prev, logoUrl: '' }));
    await updateCompanySettings({ logoUrl: '' }, 'Company logo removed');
    setLogoSaved(true);
    setTimeout(() => setLogoSaved(false), 3500);
  };

  // Handle Save
  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setReasonModal(true);
  };

  const handleConfirm = () => {
    if (!reason.trim()) return;
    updateCompanySettings(form, reason);
    setReasonModal(false);
    setReason('');
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  // SSCC Calculator Action
  const handleRunCalculator = () => {
    const ext = calcExt.trim().slice(0, 1) || '0';
    const prefix = calcPrefix.trim().replace(/\D/g, '');
    const serialNum = parseInt(calcSerial.trim().replace(/\D/g, ''), 10) || 1;
    const serialLen = Math.max(1, 17 - 1 - prefix.length);
    const serialPadded = String(serialNum).padStart(serialLen, '0').slice(-serialLen);
    const core17 = `${ext}${prefix}${serialPadded}`;

    const digits = core17.split('').map(Number);
    let sum = 0;
    for (let i = 0; i < 17; i++) {
      const weight = (16 - i) % 2 === 0 ? 3 : 1;
      sum += digits[i] * weight;
    }
    const mod = sum % 10;
    const checkDigit = mod === 0 ? 0 : 10 - mod;
    const fullSSCC = `(00)${core17}${checkDigit}`;

    setCalculatedSSCC(fullSSCC);
    setCalcDetails({ core17, checkDigit, totalSum: sum });
  };

  // SSCC Validator Action
  const handleValidateSSCC = () => {
    const raw = valInput.trim().replace(/[()\s-]/g, '');
    if (raw.length !== 18) {
      setValResult(null);
      return;
    }

    const core17 = raw.slice(0, 17);
    const enteredCheck = parseInt(raw.slice(17, 18), 10);
    const expectedCheck = calculateGs1Mod10(core17);
    const isValid = enteredCheck === expectedCheck;

    const extDigit = core17.slice(0, 1);
    const prefix = core17.slice(1, 8); // typical 7-digit GS1 prefix
    const serial = core17.slice(8);

    setValResult({
      valid: isValid,
      enteredCheck,
      expectedCheck,
      extDigit,
      prefix,
      serial
    });
  };

  // Refresh Printers Action (Real OS Spooler)
  const handleRefreshPrinters = () => {
    loadSystemPrinters(true);
  };

  // Test Print Calibration Trigger
  const handleTriggerTestPrint = async () => {
    setIsTestPrinting(true);
    try {
      const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
      const orgId = currentOrganization?.id || 'ORG-HARIHAR-265';
      await fetch(`/api/company/settings.php?action=test_print&organization_id=${encodeURIComponent(orgId)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          printerName: form.printerName,
          dimension: form.defaultLabelDimension,
          labelMode: form.labelMode || 'full',
          printDensity: form.printDensity || 15,
          reason: 'Packaging line calibration test pattern'
        })
      });
      setTestPrintSuccess(true);
      setTimeout(() => setTestPrintSuccess(false), 4000);
    } catch {
      // fallback
    } finally {
      setIsTestPrinting(false);
    }
  };

  // Calculate live preview SSCC check digit
  const liveCore17 = `${form.extensionDigit || '1'}${form.gs1CompanyPrefix || '874544'}${String(form.nextSerialReference || 1).padStart(Math.max(1, 17 - 1 - (form.gs1CompanyPrefix || '874544').length), '0')}`;
  const liveCheckDigit = calculateGs1Mod10(liveCore17);
  const liveFullSSCC = `(00) ${form.extensionDigit || '1'} ${form.gs1CompanyPrefix || '874544'} ${String(form.nextSerialReference || 1).padStart(Math.max(1, 17 - 1 - (form.gs1CompanyPrefix || '874544').length), '0')} ${liveCheckDigit}`;

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title="Company Master & Printer Configuration"
        subtitle="Manage legal plant identity, certified GS1 serialization prefixes, thermal printer spoolers, and SSCC-18 calculation tools."
        badge={{ label: 'Admin Access', color: 'blue' }}
        action={
          <div className="flex items-center gap-2.5">
            {saved && (
              <div className="flex items-center gap-1.5 text-xs text-[#2B9A58] font-bold bg-[#E7F6EC] px-3.5 py-2 rounded-[10px] animate-in fade-in">
                <CheckCircle2 className="w-4 h-4" /> Saved &amp; Audited (21 CFR Part 11)
              </div>
            )}
            <PrimaryBtn type="button" onClick={handleSave} icon={<Save className="w-4 h-4" />}>
              Save Configuration
            </PrimaryBtn>
          </div>
        }
      />

      {/* 2-Subtab Pill Switcher */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex bg-[#F7F7F8] p-1 rounded-[12px] gap-1 shadow-[0_2px_10px_rgba(11,16,38,0.03)]">
          <button
            type="button"
            onClick={() => setActiveSubTab('identity')}
            className={`flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold rounded-[10px] transition ${
              activeSubTab === 'identity'
                ? 'bg-white text-[#030229] shadow-[0_4px_12px_rgba(11,16,38,0.06)]'
                : 'text-[#6E7191] hover:text-[#030229]'
            }`}
          >
            <Building2 className={`w-4 h-4 ${activeSubTab === 'identity' ? 'text-[#605BFF]' : ''}`} />
            Plant &amp; GS1 Identity
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('printer')}
            className={`flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold rounded-[10px] transition ${
              activeSubTab === 'printer'
                ? 'bg-white text-[#030229] shadow-[0_4px_12px_rgba(11,16,38,0.06)]'
                : 'text-[#6E7191] hover:text-[#030229]'
            }`}
          >
            <Printer className={`w-4 h-4 ${activeSubTab === 'printer' ? 'text-[#605BFF]' : ''}`} />
            Printer Settings &amp; Calibration
          </button>
        </div>

        <div className="text-[11.5px] font-mono text-[#6E7191] bg-white px-3.5 py-2 rounded-[10px] shadow-[0_4px_16px_rgba(11,16,38,0.03)]">
          Regulatory Standard: <span className="font-bold text-[#030229]">GS1 India / US FDA 21 CFR Part 11</span>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: PLANT & GS1 IDENTITY                                          */}
      {/* ==================================================================== */}
      {activeSubTab === 'identity' && (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Company Logo */}
          <Card>
            <div className="flex items-center justify-between mb-5 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#EFEFFF] flex items-center justify-center text-[#605BFF]">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-[15px] text-[#030229]">Company Logo (appears on printed labels)</div>
                  <div className="text-[12px] text-[#6E7191]">Stored in the database and printed automatically on all serialized drum labels</div>
                </div>
              </div>
            </div>

            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleLogoFileChange}
              className="hidden"
            />

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              {/* Preview Box */}
              <div className="w-48 h-24 rounded-[14px] bg-[#F7F7FB] border border-dashed border-slate-200 flex items-center justify-center p-2.5 overflow-hidden shrink-0">
                {form.logoUrl ? (
                  <img
                    src={form.logoUrl}
                    alt="Company Logo Preview"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="text-center text-[#9CA3AF] text-[11px] flex flex-col items-center gap-1">
                    <ImageIcon className="w-5 h-5 text-[#9CA3AF]" />
                    <span>No Logo Uploaded</span>
                  </div>
                )}
              </div>

              {/* Specifications & Action Buttons */}
              <div className="space-y-3">
                <div className="text-[12.5px] text-[#6E7191] space-y-0.5">
                  <div>Recommended: <strong className="text-[#030229]">PNG with transparent background</strong></div>
                  <div>Max display size on label: <strong className="text-[#030229]">20mm wide</strong></div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <PrimaryBtn
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    icon={<Upload className="w-3.5 h-3.5" />}
                  >
                    Upload Logo
                  </PrimaryBtn>
                  {form.logoUrl && (
                    <>
                      <SecondaryBtn
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        icon={<RefreshCw className="w-3.5 h-3.5 text-[#605BFF]" />}
                      >
                        Change
                      </SecondaryBtn>
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="px-4 py-2.5 rounded-[10px] bg-[#FDECEC] hover:bg-[#D11A2A] text-[#D11A2A] hover:text-white text-[13px] font-semibold flex items-center gap-1.5 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </>
                  )}
                </div>

                {logoSaved ? (
                  <div className="text-xs text-[#2B9A58] font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Logo saved to database and active on all labels!</span>
                  </div>
                ) : (
                  <div className="text-[11.5px] text-[#9CA3AF] flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Logo is stored in the database and prints on all labels automatically.</span>
                  </div>
                )}

                {logoError && (
                  <div className="text-xs text-[#D11A2A] font-semibold">{logoError}</div>
                )}
              </div>
            </div>
          </Card>

          {/* Plant Legal Identity */}
          <Card>
            <div className="flex items-center gap-3 mb-5 pb-3.5 border-b border-slate-100">
              <div className="w-10 h-10 rounded-full bg-[#EEF4FF] flex items-center justify-center text-[#3A7AFE]">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-[15px] text-[#030229]">Manufacturing Plant Identity</div>
                <div className="text-[12px] text-[#6E7191]">Legal manufacturing entity details printed on certified pharmaceutical drum labels</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField label="Company Legal Name" required>
                <Input
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  required
                />
              </FormField>

              <FormField label="Drug Mfg License No." required hint="Form 25 / Form 28 Drug Controller Filing">
                <Input
                  className="font-mono font-semibold"
                  value={form.mfgLicenseNumber}
                  onChange={(e) => setForm({ ...form, mfgLicenseNumber: e.target.value })}
                  required
                />
              </FormField>

              <FormField label="GSTIN / VAT Number" required>
                <Input
                  className="font-mono"
                  value={form.gstNumber}
                  onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                  required
                />
              </FormField>

              <FormField label="Regulatory Contact Email" required>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </FormField>

              <FormField label="Contact Telephone">
                <Input
                  value={form.contactNumber || ''}
                  onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                  placeholder="+91 2646 220000"
                />
              </FormField>

              <FormField label="Plant Facility Physical Address" required>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  required
                />
              </FormField>
            </div>
          </Card>

          {/* GS1 SSCC Serialization Engine */}
          <Card>
            <div className="flex items-center justify-between mb-5 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#EFEFFF] flex items-center justify-center text-[#605BFF]">
                  <Barcode className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-[15px] text-[#030229]">GS1 SSCC-18 Serialization Engine</div>
                  <div className="text-[12px] text-[#6E7191]">Global Serial Shipping Container Code with Mod-10 algorithm</div>
                </div>
              </div>
              <span className="text-[11px] font-mono font-bold bg-[#EFEFFF] text-[#605BFF] px-3 py-1 rounded-full">
                AI (00) · 18 DIGITS
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <FormField label="GS1 Company Prefix (6-10 digits)" hint="Issued by GS1 National Authority" required>
                <Input
                  className="font-mono font-bold"
                  value={form.gs1CompanyPrefix}
                  onChange={(e) => setForm({ ...form, gs1CompanyPrefix: e.target.value.replace(/\D/g, '') })}
                  required
                />
              </FormField>

              <FormField label="Extension Digit (0-9)" hint="Logistics container type indicator" required>
                <Input
                  className="font-mono font-bold"
                  maxLength={1}
                  value={form.extensionDigit}
                  onChange={(e) => setForm({ ...form, extensionDigit: e.target.value.replace(/\D/g, '').slice(0, 1) })}
                  required
                />
              </FormField>

              <FormField label="Next Serial Reference Counter" hint="Auto-incremented on each drum printed">
                <Input
                  type="number"
                  className="font-mono font-bold text-[#605BFF]"
                  value={form.nextSerialReference}
                  onChange={(e) => setForm({ ...form, nextSerialReference: parseInt(e.target.value, 10) || 1 })}
                  required
                />
              </FormField>
            </div>

            {/* Live SSCC Preview */}
            <div className="mt-5 p-5 bg-[#030229] rounded-[16px] font-mono text-center shadow-[0_12px_30px_rgba(3,2,41,0.12)] text-white">
              <div className="text-white/55 text-[10.5px] font-bold uppercase tracking-widest mb-1.5 flex items-center justify-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#FFD66B]" />
                Live Generated SSCC-18 Preview (Next Packaging Label)
              </div>
              <div className="text-xl sm:text-2xl font-black tracking-widest text-[#2B9A58]">
                {liveFullSSCC}
              </div>
              <div className="text-[11.5px] text-white/75 font-sans mt-2 flex flex-wrap items-center justify-center gap-3">
                <span>Ext: <strong className="text-white">{form.extensionDigit || '1'}</strong></span>
                <span>•</span>
                <span>Prefix: <strong className="text-white">{form.gs1CompanyPrefix || '874544'}</strong></span>
                <span>•</span>
                <span>Serial: <strong className="text-white">{String(form.nextSerialReference || 1).padStart(Math.max(1, 17 - 1 - (form.gs1CompanyPrefix || '874544').length), '0')}</strong></span>
                <span>•</span>
                <span>Mod-10 Check: <strong className="text-[#FFD66B]">{liveCheckDigit}</strong></span>
              </div>
            </div>
          </Card>

          {/* Interactive SSCC-18 Calculator & Validator */}
          <Card>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5 flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#605BFF] text-white flex items-center justify-center">
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[15px] text-[#030229]">Interactive SSCC-18 Calculator &amp; Validator Tool</h3>
                  <p className="text-[12px] text-[#6E7191]">Verify check digits and test GS1 serialization strings interactively.</p>
                </div>
              </div>
              <span className="text-[10.5px] font-mono font-bold bg-[#EFEFFF] text-[#605BFF] px-3 py-1 rounded-full">
                STANDALONE VERIFIER
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column: Calculator */}
              <div className="p-5 bg-[#F7F7FB] rounded-[16px] space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                  <span className="text-[13px] font-bold text-[#030229] flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[#605BFF]" /> SSCC-18 Calculator
                  </span>
                  <span className="text-[11px] text-[#6E7191]">Generates 18th Mod-10 digit</span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-[#6E7191] block mb-1.5">Ext (1 dig)</label>
                    <input
                      type="text"
                      maxLength={1}
                      value={calcExt}
                      onChange={(e) => setCalcExt(e.target.value.replace(/\D/g, '').slice(0, 1))}
                      className="w-full px-3 py-2 font-mono font-bold text-xs bg-white rounded-[10px] text-center text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[#6E7191] block mb-1.5">GS1 Prefix</label>
                    <input
                      type="text"
                      value={calcPrefix}
                      onChange={(e) => setCalcPrefix(e.target.value.replace(/\D/g, ''))}
                      className="w-full px-3 py-2 font-mono font-bold text-xs bg-white rounded-[10px] text-center text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[#6E7191] block mb-1.5">Serial Ref</label>
                    <input
                      type="text"
                      value={calcSerial}
                      onChange={(e) => setCalcSerial(e.target.value.replace(/\D/g, ''))}
                      className="w-full px-3 py-2 font-mono font-bold text-xs bg-white rounded-[10px] text-center text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRunCalculator}
                  className="w-full py-2.5 bg-[#605BFF] hover:bg-[#4B45E5] text-white rounded-[10px] text-xs font-semibold transition flex items-center justify-center gap-2"
                >
                  <Calculator className="w-3.5 h-3.5" /> Calculate SSCC-18
                </button>

                {calculatedSSCC && (
                  <div className="p-4 bg-[#030229] rounded-[12px] text-white text-center font-mono animate-in fade-in">
                    <div className="text-[10px] text-white/55 uppercase tracking-widest mb-1">Calculated SSCC</div>
                    <div className="text-base font-black text-[#2B9A58] tracking-wider">
                      {calculatedSSCC}
                    </div>
                    {calcDetails && (
                      <div className="text-[10.5px] text-white/65 mt-1 font-sans">
                        Core 17: <span className="font-mono text-white">{calcDetails.core17}</span> · Sum: <span className="font-mono text-white">{calcDetails.totalSum}</span> · Mod-10: <span className="font-mono font-bold text-[#FFD66B]">{calcDetails.checkDigit}</span>
                      </div>
                    )}
                    <div className="flex gap-2 justify-center mt-2.5 pt-2.5 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(calculatedSSCC.replace(/[()]/g, ''));
                          setCopiedSSCC(true);
                          setTimeout(() => setCopiedSSCC(false), 2000);
                        }}
                        className="px-3 py-1 bg-white/10 hover:bg-white/20 rounded-[8px] text-[11px] font-bold flex items-center gap-1 transition"
                      >
                        {copiedSSCC ? <CheckCheck className="w-3 h-3 text-[#2B9A58]" /> : <Copy className="w-3 h-3" />}
                        {copiedSSCC ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setForm({
                            ...form,
                            extensionDigit: calcExt,
                            gs1CompanyPrefix: calcPrefix,
                            nextSerialReference: parseInt(calcSerial, 10) || 1
                          });
                        }}
                        className="px-3 py-1 bg-[#2B9A58]/25 hover:bg-[#2B9A58]/40 text-[#E7F6EC] rounded-[8px] text-[11px] font-bold flex items-center gap-1 transition"
                      >
                        Apply to Settings
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Validator */}
              <div className="p-5 bg-[#F7F7FB] rounded-[16px] space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                  <span className="text-[13px] font-bold text-[#030229] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#605BFF]" /> SSCC-18 Validator
                  </span>
                  <span className="text-[11px] text-[#6E7191]">Verifies check digit integrity</span>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[#6E7191] block mb-1.5">
                    Paste or Enter 18-Digit SSCC:
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 187454400000000185 or (00)1874544..."
                    value={valInput}
                    onChange={(e) => setValInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 font-mono text-xs bg-white rounded-[10px] text-[#030229] border border-transparent focus:outline-none focus:border-[#605BFF]/40"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleValidateSSCC}
                  disabled={valInput.trim().replace(/\D/g, '').length !== 18}
                  className="w-full py-2.5 bg-[#030229] hover:bg-[#171645] text-white rounded-[10px] text-xs font-semibold transition disabled:opacity-45 flex items-center justify-center gap-2"
                >
                  <Check className="w-3.5 h-3.5" /> Validate 18-Digit SSCC
                </button>

                {valResult && (
                  <div
                    className={`p-3.5 rounded-[12px] text-xs font-medium animate-in fade-in ${
                      valResult.valid
                        ? 'bg-[#E7F6EC] text-[#2B9A58]'
                        : 'bg-[#FDECEC] text-[#D11A2A]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold mb-1">
                      {valResult.valid ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>VALID GS1 SSCC-18 Code</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-4 h-4" />
                          <span>INVALID Check Digit!</span>
                        </>
                      )}
                    </div>
                    <div className="space-y-0.5 text-[11px] font-mono text-[#030229]">
                      <div>Ext Digit: <strong>{valResult.extDigit}</strong> | Prefix: <strong>{valResult.prefix}</strong></div>
                      <div>Serial: <strong>{valResult.serial}</strong></div>
                      <div>
                        Entered Check: <strong>{valResult.enteredCheck}</strong> · Expected Check: <strong>{valResult.expectedCheck}</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </Card>

          <div className="flex justify-end">
            <PrimaryBtn type="submit" icon={<Save className="w-4 h-4" />}>
              Save Company &amp; GS1 Settings
            </PrimaryBtn>
          </div>
        </form>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: PRINTER SETTINGS & CALIBRATION                                */}
      {/* ==================================================================== */}
      {activeSubTab === 'printer' && (
        <form onSubmit={handleSave} className="space-y-6">
          <Card>
            <div className="flex items-center justify-between mb-5 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#E7F6EC] flex items-center justify-center text-[#2B9A58]">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-[15px] text-[#030229]">Packaging Line Thermal Printer Configuration</div>
                  <div className="text-[12px] text-[#6E7191]">High-speed industrial thermal transfer printer connection &amp; media presets</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <SecondaryBtn
                  type="button"
                  onClick={handleRefreshPrinters}
                  disabled={isDetectingPrinters}
                  icon={<RefreshCw className={`w-3.5 h-3.5 ${isDetectingPrinters ? 'animate-spin text-[#605BFF]' : 'text-[#605BFF]'}`} />}
                >
                  {isDetectingPrinters ? 'Scanning...' : 'Refresh Printers'}
                </SecondaryBtn>
              </div>
            </div>

            {printerDetectionNotice && (
              <div className="mb-5 p-3.5 rounded-[12px] bg-[#E7F6EC] text-[#2B9A58] text-xs font-semibold flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{printerDetectionNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField label="Default Packaging Line Printer" required>
                <Select
                  value={form.printerName}
                  onChange={(e) => setForm({ ...form, printerName: e.target.value })}
                >
                  <option value="">-- Select Installed Printer --</option>
                  {form.printerName && !detectedPrinters.some((p) => p.name === form.printerName) && (
                    <option value={form.printerName}>{form.printerName} (Saved)</option>
                  )}
                  {detectedPrinters.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}{p.status ? ` (${p.status})` : ''}
                    </option>
                  ))}
                  {!detectedPrinters.some((p) => p.name === 'Browser Print Dialog') && (
                    <option value="Browser Print Dialog">Browser Print Dialog (Default Spooler)</option>
                  )}
                </Select>
              </FormField>

              <FormField label="Default Label Stock Dimension" required>
                <Select
                  value={form.defaultLabelDimension}
                  onChange={(e) => setForm({ ...form, defaultLabelDimension: e.target.value as any })}
                >
                  <option value="4x6">4 × 6 inches (101.6 × 152.4 mm) - Standard API Drum</option>
                  <option value="6x4">6 × 4 inches (152.4 × 101.6 mm) - Wide Shipper Carton</option>
                  <option value="4x4">4 × 4 inches (101.6 × 101.6 mm) - Square API Pail</option>
                  <option value="3x2">3 × 2 inches (76.2 × 50.8 mm) - Small Quality Container</option>
                </Select>
              </FormField>

              <FormField label="Label Stock Mode" hint="Full prints entire layout; Preprinted prints only variable data">
                <Select
                  value={form.labelMode || 'full'}
                  onChange={(e) => setForm({ ...form, labelMode: e.target.value as any })}
                >
                  <option value="full">Full Label (Prints header, company branding, table &amp; SSCC barcode)</option>
                  <option value="preprinted">Pre-Printed Stock (Suppresses header bar; prints variable data only)</option>
                </Select>
              </FormField>

              <FormField label="Print Technology">
                <Select
                  value={form.printMethod || 'thermal_transfer'}
                  onChange={(e) => setForm({ ...form, printMethod: e.target.value as any })}
                >
                  <option value="thermal_transfer">Thermal Transfer (Resin Ribbon - Chemical &amp; Scratch Resistant)</option>
                  <option value="direct_thermal">Direct Thermal (Heat Sensitive Label Stock)</option>
                </Select>
              </FormField>

              <FormField label={`Print Darkness / Density: ${form.printDensity || 15} (1-30)`} hint="Higher value increases thermal element burn intensity">
                <input
                  type="range"
                  min="1"
                  max="30"
                  value={form.printDensity || 15}
                  onChange={(e) => setForm({ ...form, printDensity: parseInt(e.target.value, 10) || 15 })}
                  className="w-full h-2 bg-[#F7F7F8] rounded-lg appearance-none cursor-pointer accent-[#605BFF] mt-2"
                />
              </FormField>

              <FormField label={`Print Speed: ${form.printSpeed || 6} IPS`} hint="Standard industrial range: 2 to 12 inches per second">
                <input
                  type="range"
                  min="2"
                  max="12"
                  value={form.printSpeed || 6}
                  onChange={(e) => setForm({ ...form, printSpeed: parseInt(e.target.value, 10) || 6 })}
                  className="w-full h-2 bg-[#F7F7F8] rounded-lg appearance-none cursor-pointer accent-[#605BFF] mt-2"
                />
              </FormField>

              <div className="md:col-span-2">
                <FormField label="Default Output Archive Folder Path" hint="Directory where generated PDF copies and print logs are archived">
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 text-[#9CA3AF]">
                      <FolderOpen className="w-4 h-4" />
                    </div>
                    <Input
                      className="pl-10 font-mono text-xs"
                      value={form.outputFolderPath || 'C:\\PharmaLabel\\PrintedLabels'}
                      onChange={(e) => setForm({ ...form, outputFolderPath: e.target.value })}
                    />
                  </div>
                </FormField>
              </div>
            </div>

            {/* Test Print Calibration Card */}
            <div className="mt-6 p-4 rounded-[14px] bg-[#EFEFFF] flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <div className="text-[13.5px] font-bold text-[#030229] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#605BFF]" />
                  Thermal Printer Calibration &amp; Alignment Test
                </div>
                <div className="text-[12px] text-[#6E7191] mt-0.5">
                  Spools a verified calibration test label with ruler grids, high-contrast burn bars, and sample GS1 SSCC barcode.
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {testPrintSuccess && (
                  <span className="text-[11px] font-bold text-[#2B9A58] bg-[#E7F6EC] px-3 py-1.5 rounded-[8px] flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> Spooled &amp; Audited
                  </span>
                )}
                <PrimaryBtn
                  type="button"
                  onClick={() => setShowTestPrintModal(true)}
                  icon={<Eye className="w-3.5 h-3.5" />}
                >
                  Preview &amp; Test Print
                </PrimaryBtn>
              </div>
            </div>
          </Card>

          <div className="flex justify-end">
            <PrimaryBtn type="submit" icon={<Save className="w-4 h-4" />}>
              Save Printer Configuration
            </PrimaryBtn>
          </div>
        </form>
      )}

      {/* ==================================================================== */}
      {/* CALIBRATION TEST PRINT MODAL                                         */}
      {/* ==================================================================== */}
      {showTestPrintModal && (
        <Modal
          onClose={() => setShowTestPrintModal(false)}
          title="Thermal Printer Calibration Test Label"
          subtitle={`Target: ${form.printerName} · Media: ${form.defaultLabelDimension} · Mode: ${form.labelMode || 'full'}`}
          maxW="max-w-2xl"
        >
          <div className="space-y-4">
            {/* Visual Printable Calibration Label (Dynamic Dimension Scaling) */}
            {(() => {
              const dim = form.defaultLabelDimension || '4x6';
              const dimMap: Record<string, { boxClass: string; mmLabel: string; barcodeW: number; barcodeH: number; isCompact: boolean }> = {
                '4x6': { boxClass: 'w-[340px] min-h-[460px] p-6', mmLabel: '101.6 × 152.4 mm', barcodeW: 280, barcodeH: 44, isCompact: false },
                '6x4': { boxClass: 'w-[490px] min-h-[320px] p-5', mmLabel: '152.4 × 101.6 mm', barcodeW: 360, barcodeH: 38, isCompact: false },
                '4x4': { boxClass: 'w-[360px] min-h-[360px] p-5', mmLabel: '101.6 × 101.6 mm', barcodeW: 270, barcodeH: 38, isCompact: false },
                '3x2': { boxClass: 'w-[285px] min-h-[195px] p-3', mmLabel: '76.2 × 50.8 mm', barcodeW: 210, barcodeH: 26, isCompact: true }
              };
              const cfg = dimMap[dim] || dimMap['4x6'];
              const isPreprinted = form.labelMode === 'preprinted';

              return (
                <div className="overflow-x-auto py-1">
                  <div
                    id="calibration-printable-area"
                    data-dimension={dim}
                    className={`${cfg.boxClass} bg-white rounded-xl border-2 border-dashed border-slate-400 font-mono text-slate-900 mx-auto shadow-md flex flex-col justify-between transition-all duration-200`}
                  >
                    <div>
                      {/* Calibration Header */}
                      <div className={`pb-2 mb-2.5 text-center ${isPreprinted ? 'border-b border-dashed border-slate-300' : 'border-b-2 border-black'}`}>
                        <div className={`${cfg.isCompact ? 'text-[10px]' : 'text-xs'} font-black tracking-wider uppercase`}>
                          {isPreprinted ? '[PRE-PRINTED STOCK · VARIABLE DATA]' : `${form.companyName ? form.companyName.toUpperCase() : 'PHARMALABEL PRO'} — CALIBRATION SAMPLE`}
                        </div>
                        <div className="text-[9px] text-slate-600">
                          {dim.toUpperCase()} ({cfg.mmLabel}) · DENSITY {form.printDensity || 15} · SPEED {form.printSpeed || 6} IPS
                        </div>
                      </div>

                      {/* High Contrast Burn Bars */}
                      {!isPreprinted && (
                        <div className="space-y-1 mb-2.5">
                          <div className={`${cfg.isCompact ? 'h-2' : 'h-3'} bg-black w-full`} />
                          <div className="h-1.5 bg-black w-full" />
                          {!cfg.isCompact && <div className="h-1 bg-black w-full" />}
                          {!cfg.isCompact && <div className="h-0.5 bg-black w-full" />}
                        </div>
                      )}

                      {/* Sample GS1 SSCC-18 Real Code-128 Barcode */}
                      {(() => {
                        const ext = (form.extensionDigit || '1').slice(0, 1);
                        const pfx = (form.gs1CompanyPrefix || '').replace(/\D/g, '') || '0000000';
                        const serialLen = Math.max(1, 17 - 1 - pfx.length);
                        const serialStr = String(form.nextSerialReference || 1).padStart(serialLen, '0').slice(-serialLen);
                        const core17 = `${ext}${pfx}${serialStr}`;
                        const chk = calculateGs1Mod10(core17);
                        const sscc18 = `${core17}${chk}`;
                        const bars = generateCode128SvgBars(sscc18);
                        return (
                          <div className={`border border-black ${cfg.isCompact ? 'p-1.5 mb-2' : 'p-2 mb-3'} rounded text-center`}>
                            <div className={`${cfg.isCompact ? 'text-[8px]' : 'text-[10px]'} font-bold text-slate-600`}>GS1 SSCC LOGISTICS CONTAINER CODE</div>
                            <div className={`${cfg.isCompact ? 'text-[11px]' : 'text-sm'} font-black tracking-widest text-black my-0.5 font-mono`}>
                              (00) {ext} {pfx} {serialStr} {chk}
                            </div>
                            <div className="my-1 flex justify-center overflow-hidden">
                              <svg width={cfg.barcodeW} height={cfg.barcodeH} viewBox={`0 0 ${bars.length} ${cfg.barcodeH}`} preserveAspectRatio="none">
                                {bars.split('').map((bit, idx) => (
                                  bit === '1' ? <rect key={idx} x={idx} y={0} width={1} height={cfg.barcodeH} fill="#000000" /> : null
                                ))}
                              </svg>
                            </div>
                            <div className="text-[8px] text-slate-600 truncate">
                              GS1-128 MOD-10 · {form.printerName || 'Default System Spooler'} ({dim})
                            </div>
                          </div>
                        );
                      })()}

                      {/* Resolution Sharpness Test */}
                      <div className="border-t border-black pt-1.5 text-left space-y-0.5">
                        <div className={`${cfg.isCompact ? 'text-[10px]' : 'text-[12px]'} font-bold`}>12pt: ABCDEFGHIJKLMNOPQRSTUVWXYZ 1234567890</div>
                        <div className={`${cfg.isCompact ? 'text-[8px]' : 'text-[10px]'}`}>10pt: Batch Number: TEST-CALIB-01 · Tare: 2.200 KG</div>
                        {!cfg.isCompact && (
                          <>
                            <div className="text-[8px] text-slate-700">8pt: Resolution & Barcode Alignment Verification · Storage: 15°C - 25°C</div>
                            <div className="text-[6px] text-slate-500">6pt: Micro-text compliance inspection line — US FDA 21 CFR Part 11 Electronic Records Validation</div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Ruler Crosshairs */}
                    <div className="mt-2.5 pt-1.5 border-t border-slate-300 flex justify-between text-[8px] text-slate-500">
                      <span>+ TOP-LEFT (0,0)</span>
                      <span>CENTER ALIGNED</span>
                      <span>BOTTOM-RIGHT ({cfg.mmLabel}) +</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <span className="text-xs text-[#6E7191]">
                Prints sample calibration page to physical printer via browser spooler.
              </span>
              <div className="flex gap-2.5">
                <SecondaryBtn onClick={() => setShowTestPrintModal(false)}>
                  Close
                </SecondaryBtn>
                <PrimaryBtn
                  onClick={() => {
                    handleTriggerTestPrint();
                    window.print();
                  }}
                  disabled={isTestPrinting}
                  icon={<Printer className="w-4 h-4" />}
                >
                  {isTestPrinting ? 'Spooled...' : 'Print Calibration Page'}
                </PrimaryBtn>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* 21 CFR PART 11 REASON MODAL                                          */}
      {/* ==================================================================== */}
      {reasonModal && (
        <Modal
          onClose={() => setReasonModal(false)}
          title="Audit Compliance — Change Reason Required"
          subtitle="All company identity and printer settings changes require a documented justification (21 CFR Part 11)"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 bg-[#FFF8E7] rounded-[12px] text-[12.5px] text-[#030229]">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-[#D97706]" />
              <p>
                This action modifies plant serialization parameters or industrial printer configurations. It will be recorded permanently in the immutable audit trail with your identity (<strong>{currentUser.name}</strong>), workstation IP, and old/new values.
              </p>
            </div>

            <FormField label="Mandatory Reason for Change" required>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Annual calibration of Zebra ZT411 thermal head or updated GS1 Company Prefix certificate for FY 2026-27"
                className="w-full px-4 py-2.5 text-[13px] border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#605BFF]/40 focus:ring-2 focus:ring-[#605BFF]/15 resize-none transition"
                required
              />
            </FormField>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <SecondaryBtn onClick={() => setReasonModal(false)}>
                Cancel
              </SecondaryBtn>
              <PrimaryBtn
                type="button"
                onClick={handleConfirm}
                disabled={!reason.trim()}
                icon={<CheckCircle2 className="w-4 h-4" />}
              >
                Commit to Audit Trail
              </PrimaryBtn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
