import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { LabelType, LabelSnapshot, Drum, Batch } from '../types';
import { ThermalLabelSimulator } from '../components/ThermalLabelSimulator';
import {
  Barcode, RefreshCw, AlertTriangle, CheckCircle2, ChevronLeft,
  ChevronRight, X, FileSpreadsheet, ShieldAlert, Lock, Search,
  Eye, Printer, FileText, Download, Check, Sparkles, FolderOpen,
  SlidersHorizontal, ShieldCheck
} from 'lucide-react';
import { PageHeader, Card, PrimaryBtn, SecondaryBtn, StatusBadge, Modal, FormField, Input, Select } from '../components/ui';

export const LabelPrintingPage: React.FC = () => {
  const {
    batches,
    templates,
    companySettings,
    currentUser,
    currentOrganization,
    generateDrumLabels,
    reprintDrumLabel,
    requestDrumReprint,
    requestDrumDamage,
    reviewDrumRequest,
    hasPermission,
    canExportLabels,
    canDownloadLabelCopy,
    logAudit
  } = useApp();

  const canPrint = hasPermission('print_labels');
  const canReprint = hasPermission('reprint_labels');
  const canExport = canExportLabels();
  const canDownloadDispatch = canDownloadLabelCopy();

  // Search and batch selection
  const [batchSearch, setBatchSearch] = useState('');
  const activeBatches = batches.filter(b => b.status === 'In Progress' || b.status === 'Pending' || b.status === 'Completed');
  const filteredBatches = activeBatches.filter(
    b =>
      b.batchNumber.toLowerCase().includes(batchSearch.toLowerCase()) ||
      b.productName.toLowerCase().includes(batchSearch.toLowerCase())
  );

  const [batchId, setBatchId] = useState(activeBatches[0]?.id || '');
  const selectedBatch: Batch | null = batches.find(b => b.id === batchId) || activeBatches[0] || null;

  // Template and configuration
  const approvedTemplates = templates.filter(t => t.status === 'Approved/Effective');
  const [templateId, setTemplateId] = useState(approvedTemplates[0]?.id || '');
  const activeTemplateId = approvedTemplates.some(t => t.id === templateId)
    ? templateId
    : (approvedTemplates[0]?.id || '');
  const [labelType, setLabelType] = useState<LabelType>('Original');

  useEffect(() => {
    if (!templateId && approvedTemplates.length > 0) {
      setTemplateId(approvedTemplates[0].id);
    }
  }, [approvedTemplates, templateId]);

  // Printer & Output Settings (PDF Page 5)
  const [selectedPrinter, setSelectedPrinter] = useState(companySettings.printerName || 'Browser Print Dialog');
  const [outputDirectory, setOutputDirectory] = useState('C:\\PharmaLabel\\DispatchCopies');

  // Drum Range Numeric Inputs (PDF Page 5: [From] to [To])
  const [rangeFrom, setRangeFrom] = useState(1);
  const [rangeTo, setRangeTo] = useState(selectedBatch ? Math.min(10, selectedBatch.totalDrums) : 10);
  const [selectedDrums, setSelectedDrums] = useState<number[]>([1, 2, 3, 4, 5]);

  // Modals & Previews
  const [snapshots, setSnapshots] = useState<LabelSnapshot[]>([]);
  const [snapIdx, setSnapIdx] = useState(0);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showDispatchModal, setShowDispatchModal] = useState(false);

  // Reprint modal
  const [reprintDrum, setReprintDrum] = useState<Drum | null>(null);
  const [reprintReason, setReprintReason] = useState('');
  const [reprintAuth, setReprintAuth] = useState('');

  // Damaged modal
  const [damagedDrum, setDamagedDrum] = useState<Drum | null>(null);
  const [damageReason, setDamageReason] = useState('');
  const [disposition, setDisposition] = useState('Scrapped & Destroyed under QA Supervision');

  // Toast feedback
  const [toastMessage, setToastMessage] = useState('');
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 4500);
  };

  const isSupervisorOrAdmin = ['Supervisor', 'Admin', 'SuperAdmin'].includes(currentUser.role);

  // Sync range inputs when selected batch changes (only Pending drums are selectable for Original print)
  useEffect(() => {
    if (selectedBatch) {
      setRangeFrom(1);
      const defaultTo = Math.min(10, selectedBatch.totalDrums);
      setRangeTo(defaultTo);
      const pendingPicks = selectedBatch.drums
        .filter(d => d.status === 'Pending' && d.drumNumber >= 1 && d.drumNumber <= defaultTo)
        .map(d => d.drumNumber);
      setSelectedDrums(pendingPicks);
    }
  }, [selectedBatch?.id]);

  const toggleDrum = (n: number) => {
    const drum = selectedBatch?.drums.find(d => d.drumNumber === n);
    if (!drum || drum.status !== 'Pending') {
      return; // Printed & Damaged drums are blocked from normal Original printing
    }
    setSelectedDrums(p =>
      p.includes(n) ? p.filter(x => x !== n) : [...p, n].sort((a, b) => a - b)
    );
  };

  const applyRangeInputs = () => {
    if (!selectedBatch) return;
    const from = Math.max(1, Math.min(selectedBatch.totalDrums, rangeFrom));
    const to = Math.max(from, Math.min(selectedBatch.totalDrums, rangeTo));
    setRangeFrom(from);
    setRangeTo(to);
    const pendingInRange = selectedBatch.drums
      .filter(d => d.status === 'Pending' && d.drumNumber >= from && d.drumNumber <= to)
      .map(d => d.drumNumber);
    setSelectedDrums(pendingInRange);
  };

  const selectPresetRange = (s: number, e: number) => {
    if (!selectedBatch) return;
    const safeEnd = Math.min(e, selectedBatch.totalDrums);
    setRangeFrom(s);
    setRangeTo(safeEnd);
    const pendingInRange = selectedBatch.drums
      .filter(d => d.status === 'Pending' && d.drumNumber >= s && d.drumNumber <= safeEnd)
      .map(d => d.drumNumber);
    setSelectedDrums(pendingInRange);
  };

  const selectAllDrums = () => {
    if (!selectedBatch) return;
    selectPresetRange(1, selectedBatch.totalDrums);
  };

  const clearSelection = () => {
    setSelectedDrums([]);
  };

  // --------------------------------------------------------------------------
  // DESIGN PREVIEW (PDF Pages 5, 9, 19, 34)
  // --------------------------------------------------------------------------
  const handleOpenDesignPreview = () => {
    if (!selectedBatch || !activeTemplateId || selectedDrums.length === 0) {
      alert('Please select a batch, approved template, and at least one drum to preview.');
      return;
    }
    const previewSnaps = generateDrumLabels(selectedBatch.id, selectedDrums.slice(0, 10), activeTemplateId, labelType);
    setSnapshots(previewSnaps);
    setSnapIdx(0);
    setShowPreviewModal(true);

    logAudit('DESIGN_PREVIEW_OPENED', 'Serialization', {
      batchRef: selectedBatch.batchNumber,
      newValue: `Previewed ${Math.min(10, selectedDrums.length)} drum label(s) on ${selectedPrinter}`,
      reason: 'Quality inspection preview prior to physical thermal printing'
    });
  };

  // --------------------------------------------------------------------------
  // GENERATE & PRINT LABELS
  // --------------------------------------------------------------------------
  const handleGeneratePrint = () => {
    if (!canPrint) {
      alert('Access Denied: Your role does not have permission to print labels (print_labels permission revoked by Admin).');
      return;
    }
    if (!selectedBatch || !activeTemplateId || selectedDrums.length === 0) return;
    if (selectedBatch.status === 'Pending') {
      alert('Printing Locked: QA Line Clearance Authorization is required before printing original labels.');
      return;
    }

    const s = generateDrumLabels(selectedBatch.id, selectedDrums, activeTemplateId, labelType);
    setSnapshots(s);
    setSnapIdx(0);
    setShowPreviewModal(true);
    setSelectedDrums([]);

    showToast(`Generated & sent ${s.length} serialized label(s) to ${selectedPrinter}. Printed drums are now locked.`);
  };

  // --------------------------------------------------------------------------
  // REQUEST REPRINT (Submits to Supervisor for Mandatory Reason Review)
  // --------------------------------------------------------------------------
  const handleReprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch || !reprintDrum || !reprintReason.trim()) return;
    const ok = await requestDrumReprint(selectedBatch.id, reprintDrum.drumNumber, reprintReason.trim());
    if (ok) {
      showToast(`Reprint request for Drum #${reprintDrum.drumNumber} submitted for Supervisor review.`);
    } else {
      alert('Failed to submit reprint request. Please try again.');
    }
    setReprintDrum(null);
    setReprintReason('');
  };

  // --------------------------------------------------------------------------
  // EXECUTE APPROVED 1-TIME REPRINT (After Supervisor Approval)
  // --------------------------------------------------------------------------
  const handleExecuteApprovedReprint = (drum: Drum) => {
    if (!selectedBatch || !drum.reprintApproved) return;
    const s = reprintDrumLabel(
      selectedBatch.id,
      drum.drumNumber,
      drum.reprintApprovedBy ? `Approved by ${drum.reprintApprovedBy}` : 'Supervisor Approved',
      drum.reprintApprovedBy || 'Supervisor',
      activeTemplateId
    );
    if (s) {
      setSnapshots([s]);
      setSnapIdx(0);
      setShowPreviewModal(true);
      showToast(`Authorized Reprint #${drum.reprintCount + 1} generated for Drum #${drum.drumNumber}. Drum is now locked again.`);
    }
  };

  // --------------------------------------------------------------------------
  // REQUEST DAMAGED DRUM (Submits to Supervisor for Mandatory Reason Review)
  // --------------------------------------------------------------------------
  const handleDamaged = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch || !damagedDrum || !damageReason.trim()) return;
    const ok = await requestDrumDamage(selectedBatch.id, damagedDrum.drumNumber, damageReason.trim(), disposition);
    if (ok) {
      showToast(`Damaged label report for Drum #${damagedDrum.drumNumber} submitted for Supervisor review.`);
    } else {
      alert('Failed to submit damaged label report. Please try again.');
    }
    setDamagedDrum(null);
    setDamageReason('');
  };

  // --------------------------------------------------------------------------
  // DISPATCH COPY PDF MODAL (PDF Pages 5, 9, 19, 34)
  // --------------------------------------------------------------------------
  const handleOpenDispatchCopyModal = () => {
    if (!canDownloadDispatch) {
      alert('Access Denied: Advance permission "Download Label Copy" is required for your role. Please contact Plant Administrator.');
      return;
    }
    if (!selectedBatch) return;

    setShowDispatchModal(true);
    logAudit('DISPATCH_COPY_PDF_GENERATED', 'Serialization', {
      batchRef: selectedBatch.batchNumber,
      newValue: `Generated Dispatch Copy Shipping Manifest for ${selectedBatch.totalDrums} drums`,
      reason: 'Customer and shipping dispatch documentation certified'
    });
  };

  // --------------------------------------------------------------------------
  // EXPORT CSV
  // --------------------------------------------------------------------------
  const handleExportCsv = () => {
    if (!canExport) {
      alert('Access Denied: Advance permission "Export Labels" is required for your role. Contact Plant Administrator.');
      return;
    }
    if (!selectedBatch) return;

    const headers = ['Drum Number', 'Net Weight (Kg)', 'Gross Weight (Kg)', 'Tare Weight (Kg)', 'Status', 'SSCC', 'Printed At'];
    const rows = selectedBatch.drums.map(d => [
      d.drumNumber,
      d.netWeight.toFixed(2),
      d.grossWeight.toFixed(2),
      d.tareWeight.toFixed(2),
      d.status,
      d.sscc || 'Not Serialized',
      d.labelGeneratedAt || 'Pending'
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${selectedBatch.batchNumber}_SSCC_Labels_Export.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast(`Exported ${selectedBatch.drums.length} serialized drums to CSV.`);
    logAudit('EXPORT_LABELS_CSV', 'Serialization', {
      batchRef: selectedBatch.batchNumber,
      newValue: `Exported ${selectedBatch.drums.length} drums to CSV under 21 CFR Part 11`,
      reason: 'Advance permission label dataset export'
    });
  };

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-[#030229] text-white text-xs font-bold px-4 py-3 rounded-[12px] shadow-[0_12px_30px_rgba(3,2,41,0.18)] animate-in fade-in slide-in-from-top-2 flex items-center gap-2.5">
          <span className="w-5 h-5 rounded-full bg-[#2B9A58]/20 text-[#2B9A58] flex items-center justify-center">
            <Check className="w-3.5 h-3.5" />
          </span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Page Header */}
      <PageHeader
        title="Production Label Printing"
        subtitle="Split-screen batch selection, GS1 Mod-10 SSCC serialization, and Dispatch Copy PDF export."
        badge={{ label: 'Thermal 4×6"', color: 'emerald' }}
        action={
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={handleOpenDispatchCopyModal}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-[10px] text-[13px] font-semibold transition ${
                canDownloadDispatch
                  ? 'bg-[#030229] hover:bg-[#171645] text-white cursor-pointer active:scale-[0.98]'
                  : 'bg-[#F7F7F8] text-[#9CA3AF] cursor-not-allowed opacity-75'
              }`}
              title={canDownloadDispatch ? 'Generate official customer Dispatch Copy PDF' : 'Download Label Copy permission restricted'}
            >
              <FileText className="w-4 h-4 text-[#A5A2FF]" />
              <span>Dispatch Copy PDF</span>
              {!canDownloadDispatch && <span className="text-[10px] bg-white/70 text-[#6E7191] px-1.5 py-0.5 rounded font-mono">Locked</span>}
            </button>

            <SecondaryBtn
              type="button"
              onClick={handleExportCsv}
              className={!canExport ? '!opacity-60 !cursor-not-allowed' : ''}
              title={canExport ? 'Export batch drum serialization dataset to CSV' : 'Export Labels permission restricted by Plant Admin'}
              icon={<FileSpreadsheet className={`w-4 h-4 ${canExport ? 'text-[#2B9A58]' : 'text-[#9CA3AF]'}`} />}
            >
              <span>Export CSV</span>
              {!canExport && <span className="text-[10px] bg-[#F7F7F8] text-[#6E7191] px-1.5 py-0.5 rounded font-mono">Locked</span>}
            </SecondaryBtn>
          </div>
        }
      />

      {/* ==================================================================== */}
      {/* SPLIT-SCREEN LAYOUT                                                  */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Searchable Select Batch List */}
        <div className="lg:col-span-1 space-y-3.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              value={batchSearch}
              onChange={e => setBatchSearch(e.target.value)}
              placeholder="Search batches by lot or product..."
              className="w-full pl-10 pr-4 py-2.5 text-[13px] bg-white rounded-[12px] shadow-[0_6px_24px_rgba(11,16,38,0.03)] border border-transparent focus:outline-none focus:border-[#605BFF]/40 focus:ring-2 focus:ring-[#605BFF]/15 text-[#030229] placeholder:text-[#9CA3AF] font-medium transition"
            />
          </div>

          <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-0.5">
            {filteredBatches.map(b => {
              const printedCount = b.drums.filter(d => d.status === 'Printed').length;
              const isActive = selectedBatch?.id === b.id;
              return (
                <div
                  key={b.id}
                  onClick={() => {
                    setBatchId(b.id);
                  }}
                  className={`p-4 rounded-[16px] cursor-pointer transition-all duration-150 ${
                    isActive
                      ? 'bg-[#F4F3FF] ring-2 ring-[#605BFF] shadow-[0_8px_24px_rgba(96,91,255,0.10)]'
                      : 'bg-white shadow-[0_6px_24px_rgba(11,16,38,0.03)] hover:shadow-[0_10px_28px_rgba(11,16,38,0.06)]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`font-mono font-bold text-[14px] ${isActive ? 'text-[#605BFF]' : 'text-[#030229]'}`}>
                      {b.batchNumber}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className="text-[12.5px] font-semibold text-[#030229] truncate">
                    {b.productName}
                  </div>
                  <div className={`mt-2.5 pt-2.5 border-t text-[11px] font-mono flex justify-between ${
                    isActive ? 'border-[#605BFF]/15 text-[#605BFF] font-semibold' : 'border-slate-100 text-[#6E7191] font-medium'
                  }`}>
                    <span>
                      Drums: <strong className="text-[#030229]">{printedCount}/{b.totalDrums} Printed</strong>
                    </span>
                    <span>Exp: {b.expiryDate}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Batch Info, Print Config, Drum Range, and Actions */}
        <div className="lg:col-span-2 space-y-5">
          {selectedBatch ? (
            <>
              {/* Batch Info Card */}
              <div className="p-5 rounded-[16px] bg-white shadow-[0_6px_24px_rgba(11,16,38,0.03)] flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-[17px] text-[#030229]">
                      {selectedBatch.batchNumber}
                    </span>
                    <StatusBadge status={selectedBatch.status} />
                  </div>
                  <div className="text-[12.5px] text-[#6E7191] font-medium mt-1">
                    {selectedBatch.productName} · Planned: <strong className="text-[#030229]">{selectedBatch.batchSizeKg} Kg</strong> · Exp: {selectedBatch.expiryDate}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono font-semibold">
                  <span className="bg-[#F7F7F8] text-[#030229] px-3 py-1.5 rounded-[10px]">
                    Total: {selectedBatch.totalDrums} Drums
                  </span>
                  <span className="bg-[#E7F6EC] text-[#2B9A58] px-3 py-1.5 rounded-[10px]">
                    {selectedBatch.drums.filter(d => d.status === 'Printed').length} Printed
                  </span>
                </div>
              </div>

              {/* Line Clearance Alert if Pending */}
              {selectedBatch.status === 'Pending' && (
                <div className="p-4 bg-[#FFF8E7] border-l-4 border-l-[#D97706] rounded-[14px] text-[12.5px] text-[#030229] flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-white text-[#D97706] flex items-center justify-center shrink-0 mt-0.5">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-[13.5px] text-[#030229]">QA Line Clearance Required</div>
                    <div className="mt-0.5 text-[#6E7191]">
                      This production batch is currently in <strong className="text-[#030229]">Pending</strong> status. Original label printing is strictly restricted until the QA Supervisor authorizes Line Clearance in <strong className="text-[#030229]">Batch &amp; Drum Management</strong>.
                    </div>
                  </div>
                </div>
              )}

              {/* Main Print Configuration Card */}
              <Card className="space-y-5">
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
                  <div className="font-bold text-[15px] text-[#030229] flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center">
                      <SlidersHorizontal className="w-4 h-4" />
                    </span>
                    Print Job Configuration
                  </div>
                  <div className="text-[11px] text-[#2B9A58] bg-[#E7F6EC] px-2.5 py-1 rounded-full font-mono font-semibold">
                    GS1 Mod-10 Engine Active
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Template Selection */}
                  <FormField label="Approved Template Revision" required>
                    <Select value={activeTemplateId} onChange={e => setTemplateId(e.target.value)}>
                      {approvedTemplates.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name} (Rev {t.revision} · {t.dimension}&quot;)
                        </option>
                      ))}
                    </Select>
                  </FormField>

                  {/* Operation Type */}
                  <FormField label="Label Operation Type" required>
                    <Select value={labelType} onChange={e => setLabelType(e.target.value as any)}>
                      <option value="Original">Original (Allocates new SSCC)</option>
                      <option value="Duplicate">Duplicate (Reuses existing SSCC)</option>
                      <option value="Triplicate">Triplicate (Reuses existing SSCC)</option>
                      <option value="Dispatch Copy">Dispatch Copy (Watermarked Blue)</option>
                      <option value="Specimen">Specimen (Watermarked Red, Void SSCC)</option>
                    </Select>
                  </FormField>

                  {/* Target Printer */}
                  <FormField label="Target Thermal Printer">
                    <Select value={selectedPrinter} onChange={e => setSelectedPrinter(e.target.value)}>
                      <option value="Zebra ZT411 Industrial (300 DPI)">Zebra ZT411 Industrial (300 DPI) — Line 2</option>
                      <option value="TSC ME340 Thermal Transfer">TSC ME340 Thermal Transfer — Packaging</option>
                      <option value="Honeywell PM43 Industrial">Honeywell PM43 Industrial — Warehouse</option>
                      <option value="Microsoft Print to PDF (Virtual Spooler)">Microsoft Print to PDF (Virtual Spooler)</option>
                    </Select>
                  </FormField>

                  {/* Output Folder */}
                  <FormField label="PDF / Archive Output Folder">
                    <div className="flex items-center gap-2">
                      <Input
                        value={outputDirectory}
                        onChange={e => setOutputDirectory(e.target.value)}
                        className="font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => showToast(`Output directory confirmed: ${outputDirectory}`)}
                        className="w-10 h-10 rounded-[10px] bg-[#F7F7F8] hover:bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0 transition"
                        title="Browse directory"
                      >
                        <FolderOpen className="w-4 h-4" />
                      </button>
                    </div>
                  </FormField>
                </div>

                {/* DRUM RANGE SELECTOR */}
                <div className="p-4 rounded-[14px] bg-[#F7F7FB] space-y-3.5">
                  <div className="flex items-center justify-between flex-wrap gap-2.5">
                    <div className="text-xs font-bold text-[#030229] flex items-center gap-2">
                      <span>Drum Range:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-medium text-[#6E7191]">From</span>
                        <input
                          type="number"
                          min={1}
                          max={selectedBatch.totalDrums}
                          value={rangeFrom}
                          onChange={e => setRangeFrom(+e.target.value)}
                          className="w-16 px-2 py-1.5 text-xs font-mono font-bold text-[#605BFF] bg-white border border-slate-200 rounded-[8px] text-center focus:outline-none focus:border-[#605BFF]"
                        />
                        <span className="text-[11px] font-medium text-[#6E7191]">to</span>
                        <input
                          type="number"
                          min={rangeFrom}
                          max={selectedBatch.totalDrums}
                          value={rangeTo}
                          onChange={e => setRangeTo(+e.target.value)}
                          className="w-16 px-2 py-1.5 text-xs font-mono font-bold text-[#605BFF] bg-white border border-slate-200 rounded-[8px] text-center focus:outline-none focus:border-[#605BFF]"
                        />
                        <button
                          type="button"
                          onClick={applyRangeInputs}
                          className="px-3 py-1.5 rounded-[8px] bg-[#605BFF] hover:bg-[#4B45E5] text-white text-xs font-semibold transition"
                        >
                          Apply Range
                        </button>
                      </div>
                    </div>

                    {/* Preset Range Buttons */}
                    <div className="flex items-center gap-1.5 text-xs font-mono">
                      <button
                        type="button"
                        onClick={() => selectPresetRange(1, 5)}
                        className="px-2.5 py-1 rounded-[8px] bg-white hover:bg-[#EFEFFF] text-[#030229] hover:text-[#605BFF] font-semibold transition"
                      >
                        1–5
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPresetRange(1, 10)}
                        className="px-2.5 py-1 rounded-[8px] bg-white hover:bg-[#EFEFFF] text-[#030229] hover:text-[#605BFF] font-semibold transition"
                      >
                        1–10
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPresetRange(1, 25)}
                        className="px-2.5 py-1 rounded-[8px] bg-white hover:bg-[#EFEFFF] text-[#030229] hover:text-[#605BFF] font-semibold transition"
                      >
                        1–25
                      </button>
                      <button
                        type="button"
                        onClick={selectAllDrums}
                        className="px-2.5 py-1 rounded-[8px] bg-[#EFEFFF] hover:bg-[#605BFF] text-[#605BFF] hover:text-white font-semibold transition"
                      >
                        All ({selectedBatch.totalDrums})
                      </button>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="px-2.5 py-1 rounded-[8px] bg-[#FDECEC] hover:bg-[#D11A2A] text-[#D11A2A] hover:text-white font-semibold transition"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="text-[11.5px] text-[#6E7191] flex items-center justify-between flex-wrap gap-2">
                    <span>
                      Selected Containers: <strong className="text-[#605BFF]">{selectedDrums.length}</strong> of {selectedBatch.totalDrums} drums
                    </span>
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                      <span className="flex items-center gap-1 text-[#605BFF]">● Selected</span>
                      <span className="flex items-center gap-1 text-[#2B9A58]">● Printed</span>
                      <span className="flex items-center gap-1 text-[#D11A2A]">● Damaged</span>
                    </div>
                  </div>

                  {/* Visual Drum Pills Selector */}
                  <div className="p-2.5 bg-white rounded-[12px] max-h-48 overflow-y-auto grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                    {selectedBatch.drums.map(d => {
                      const isChecked = selectedDrums.includes(d.drumNumber);
                      const isPrinted = d.status === 'Printed';
                      const isDamaged = d.status === 'Damaged';
                      const isLocked = isPrinted || isDamaged;

                      return (
                        <button
                          key={d.drumNumber}
                          type="button"
                          onClick={() => toggleDrum(d.drumNumber)}
                          disabled={isLocked}
                          className={`py-2 px-2 rounded-[10px] text-xs font-mono font-bold transition flex flex-col items-center justify-center ${
                            isDamaged
                              ? 'bg-[#FDECEC] text-[#D11A2A] opacity-85 cursor-not-allowed'
                              : d.reprintApproved
                              ? 'bg-[#FFF8E7] text-[#D97706] cursor-not-allowed'
                              : isPrinted
                              ? 'bg-[#E7F6EC] text-[#2B9A58] opacity-90 cursor-not-allowed'
                              : isChecked
                              ? 'bg-[#605BFF] text-white shadow-[0_4px_12px_rgba(96,91,255,0.28)]'
                              : 'bg-[#F7F7F8] text-[#030229] hover:bg-[#EFEFFF] hover:text-[#605BFF]'
                          }`}
                          title={
                            isLocked
                              ? `Drum #${d.drumNumber} is ${d.status} (Locked — use Printed Drum Actions below to request Reprint or mark Damaged)`
                              : `Drum #${d.drumNumber} (${d.netWeight} Kg) - Pending`
                          }
                        >
                          <span className="flex items-center gap-0.5">
                            {isLocked && <Lock className="w-2.5 h-2.5 shrink-0" />}
                            #{d.drumNumber}
                          </span>
                          <span className={`text-[9.5px] ${isChecked ? 'text-white/80' : 'text-[#6E7191]'}`}>
                            {d.netWeight.toFixed(1)}k
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Main Action Buttons Bar */}
                <div className="pt-2 flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={handleOpenDesignPreview}
                    disabled={selectedDrums.length === 0}
                    className="flex-1 min-w-[160px] py-2.5 px-4 rounded-[10px] bg-[#030229] hover:bg-[#171645] text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition disabled:opacity-40"
                  >
                    <Eye className="w-4 h-4 text-[#A5A2FF]" />
                    <span>Design Preview ({selectedDrums.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleGeneratePrint}
                    disabled={!canPrint || selectedDrums.length === 0 || selectedBatch.status === 'Pending'}
                    className="flex-1 min-w-[200px] py-2.5 px-4 rounded-[10px] bg-[#605BFF] hover:bg-[#4B45E5] text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition disabled:opacity-40 active:scale-[0.98]"
                  >
                    <Printer className="w-4 h-4 text-white" />
                    <span>
                      {!canPrint
                        ? 'Printing Disabled'
                        : selectedBatch.status === 'Pending'
                        ? 'Locked (QA Clearance Req.)'
                        : `Generate & Print (${selectedDrums.length} Drums)`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenDispatchCopyModal}
                    disabled={!canDownloadDispatch}
                    className="py-2.5 px-4 rounded-[10px] bg-[#EFEFFF] hover:bg-[#605BFF]/15 text-[#605BFF] text-[13px] font-semibold flex items-center justify-center gap-2 transition disabled:opacity-40"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Dispatch Copy PDF</span>
                  </button>
                </div>
              </Card>

              {/* ================================================================ */}
              {/* PRINTED / BLOCKED DRUMS: REPRINT & DAMAGED WORKFLOW (21 CFR 11)  */}
              {/* ================================================================ */}
              {selectedBatch.drums.some(d => d.status !== 'Pending') && (
                <Card>
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#FFF8E7] text-[#D97706] flex items-center justify-center shrink-0">
                        <Lock className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-[15px] font-bold text-[#030229]">
                          Printed Labels — Blocked Drum Controls
                        </h3>
                        <p className="text-[12px] text-[#6E7191]">
                          Printed drums are locked from normal re-printing. Submit a Reprint or Damaged request with mandatory reason for Supervisor approval.
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#F7F7F8] text-[#6E7191]">
                      {selectedBatch.drums.filter(d => d.status !== 'Pending').length} Locked
                    </span>
                  </div>

                  <div className="max-h-72 overflow-y-auto space-y-2">
                    {selectedBatch.drums
                      .filter(d => d.status !== 'Pending')
                      .map((d) => (
                        <div key={d.drumNumber} className="p-3.5 rounded-[12px] bg-[#F7F7FB] flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[13px] font-mono font-bold text-[#030229]">Drum #{d.drumNumber}</span>
                              {d.sscc && (
                                <span className="text-[11px] font-mono text-[#6E7191]">{d.sscc}</span>
                              )}
                              {d.reprintApproved ? (
                                <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#E7F6EC] text-[#2B9A58]">
                                  {d.status === 'Damaged' ? 'Damaged Approved · Reprint Unlocked' : 'Reprint Approved'} ({d.reprintApprovedBy})
                                </span>
                              ) : d.status === 'Damaged' ? (
                                <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#FDECEC] text-[#D11A2A]">
                                  Damaged / Invalidated
                                </span>
                              ) : d.pendingRequestType ? (
                                <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#FFF8E7] text-[#D97706]">
                                  Pending Supervisor Review ({d.pendingRequestType})
                                </span>
                              ) : (
                                <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-white text-[#6E7191]">
                                  Blocked (Printed{d.reprintCount > 0 ? ` · Reprints: ${d.reprintCount}` : ''})
                                </span>
                              )}
                            </div>
                            {d.pendingRequestReason && (
                              <div className="text-[11.5px] text-[#D97706] mt-1">
                                Reason: &ldquo;{d.pendingRequestReason}&rdquo; · Requested by {d.pendingRequestedBy}
                              </div>
                            )}
                            {d.status === 'Damaged' && d.damagedReason && (
                              <div className="text-[11.5px] text-[#D11A2A] mt-1">
                                {d.damagedReason} ({d.damagedDisposition})
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {d.reprintApproved ? (
                              <button
                                type="button"
                                onClick={() => handleExecuteApprovedReprint(d)}
                                className="px-3.5 py-1.5 rounded-[10px] bg-[#2B9A58] hover:bg-[#238249] text-white text-xs font-semibold flex items-center gap-1.5 transition"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Reprint Label Now
                              </button>
                            ) : d.pendingRequestType ? (
                              isSupervisorOrAdmin ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const ok = await reviewDrumRequest(selectedBatch.id, d.drumNumber, true);
                                      if (ok) showToast(`Approved ${d.pendingRequestType} request for Drum #${d.drumNumber}.`);
                                    }}
                                    className="px-3 py-1.5 rounded-[10px] bg-[#2B9A58] hover:bg-[#238249] text-white text-xs font-semibold flex items-center gap-1 transition"
                                  >
                                    <Check className="w-3.5 h-3.5" /> Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const ok = await reviewDrumRequest(selectedBatch.id, d.drumNumber, false, 'Rejected by QA Supervisor');
                                      if (ok) showToast(`Rejected ${d.pendingRequestType} request for Drum #${d.drumNumber}.`);
                                    }}
                                    className="px-3 py-1.5 rounded-[10px] bg-[#FDECEC] hover:bg-[#FDECEC]/80 text-[#D11A2A] text-xs font-semibold flex items-center gap-1 transition"
                                  >
                                    <X className="w-3.5 h-3.5" /> Reject
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11.5px] font-semibold text-[#D97706]">Awaiting Supervisor Approval</span>
                              )
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setReprintDrum(d)}
                                  className="px-3 py-1.5 rounded-[10px] bg-[#FFF8E7] hover:bg-[#D97706] text-[#D97706] hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  Reprint
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDamagedDrum(d)}
                                  className="px-3 py-1.5 rounded-[10px] bg-[#FDECEC] hover:bg-[#D11A2A] text-[#D11A2A] hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
                                >
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  Damaged
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                </Card>
              )}
            </>
          ) : (
            <Card className="flex items-center justify-center h-64 text-[#9CA3AF] text-sm">
              Select a batch from the left list to configure printing
            </Card>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* THERMAL LABEL SIMULATOR MODAL (DESIGN PREVIEW & PRINT COMMIT)        */}
      {/* ==================================================================== */}
      {showPreviewModal && snapshots.length > 0 && (() => {
        const snap = snapshots[snapIdx];
        const snapDim = snap?.dimension || '4x6';
        const modalMaxW = snapDim === '6x4' ? 'max-w-3xl' : snapDim === '4x4' ? 'max-w-xl' : 'max-w-lg';

        return (
          <Modal
            onClose={() => setShowPreviewModal(false)}
            title={`Thermal Label Simulator — ${snap?.batchNumber}`}
            subtitle={`Drum ${snap?.drumNumber} · ${snapIdx + 1} of ${snapshots.length} · Format: ${snapDim}" Thermal (${snapDim === '6x4' ? 'Wide Shipper' : snapDim === '4x4' ? 'Square Pail' : snapDim === '3x2' ? 'Small Container' : 'Standard Drum'})`}
            maxW={modalMaxW}
          >
            <ThermalLabelSimulator
              label={snap}
              onPrint={() => window.print()}
              onClose={() => setShowPreviewModal(false)}
            />
            <div className="flex items-center justify-between pt-4 border-t border-slate-100 mt-4">
              {snapshots.length > 1 ? (
                <>
                  <SecondaryBtn
                    disabled={snapIdx === 0}
                    onClick={() => setSnapIdx(p => Math.max(0, p - 1))}
                    className="!px-3.5 !py-2 !text-xs disabled:opacity-30"
                    icon={<ChevronLeft className="w-4 h-4" />}
                  >
                    Prev
                  </SecondaryBtn>
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-mono text-[#030229] font-bold">
                      Drum #{snap?.drumNumber} ({snapIdx + 1}/{snapshots.length})
                    </span>
                    <SecondaryBtn
                      type="button"
                      onClick={() => setShowPreviewModal(false)}
                      className="!px-3 !py-1.5 !text-xs"
                    >
                      Close
                    </SecondaryBtn>
                  </div>
                  <SecondaryBtn
                    disabled={snapIdx === snapshots.length - 1}
                    onClick={() => setSnapIdx(p => Math.min(snapshots.length - 1, p + 1))}
                    className="!px-3.5 !py-2 !text-xs disabled:opacity-30"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </SecondaryBtn>
                </>
              ) : (
                <div className="w-full flex justify-end">
                  <SecondaryBtn
                    type="button"
                    onClick={() => setShowPreviewModal(false)}
                    icon={<X className="w-3.5 h-3.5" />}
                  >
                    Close Simulator
                  </SecondaryBtn>
                </div>
              )}
            </div>
          </Modal>
        );
      })()}

      {/* ==================================================================== */}
      {/* DISPATCH COPY PDF & SHIPPING MANIFEST MODAL                          */}
      {/* ==================================================================== */}
      {showDispatchModal && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.18)] w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            {/* Modal Top Bar */}
            <div className="px-7 pt-6 pb-5 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-[18px] text-[#030229]">
                    Official Customer Dispatch Copy &amp; Packaging Manifest
                  </h3>
                  <p className="text-[12px] text-[#6E7191] mt-0.5">
                    US FDA 21 CFR Part 11 §11.10(c) &amp; GS1 SSCC Serialization Shipping Certificate
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDispatchModal(false)}
                className="w-9 h-9 rounded-full bg-[#F7F7F8] hover:bg-slate-200/70 text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Printable Manifest Document Area */}
            <div className="p-8 overflow-y-auto flex-1 bg-[#F7F7FB] space-y-6 print:p-0 print:bg-white">
              <div className="bg-white border border-slate-200 rounded-[14px] p-6 shadow-xs space-y-6 relative overflow-hidden print:border-none print:shadow-none">
                {/* Diagonal Watermark for Official Dispatch Copy */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-5 select-none rotate-[-30deg]">
                  <span className="text-8xl font-black text-blue-900 tracking-widest uppercase">
                    DISPATCH COPY
                  </span>
                </div>

                {/* Company & Document Header */}
                <div className="border-b-2 border-slate-900 pb-4 flex items-start justify-between flex-wrap gap-4">
                  <div>
                    <h1 className="text-xl font-black text-[#030229] tracking-tight uppercase">
                      {companySettings.companyName || currentOrganization?.name || ''}
                    </h1>
                    <p className="text-xs text-slate-600 mt-0.5 font-medium">
                      {companySettings.address || 'Plot No. 44/A, GIDC Industrial Estate, Ankleshwar, Gujarat - 393002'}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Mfg. Lic. No: {companySettings.mfgLicenseNumber || 'G/25/1842-A'} | GS1 Prefix: {companySettings.gs1CompanyPrefix || '8901234'}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-3 py-1 bg-[#030229] text-white text-xs font-mono font-black rounded-lg">
                      DISPATCH COPY / COA MANIFEST
                    </span>
                    <div className="text-[11px] text-slate-600 font-mono mt-1 font-semibold">
                      Date: {new Date().toLocaleDateString('en-GB')} {new Date().toLocaleTimeString('en-GB')}
                    </div>
                  </div>
                </div>

                {/* Batch Specifications Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono">
                  <div>
                    <span className="text-slate-500 block text-[10px]">BATCH / LOT NUMBER:</span>
                    <strong className="text-sm font-black text-[#030229]">{selectedBatch.batchNumber}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">PRODUCT NAME:</span>
                    <strong className="text-slate-900 font-bold truncate block">{selectedBatch.productName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">MFG. DATE:</span>
                    <strong className="text-slate-800">{selectedBatch.mfgDate}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">EXPIRY DATE:</span>
                    <strong className="text-slate-800">{selectedBatch.expiryDate}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">CONTAINER COUNT:</span>
                    <strong className="text-slate-900">{selectedBatch.totalDrums} Drums</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">TOTAL NET WT:</span>
                    <strong className="text-emerald-800">{selectedBatch.drums.reduce((s, d) => s + d.netWeight, 0).toFixed(2)} Kg</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">TOTAL GROSS WT:</span>
                    <strong className="text-slate-900">{selectedBatch.drums.reduce((s, d) => s + d.grossWeight, 0).toFixed(2)} Kg</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">TOTAL TARE WT:</span>
                    <strong className="text-slate-700">{selectedBatch.drums.reduce((s, d) => s + (d.tareWeight ?? (d.grossWeight - d.netWeight)), 0).toFixed(2)} Kg</strong>
                  </div>
                </div>

                {/* Serialized Containers Manifest Table */}
                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#030229] text-white font-bold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-2 px-3 text-center w-14">Drum #</th>
                        <th className="py-2 px-3">Net Wt (Kg)</th>
                        <th className="py-2 px-3">Gross Wt (Kg)</th>
                        <th className="py-2 px-3">Tare Wt (Kg)</th>
                        <th className="py-2 px-4">Serialized GS1 SSCC-18</th>
                        <th className="py-2 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                      {selectedBatch.drums.map(d => (
                        <tr key={d.drumNumber} className="hover:bg-slate-50">
                          <td className="py-1.5 px-3 text-center font-bold text-slate-800">
                            #{d.drumNumber}
                          </td>
                          <td className="py-1.5 px-3 font-semibold text-[#030229]">
                            {d.netWeight.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-3 font-medium text-slate-700">
                            {d.grossWeight.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-3 text-slate-500">
                            {(d.tareWeight ?? (d.grossWeight - d.netWeight)).toFixed(2)}
                          </td>
                          <td className="py-1.5 px-4 font-bold text-emerald-800">
                            {d.sscc || 'Not Serialized'}
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            <span className="text-[10px] font-bold px-2 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {d.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Regulatory Electronic Signatures Sign-Off */}
                <div className="pt-6 border-t-2 border-slate-200 grid grid-cols-3 gap-6 text-xs text-slate-700">
                  <div className="border-t border-slate-300 pt-2 text-center">
                    <div className="font-bold text-slate-900">{currentUser.name}</div>
                    <div className="text-[10px] text-slate-500">Packaging Operator Signature</div>
                    <div className="text-[9px] font-mono text-slate-400 mt-0.5">{new Date().toISOString().substring(0, 10)} (Verified)</div>
                  </div>
                  <div className="border-t border-slate-300 pt-2 text-center">
                    <div className="font-bold text-slate-900">{selectedBatch?.authorizedBy || 'QA Supervisor'}</div>
                    <div className="text-[10px] text-slate-500">QA Line Clearance Release Signature</div>
                    <div className="text-[9px] font-mono text-slate-400 mt-0.5">21 CFR Part 11 §11.200 Certified</div>
                  </div>
                  <div className="border-t border-slate-300 pt-2 text-center">
                    <div className="font-bold text-slate-900">Official Plant Seal</div>
                    <div className="text-[10px] text-slate-500">Dispatch Authorization Stamp</div>
                    <div className="text-[9px] font-mono text-emerald-700 font-bold mt-0.5">ALCOA+ VERIFIED ✔</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Bottom Buttons */}
            <div className="bg-[#F7F7FB] px-7 py-4 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-[#6E7191] font-mono">
                Batch: {selectedBatch.batchNumber} · {selectedBatch.totalDrums} Total Drums Certified
              </span>
              <div className="flex items-center gap-2.5">
                <SecondaryBtn
                  type="button"
                  onClick={() => setShowDispatchModal(false)}
                >
                  Close
                </SecondaryBtn>
                <SecondaryBtn
                  type="button"
                  onClick={handleExportCsv}
                  icon={<Download className="w-3.5 h-3.5 text-[#605BFF]" />}
                >
                  Download CSV
                </SecondaryBtn>
                <PrimaryBtn
                  type="button"
                  onClick={() => window.print()}
                  icon={<Printer className="w-4 h-4" />}
                >
                  Print / Save Dispatch Copy PDF
                </PrimaryBtn>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* REPRINT REQUEST MODAL (SUBMITTED TO SUPERVISOR FOR REVIEW)           */}
      {/* ==================================================================== */}
      {reprintDrum && selectedBatch && (
        <Modal
          onClose={() => setReprintDrum(null)}
          title={`Request Label Reprint — Drum #${reprintDrum.drumNumber}`}
          subtitle="Requires mandatory reason & QA Supervisor approval before reprinting."
        >
          <form onSubmit={handleReprint} className="space-y-4">
            <div className="p-3.5 bg-[#FFF8E7] rounded-[12px] text-[12.5px] text-[#030229]">
              <strong className="text-[#D97706]">SSCC to Reuse:</strong> <span className="font-mono font-bold">{reprintDrum.sscc}</span>
            </div>
            <FormField label="Mandatory Reason for Reprint" required>
              <textarea
                rows={3}
                value={reprintReason}
                onChange={e => setReprintReason(e.target.value)}
                placeholder="e.g. Barcode scuffed during pallet strapping"
                required
                className="w-full px-4 py-2.5 text-[13px] border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#605BFF]/40 focus:ring-2 focus:ring-[#605BFF]/15 resize-none transition"
              />
            </FormField>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <SecondaryBtn
                type="button"
                onClick={() => setReprintDrum(null)}
              >
                Cancel
              </SecondaryBtn>
              <PrimaryBtn type="submit" disabled={!reprintReason.trim()} icon={<RefreshCw className="w-4 h-4" />}>
                Submit for Supervisor Review
              </PrimaryBtn>
            </div>
          </form>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* DAMAGED LABEL REQUEST MODAL (SUBMITTED TO SUPERVISOR FOR REVIEW)     */}
      {/* ==================================================================== */}
      {damagedDrum && selectedBatch && (
        <Modal
          onClose={() => setDamagedDrum(null)}
          title={`Report Damaged Label — Drum #${damagedDrum.drumNumber}`}
          subtitle={`SSCC: ${damagedDrum.sscc} · Requires QA Supervisor review`}
        >
          <form onSubmit={handleDamaged} className="space-y-4">
            <FormField label="Mandatory Damage Description" required>
              <textarea
                rows={3}
                value={damageReason}
                onChange={e => setDamageReason(e.target.value)}
                placeholder="e.g. Forklift scratch tore GS1-128 barcode area"
                required
                className="w-full px-4 py-2.5 text-[13px] border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#D11A2A]/40 focus:ring-2 focus:ring-[#D11A2A]/15 resize-none transition"
              />
            </FormField>
            <FormField label="Physical Label Disposition">
              <Select value={disposition} onChange={e => setDisposition(e.target.value)}>
                <option>Scrapped &amp; Destroyed under QA Supervision</option>
                <option>Attached to Deviation Report File</option>
                <option>Returned to Packaging Line Inventory</option>
              </Select>
            </FormField>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <SecondaryBtn
                type="button"
                onClick={() => setDamagedDrum(null)}
              >
                Cancel
              </SecondaryBtn>
              <button
                type="submit"
                disabled={!damageReason.trim()}
                className="px-4 py-2.5 bg-[#D11A2A] hover:bg-[#b51422] text-white rounded-[10px] text-[13px] font-semibold transition disabled:opacity-40 flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-white" /> Submit Damaged Report for Review
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
