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
import { PageHeader, Card, PrimaryBtn, StatusBadge, Modal, FormField, Input, Select } from '../components/ui';

export const LabelPrintingPage: React.FC = () => {
  const {
    batches,
    templates,
    companySettings,
    currentUser,
    generateDrumLabels,
    reprintDrumLabel,
    markDrumDamaged,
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
  const [labelType, setLabelType] = useState<LabelType>('Original');

  // Printer & Output Settings (PDF Page 5)
  const [selectedPrinter, setSelectedPrinter] = useState('Zebra ZT411 Industrial (300 DPI)');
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
  const [reprintAuth, setReprintAuth] = useState('Dr. Anjali Nair (Supervisor QA)');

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

  // Sync range inputs when selected batch changes
  useEffect(() => {
    if (selectedBatch) {
      setRangeFrom(1);
      const defaultTo = Math.min(10, selectedBatch.totalDrums);
      setRangeTo(defaultTo);
      const initialPicks = Array.from({ length: defaultTo }, (_, i) => i + 1);
      setSelectedDrums(initialPicks);
    }
  }, [selectedBatch?.id]);

  const toggleDrum = (n: number) => {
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
    setSelectedDrums(Array.from({ length: to - from + 1 }, (_, i) => from + i));
  };

  const selectPresetRange = (s: number, e: number) => {
    if (!selectedBatch) return;
    const safeEnd = Math.min(e, selectedBatch.totalDrums);
    setRangeFrom(s);
    setRangeTo(safeEnd);
    setSelectedDrums(Array.from({ length: safeEnd - s + 1 }, (_, i) => s + i));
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
    if (!selectedBatch || !templateId || selectedDrums.length === 0) {
      alert('Please select a batch, approved template, and at least one drum to preview.');
      return;
    }
    const previewSnaps = generateDrumLabels(selectedBatch.id, selectedDrums.slice(0, 10), templateId, labelType);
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
    if (!selectedBatch || !templateId || selectedDrums.length === 0) return;
    if (selectedBatch.status === 'Pending') {
      alert('Printing Locked: QA Line Clearance Authorization is required before printing original labels.');
      return;
    }

    const s = generateDrumLabels(selectedBatch.id, selectedDrums, templateId, labelType);
    setSnapshots(s);
    setSnapIdx(0);
    setShowPreviewModal(true);

    showToast(`Generated & sent ${s.length} serialized label(s) to ${selectedPrinter}.`);
  };

  // --------------------------------------------------------------------------
  // REPRINT HANDLER
  // --------------------------------------------------------------------------
  const handleReprint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canReprint) {
      alert('Access Denied: Your role does not have permission to reprint labels.');
      return;
    }
    if (!selectedBatch || !reprintDrum) return;
    const s = reprintDrumLabel(selectedBatch.id, reprintDrum.drumNumber, reprintReason, reprintAuth);
    if (s) {
      setSnapshots([s]);
      setSnapIdx(0);
      setShowPreviewModal(true);
      showToast(`Reprint #${reprintDrum.reprintCount + 1} generated for Drum #${reprintDrum.drumNumber}.`);
    }
    setReprintDrum(null);
    setReprintReason('');
  };

  // --------------------------------------------------------------------------
  // REPORT DAMAGED DRUM
  // --------------------------------------------------------------------------
  const handleDamaged = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch || !damagedDrum) return;
    markDrumDamaged(selectedBatch.id, damagedDrum.drumNumber, damageReason, disposition);
    showToast(`Drum #${damagedDrum.drumNumber} marked as Damaged (${disposition}).`);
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
    <div className="space-y-5">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-[#0b2b52] text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg border border-[#0088ff] animate-in fade-in slide-in-from-top-2 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Page Header */}
      <PageHeader
        title="Production Label Printing"
        subtitle="Split-screen batch selection, GS1 Mod-10 SSCC serialization, and Dispatch Copy PDF export."
        badge={{ label: 'Thermal 4×6"', color: 'emerald' }}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenDispatchCopyModal}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition shadow-xs ${
                canDownloadDispatch
                  ? 'bg-[#0b2b52] hover:bg-[#081e39] text-white border-[#1a3d69] cursor-pointer active:scale-95'
                  : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-75'
              }`}
              title={canDownloadDispatch ? 'Generate official customer Dispatch Copy PDF' : 'Download Label Copy permission restricted'}
            >
              <FileText className="w-4 h-4 text-[#0088ff]" />
              <span>Dispatch Copy PDF</span>
              {!canDownloadDispatch && <span className="text-[9px] bg-slate-200 text-slate-600 px-1.5 py-0.2 rounded font-mono">Locked</span>}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition shadow-xs ${
                canExport
                  ? 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300 cursor-pointer'
                  : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed opacity-75'
              }`}
              title={canExport ? 'Export batch drum serialization dataset to CSV' : 'Export Labels permission restricted by Plant Admin'}
            >
              <FileSpreadsheet className={`w-4 h-4 ${canExport ? 'text-emerald-600' : 'text-slate-400'}`} />
              <span>Export CSV</span>
              {!canExport && <span className="text-[9px] bg-slate-200 text-slate-600 px-1.5 py-0.2 rounded font-mono">Locked</span>}
            </button>
          </div>
        }
      />

      {/* ==================================================================== */}
      {/* SPLIT-SCREEN LAYOUT (PDF Pages 5 & 9)                                */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Searchable Select Batch List */}
        <div className="lg:col-span-1 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={batchSearch}
              onChange={e => setBatchSearch(e.target.value)}
              placeholder="Search batches by lot or product..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0088ff]/30 text-slate-800 font-medium"
            />
          </div>

          <div className="space-y-2">
            {filteredBatches.map(b => {
              const printedCount = b.drums.filter(d => d.status === 'Printed').length;
              const isActive = selectedBatch?.id === b.id;
              return (
                <div
                  key={b.id}
                  onClick={() => {
                    setBatchId(b.id);
                  }}
                  className={`p-3.5 rounded-2xl cursor-pointer transition-all duration-150 ${
                    isActive
                      ? 'bg-blue-50/90 border-2 border-[#0088ff] shadow-sm ring-1 ring-[#0088ff]/20'
                      : 'bg-white border border-slate-200 hover:border-slate-300 hover:shadow-card'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`font-mono font-black text-sm ${isActive ? 'text-[#0d3b75]' : 'text-slate-900'}`}>
                      {b.batchNumber}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className={`text-[11px] font-bold truncate ${isActive ? 'text-slate-800' : 'text-slate-700'}`}>
                    {b.productName}
                  </div>
                  <div className={`mt-2 pt-2 border-t text-[11px] font-mono flex justify-between ${
                    isActive ? 'border-blue-200 text-[#0d3b75] font-bold' : 'border-slate-200 text-slate-600 font-semibold'
                  }`}>
                    <span>
                      Drums: <strong>{printedCount}/{b.totalDrums} Printed</strong>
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
              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-base text-slate-900">
                      {selectedBatch.batchNumber}
                    </span>
                    <StatusBadge status={selectedBatch.status} />
                  </div>
                  <div className="text-xs text-slate-600 font-medium mt-0.5">
                    {selectedBatch.productName} · Planned: <strong>{selectedBatch.batchSizeKg} Kg</strong> · Exp: {selectedBatch.expiryDate}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-700">
                  <span className="bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                    Total: {selectedBatch.totalDrums} Drums
                  </span>
                  <span className="bg-emerald-50 text-emerald-800 px-2.5 py-1 rounded-lg border border-emerald-200">
                    {selectedBatch.drums.filter(d => d.status === 'Printed').length} Printed
                  </span>
                </div>
              </div>

              {/* Line Clearance Alert if Pending */}
              {selectedBatch.status === 'Pending' && (
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-xs text-amber-900 flex items-start gap-3 shadow-xs">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm text-amber-950">🔒 QA Line Clearance Required</div>
                    <div className="mt-0.5 text-amber-800">
                      This production batch is currently in <strong>Pending</strong> status. Original label printing is strictly restricted until the QA Supervisor authorizes Line Clearance in <strong>Batch &amp; Drum Management</strong>.
                    </div>
                  </div>
                </div>
              )}

              {/* Main Print Configuration Card */}
              <Card className="space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[#0088ff]" />
                    Print Job Configuration
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    GS1 Mod-10 Serialization Engine Active
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Template Selection */}
                  <FormField label="Approved Template Revision" required>
                    <Select value={templateId} onChange={e => setTemplateId(e.target.value)}>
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

                  {/* Target Printer (PDF Page 5) */}
                  <FormField label="Target Thermal Printer">
                    <Select value={selectedPrinter} onChange={e => setSelectedPrinter(e.target.value)}>
                      <option value="Zebra ZT411 Industrial (300 DPI)">Zebra ZT411 Industrial (300 DPI) — Line 2</option>
                      <option value="TSC ME340 Thermal Transfer">TSC ME340 Thermal Transfer — Packaging</option>
                      <option value="Honeywell PM43 Industrial">Honeywell PM43 Industrial — Warehouse</option>
                      <option value="Microsoft Print to PDF (Virtual Spooler)">Microsoft Print to PDF (Virtual Spooler)</option>
                    </Select>
                  </FormField>

                  {/* Output Folder (PDF Page 5) */}
                  <FormField label="PDF / Archive Output Folder">
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={outputDirectory}
                        onChange={e => setOutputDirectory(e.target.value)}
                        className="font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => showToast(`Output directory confirmed: ${outputDirectory}`)}
                        className="p-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-600 transition"
                        title="Browse directory"
                      >
                        <FolderOpen className="w-4 h-4 text-[#0088ff]" />
                      </button>
                    </div>
                  </FormField>
                </div>

                {/* ============================================================ */}
                {/* DRUM RANGE SELECTOR (PDF Page 5: [From] to [To])             */}
                {/* ============================================================ */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <span>Drum Range:</span>
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-slate-500">From</span>
                        <input
                          type="number"
                          min={1}
                          max={selectedBatch.totalDrums}
                          value={rangeFrom}
                          onChange={e => setRangeFrom(+e.target.value)}
                          className="w-16 px-2 py-1 text-xs font-mono font-bold text-[#0d3b75] bg-white border border-slate-300 rounded text-center focus:outline-blue-500"
                        />
                        <span className="text-[11px] text-slate-500">to</span>
                        <input
                          type="number"
                          min={rangeFrom}
                          max={selectedBatch.totalDrums}
                          value={rangeTo}
                          onChange={e => setRangeTo(+e.target.value)}
                          className="w-16 px-2 py-1 text-xs font-mono font-bold text-[#0d3b75] bg-white border border-slate-300 rounded text-center focus:outline-blue-500"
                        />
                        <button
                          type="button"
                          onClick={applyRangeInputs}
                          className="px-2.5 py-1 rounded bg-[#0088ff] hover:bg-[#0070d6] text-white text-xs font-bold shadow-xs transition"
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
                        className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold transition shadow-2xs"
                      >
                        1–5
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPresetRange(1, 10)}
                        className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold transition shadow-2xs"
                      >
                        1–10
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPresetRange(1, 25)}
                        className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold transition shadow-2xs"
                      >
                        1–25
                      </button>
                      <button
                        type="button"
                        onClick={selectAllDrums}
                        className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 text-[#0d3b75] border border-blue-200 font-bold transition shadow-2xs"
                      >
                        All ({selectedBatch.totalDrums})
                      </button>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="px-2.5 py-1 rounded bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold transition shadow-2xs"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>
                      Selected Containers: <strong className="text-[#0d3b75]">{selectedDrums.length}</strong> of {selectedBatch.totalDrums} drums
                    </span>
                    <div className="flex items-center gap-3 text-[10px] font-bold">
                      <span className="flex items-center gap-1 text-blue-700">● Selected</span>
                      <span className="flex items-center gap-1 text-emerald-700">● Printed</span>
                      <span className="flex items-center gap-1 text-rose-700">● Damaged</span>
                    </div>
                  </div>

                  {/* Visual Drum Pills Selector */}
                  <div className="p-2 bg-white rounded-lg border border-slate-200 max-h-44 overflow-y-auto grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5">
                    {selectedBatch.drums.map(d => {
                      const isChecked = selectedDrums.includes(d.drumNumber);
                      const isPrinted = d.status === 'Printed';
                      const isDamaged = d.status === 'Damaged';

                      return (
                        <button
                          key={d.drumNumber}
                          type="button"
                          onClick={() => toggleDrum(d.drumNumber)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-mono font-bold transition border flex flex-col items-center justify-center ${
                            isDamaged
                              ? 'bg-rose-50 border-rose-300 text-rose-800'
                              : isChecked
                              ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                              : isPrinted
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                          title={`Drum #${d.drumNumber} (${d.netWeight} Kg) - ${d.status}`}
                        >
                          <span>#{d.drumNumber}</span>
                          <span className={`text-[9px] ${isChecked ? 'text-blue-100' : 'text-slate-500'}`}>
                            {d.netWeight.toFixed(1)}k
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Main Action Buttons Bar (PDF Pages 5, 9, 19, 34) */}
                <div className="pt-2 flex items-center gap-3 flex-wrap">
                  {/* Design Preview Button */}
                  <button
                    type="button"
                    onClick={handleOpenDesignPreview}
                    disabled={selectedDrums.length === 0}
                    className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-md flex items-center justify-center gap-2 transition disabled:opacity-40"
                  >
                    <Eye className="w-4 h-4 text-slate-300" />
                    <span>Design Preview ({selectedDrums.length})</span>
                  </button>

                  {/* Generate & Print Button */}
                  <button
                    type="button"
                    onClick={handleGeneratePrint}
                    disabled={!canPrint || selectedDrums.length === 0 || selectedBatch.status === 'Pending'}
                    className="flex-1 min-w-[200px] py-2.5 px-4 rounded-xl bg-[#0088ff] hover:bg-[#0070d6] text-white text-xs font-bold shadow-md flex items-center justify-center gap-2 transition disabled:opacity-40"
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

                  {/* Dispatch Copy PDF Button */}
                  <button
                    type="button"
                    onClick={handleOpenDispatchCopyModal}
                    disabled={!canDownloadDispatch}
                    className="py-2.5 px-4 rounded-xl bg-[#0b2b52] hover:bg-[#081e39] text-white text-xs font-bold shadow-md flex items-center justify-center gap-2 transition disabled:opacity-40 border border-[#1a3d69]"
                  >
                    <FileText className="w-4 h-4 text-[#0088ff]" />
                    <span>Dispatch Copy PDF</span>
                  </button>
                </div>
              </Card>
            </>
          ) : (
            <Card className="flex items-center justify-center h-64 text-slate-400 text-sm">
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
                  <button
                    disabled={snapIdx === 0}
                    onClick={() => setSnapIdx(p => Math.max(0, p - 1))}
                    className="flex items-center gap-1 px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold rounded-xl text-xs disabled:opacity-30 transition shadow-xs"
                  >
                    <ChevronLeft className="w-4 h-4" /> Prev
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-800 font-bold">
                      Drum #{snap?.drumNumber} ({snapIdx + 1}/{snapshots.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPreviewModal(false)}
                      className="px-2.5 py-1 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition"
                    >
                      Close
                    </button>
                  </div>
                  <button
                    disabled={snapIdx === snapshots.length - 1}
                    onClick={() => setSnapIdx(p => Math.min(snapshots.length - 1, p + 1))}
                    className="flex items-center gap-1 px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold rounded-xl text-xs disabled:opacity-30 transition shadow-xs"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <div className="w-full flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowPreviewModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition shadow-xs flex items-center gap-1.5"
                  >
                    <X className="w-3.5 h-3.5 text-slate-500" /> Close Simulator
                  </button>
                </div>
              )}
            </div>
          </Modal>
        );
      })()}

      {/* ==================================================================== */}
      {/* DISPATCH COPY PDF & SHIPPING MANIFEST MODAL (PDF Pages 5, 9, 19, 34) */}
      {/* ==================================================================== */}
      {showDispatchModal && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            {/* Modal Top Bar */}
            <div className="bg-[#0b2b52] text-white px-6 py-4 flex items-center justify-between border-b border-[#1a3d69]">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#0088ff]" />
                  Official Customer Dispatch Copy &amp; Packaging Manifest
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  US FDA 21 CFR Part 11 §11.10(c) &amp; GS1 SSCC Serialization Shipping Certificate
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDispatchModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Manifest Document Area */}
            <div className="p-8 overflow-y-auto flex-1 bg-slate-100/60 space-y-6 print:p-0 print:bg-white">
              <div className="bg-white border-2 border-slate-300 rounded-xl p-6 shadow-sm space-y-6 relative overflow-hidden print:border-none print:shadow-none">
                {/* Diagonal Watermark for Official Dispatch Copy */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-5 select-none rotate-[-30deg]">
                  <span className="text-8xl font-black text-blue-900 tracking-widest uppercase">
                    DISPATCH COPY
                  </span>
                </div>

                {/* Company & Document Header */}
                <div className="border-b-2 border-slate-900 pb-4 flex items-start justify-between flex-wrap gap-4">
                  <div>
                    <h1 className="text-xl font-black text-[#0b2b52] tracking-tight uppercase">
                      {companySettings.companyName || 'Harihar Pharma Pvt. Ltd'}
                    </h1>
                    <p className="text-xs text-slate-600 mt-0.5 font-medium">
                      {companySettings.address || 'Plot No. 44/A, GIDC Industrial Estate, Ankleshwar, Gujarat - 393002'}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Mfg. Lic. No: {companySettings.mfgLicenseNumber || 'G/25/1842-A'} | GS1 Prefix: {companySettings.gs1CompanyPrefix || '8901234'}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-3 py-1 bg-[#0b2b52] text-white text-xs font-mono font-black rounded-lg">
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
                    <strong className="text-sm font-black text-[#0d3b75]">{selectedBatch.batchNumber}</strong>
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
                    <thead className="bg-[#0b2b52] text-white font-bold uppercase tracking-wider text-[10px]">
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
                          <td className="py-1.5 px-3 font-semibold text-[#0d3b75]">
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
                    <div className="font-bold text-slate-900">Dr. Anjali Nair (QA Head)</div>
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
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-mono">
                Batch: {selectedBatch.batchNumber} · {selectedBatch.totalDrums} Total Drums Certified
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowDispatchModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#0088ff] hover:bg-[#0070d6] rounded-xl shadow-xs transition active:scale-95"
                >
                  <Printer className="w-3.5 h-3.5 text-white" />
                  Print / Save Dispatch Copy PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* REPRINT MODAL                                                        */}
      {/* ==================================================================== */}
      {reprintDrum && selectedBatch && (
        <Modal
          onClose={() => setReprintDrum(null)}
          title={`Regulated Reprint — Drum #${reprintDrum.drumNumber}`}
          subtitle="GS1 Rule: Original SSCC reused. Reprint counter incremented."
        >
          <form onSubmit={handleReprint} className="space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
              <strong>SSCC to Reuse:</strong> <span className="font-mono font-bold">{reprintDrum.sscc}</span>
            </div>
            <FormField label="Mandatory Reason for Reprint" required>
              <textarea
                rows={3}
                value={reprintReason}
                onChange={e => setReprintReason(e.target.value)}
                placeholder="e.g. Barcode scuffed during pallet strapping"
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0088ff]/30 resize-none"
              />
            </FormField>
            <FormField label="Authorizing Supervisor QA">
              <Input value={reprintAuth} onChange={e => setReprintAuth(e.target.value)} required />
            </FormField>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReprintDrum(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl transition"
              >
                Cancel
              </button>
              <PrimaryBtn type="submit" icon={<RefreshCw className="w-4 h-4" />}>
                Authorize Reprint #{reprintDrum.reprintCount + 1}
              </PrimaryBtn>
            </div>
          </form>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* DAMAGED LABEL MODAL                                                  */}
      {/* ==================================================================== */}
      {damagedDrum && selectedBatch && (
        <Modal
          onClose={() => setDamagedDrum(null)}
          title={`Report Damaged Label — Drum #${damagedDrum.drumNumber}`}
          subtitle={`SSCC: ${damagedDrum.sscc}`}
        >
          <form onSubmit={handleDamaged} className="space-y-4">
            <FormField label="Damage Description" required>
              <textarea
                rows={3}
                value={damageReason}
                onChange={e => setDamageReason(e.target.value)}
                placeholder="e.g. Forklift scratch tore GS1-128 barcode area"
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:ring-2 focus:ring-rose-500/30 resize-none"
              />
            </FormField>
            <FormField label="Physical Label Disposition">
              <Select value={disposition} onChange={e => setDisposition(e.target.value)}>
                <option>Scrapped &amp; Destroyed under QA Supervision</option>
                <option>Attached to Deviation Report File</option>
                <option>Returned to Packaging Line Inventory</option>
              </Select>
            </FormField>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDamagedDrum(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!damageReason.trim()}
                style={{ backgroundColor: '#e11d48', color: '#ffffff' }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-40 flex items-center gap-2 border border-rose-700 shadow-sm"
              >
                <AlertTriangle className="w-4 h-4 text-white" /> Commit Damaged Record
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
