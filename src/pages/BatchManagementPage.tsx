import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Batch, Drum, BatchStatus } from '../types';
import {
  Search, Plus, Scale, X, CheckCircle2, ShieldCheck, Edit3,
  Layers, RefreshCw, Check, AlertTriangle, FileSpreadsheet,
  ArrowRight, ArrowLeft, Save, Sparkles, SlidersHorizontal
} from 'lucide-react';
import { PageHeader, Card, PrimaryBtn, SecondaryBtn, StatusBadge, Modal, FormField, Input, Select } from '../components/ui';

export const BatchManagementPage: React.FC = () => {
  const {
    batches,
    products,
    currentUser,
    createBatch,
    updateDrumWeight,
    updateBatchDrumsBulk,
    completeBatch,
    authorizeBatch,
    reviewDrumRequest,
    fetchBatches
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('q') ?? '';
  const setSearch = (val: string) => {
    setSearchParams(val ? { q: val } : {}, { replace: true });
  };
  const [manualSelection, setManualSelection] = useState<{ query: string; batchId: string } | null>(null);

  const matchedFromQuery = search
    ? batches.find(
        b =>
          b.batchNumber.toLowerCase().includes(search.toLowerCase()) ||
          b.productName.toLowerCase().includes(search.toLowerCase())
      )
    : undefined;

  const selectedBatch: Batch | null =
    (manualSelection?.query === search
      ? batches.find(b => b.id === manualSelection.batchId)
      : undefined) ||
    matchedFromQuery ||
    batches[0] ||
    null;

  const setSelectedBatch = (batch: Batch) => {
    setManualSelection({ query: search, batchId: batch.id });
  };

  // --------------------------------------------------------------------------
  // 2-TAB BATCH MODAL STATE (PDF Pages 17 & 18)
  // --------------------------------------------------------------------------
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchModalMode, setBatchModalMode] = useState<'create' | 'edit'>('create');
  const [batchModalTab, setBatchModalTab] = useState<'info' | 'drums'>('info');
  const [editBatchId, setEditBatchId] = useState<string | null>(null);

  // Tab 1: Batch Info Fields
  const [bmNum, setBmNum] = useState('');
  const [bmProduct, setBmProduct] = useState(products[0]?.id || '');
  const [bmSize, setBmSize] = useState(1000);
  const [bmDrumsCount, setBmDrumsCount] = useState(40);
  const [bmDefaultNet, setBmDefaultNet] = useState(25.0);
  const [bmDefaultGross, setBmDefaultGross] = useState(27.2);
  const [bmMfg, setBmMfg] = useState('2026-11-28');
  const [bmExp, setBmExp] = useState('2031-11-27');
  const [bmRetest, setBmRetest] = useState('2028-11-27');
  const [bmStatus, setBmStatus] = useState<BatchStatus>('Pending');

  // Tab 2: Individual Drum Spreadsheet Grid Fields
  interface EditableModalDrum {
    drumNumber: number;
    netWeight: number;
    grossWeight: number;
    tareWeight: number;
    sscc?: string;
    status: string;
  }
  const [modalDrums, setModalDrums] = useState<EditableModalDrum[]>([]);

  // Bulk Weight Fill Tool Inputs
  const [bulkFillNet, setBulkFillNet] = useState(25.0);
  const [bulkFillGross, setBulkFillGross] = useState(27.2);
  const [bulkFillFeedback, setBulkFillFeedback] = useState('');

  // --------------------------------------------------------------------------
  // SINGLE DRUM WEIGHT OVERRIDE QUICK MODAL
  // --------------------------------------------------------------------------
  const [weightDrum, setWeightDrum] = useState<Drum | null>(null);
  const [newNet, setNewNet] = useState(25.0);
  const [newGross, setNewGross] = useState(27.2);
  const [wtReason, setWtReason] = useState('');

  // Toast feedback
  const [toastMessage, setToastMessage] = useState('');
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 4000);
  };

  // --------------------------------------------------------------------------
  // OPEN 2-TAB MODAL: CREATE NEW BATCH
  // --------------------------------------------------------------------------
  const openCreateBatch = () => {
    const activeProds = products.filter(p => p.status === 'Active');
    const selectedProd = activeProds[0] || products[0];
    const defaultProdId = selectedProd?.id || '';

    const newNum = `BATCH-API-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const drumsCount = 40;
    const defaultNet = 25.0;
    const defaultGross = 27.2;

    setBatchModalMode('create');
    setBatchModalTab('info');
    setEditBatchId(null);

    setBmNum(newNum);
    setBmProduct(defaultProdId);
    setBmSize(1000);
    setBmDrumsCount(drumsCount);
    setBmDefaultNet(defaultNet);
    setBmDefaultGross(defaultGross);
    setBmMfg(new Date().toISOString().split('T')[0]);
    const expDate = new Date();
    expDate.setFullYear(expDate.getFullYear() + 5);
    setBmExp(expDate.toISOString().split('T')[0]);
    const retestDate = new Date();
    retestDate.setFullYear(retestDate.getFullYear() + 3);
    setBmRetest(retestDate.toISOString().split('T')[0]);
    setBmStatus('Pending');

    setBulkFillNet(defaultNet);
    setBulkFillGross(defaultGross);
    setBulkFillFeedback('');

    // Pre-generate drums for Tab 2
    const initialDrums: EditableModalDrum[] = [];
    for (let i = 1; i <= drumsCount; i++) {
      initialDrums.push({
        drumNumber: i,
        netWeight: defaultNet,
        grossWeight: defaultGross,
        tareWeight: +(defaultGross - defaultNet).toFixed(2),
        status: 'Pending'
      });
    }
    setModalDrums(initialDrums);
    setBatchModalOpen(true);
  };

  // --------------------------------------------------------------------------
  // OPEN 2-TAB MODAL: EDIT EXISTING BATCH
  // --------------------------------------------------------------------------
  const openEditBatch = (targetBatch: Batch, initialTab: 'info' | 'drums' = 'info') => {
    setBatchModalMode('edit');
    setBatchModalTab(initialTab);
    setEditBatchId(targetBatch.id);

    setBmNum(targetBatch.batchNumber);
    setBmProduct(targetBatch.productId);
    setBmSize(targetBatch.batchSizeKg);
    setBmDrumsCount(targetBatch.totalDrums);
    setBmDefaultNet(targetBatch.defaultNetWeight);
    const avgGross = targetBatch.drums[0]?.grossWeight || targetBatch.defaultNetWeight + 2.2;
    setBmDefaultGross(+avgGross.toFixed(2));
    setBmMfg(targetBatch.mfgDate);
    setBmExp(targetBatch.expiryDate);
    setBmRetest(targetBatch.retestDate || '');
    setBmStatus(targetBatch.status);

    setBulkFillNet(targetBatch.defaultNetWeight);
    setBulkFillGross(+avgGross.toFixed(2));
    setBulkFillFeedback('');

    const drumsCopy: EditableModalDrum[] = targetBatch.drums.map(d => ({
      drumNumber: d.drumNumber,
      netWeight: d.netWeight,
      grossWeight: d.grossWeight,
      tareWeight: d.tareWeight ?? +(d.grossWeight - d.netWeight).toFixed(2),
      sscc: d.sscc,
      status: d.status
    }));
    setModalDrums(drumsCopy);
    setBatchModalOpen(true);
  };

  // Adjust drum rows if total drums count changes in Tab 1
  const handleDrumsCountChange = (newCount: number) => {
    const count = Math.max(1, Math.min(500, newCount));
    setBmDrumsCount(count);

    setModalDrums(prev => {
      const next: EditableModalDrum[] = [];
      for (let i = 1; i <= count; i++) {
        const existing = prev[i - 1];
        if (existing) {
          next.push(existing);
        } else {
          next.push({
            drumNumber: i,
            netWeight: bmDefaultNet,
            grossWeight: bmDefaultGross,
            tareWeight: +(bmDefaultGross - bmDefaultNet).toFixed(2),
            status: 'Pending'
          });
        }
      }
      return next;
    });
  };

  // --------------------------------------------------------------------------
  // TAB 2: BULK DRUM WEIGHT FILL TOOL ([Net] [Gross] [Fill All])
  // --------------------------------------------------------------------------
  const handleBulkFillAllDrums = () => {
    const net = Number(bulkFillNet) || 0;
    const gross = Number(bulkFillGross) || 0;
    const tare = +(gross - net).toFixed(2);

    setModalDrums(prev =>
      prev.map(d => ({
        ...d,
        netWeight: net,
        grossWeight: gross,
        tareWeight: tare
      }))
    );

    setBulkFillFeedback(`✔ Successfully populated all ${modalDrums.length} drums with Net: ${net.toFixed(2)} Kg, Gross: ${gross.toFixed(2)} Kg (Tare: ${tare.toFixed(2)} Kg).`);
    setTimeout(() => setBulkFillFeedback(''), 5000);
  };

  // TAB 2: Inline Drum Spreadsheet Cell Editing
  const handleDrumCellChange = (drumNum: number, field: 'netWeight' | 'grossWeight', val: number) => {
    setModalDrums(prev =>
      prev.map(d => {
        if (d.drumNumber !== drumNum) return d;
        const newNetVal = field === 'netWeight' ? val : d.netWeight;
        const newGrossVal = field === 'grossWeight' ? val : d.grossWeight;
        const newTare = +(newGrossVal - newNetVal).toFixed(2);
        return {
          ...d,
          netWeight: newNetVal,
          grossWeight: newGrossVal,
          tareWeight: newTare
        };
      })
    );
  };

  // Tab 2 Live Reconciliation Calculations
  const calculatedTotalNet = modalDrums.reduce((sum, d) => sum + (d.netWeight || 0), 0);
  const calculatedTotalGross = modalDrums.reduce((sum, d) => sum + (d.grossWeight || 0), 0);
  const netVarianceKg = calculatedTotalNet - bmSize;
  const netVariancePct = bmSize > 0 ? (netVarianceKg / bmSize) * 100 : 0;
  const isVarianceAcceptable = Math.abs(netVariancePct) <= 1.0; // Within +/- 1% GMP reconciliation

  // --------------------------------------------------------------------------
  // SAVE BATCH MODAL (CREATE OR EDIT)
  // --------------------------------------------------------------------------
  const handleSaveBatchModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find(p => p.id === bmProduct);
    if (!prod) {
      alert('Please select a valid pharmaceutical product.');
      return;
    }

    if (batchModalMode === 'create') {
      createBatch(
        {
          batchNumber: bmNum.trim(),
          productId: prod.id,
          productName: prod.name,
          batchSizeKg: bmSize,
          totalDrums: modalDrums.length,
          defaultNetWeight: bmDefaultNet,
          mfgDate: bmMfg,
          expiryDate: bmExp,
          retestDate: bmRetest,
          status: bmStatus
        },
        modalDrums.map(d => ({
          netWeight: d.netWeight,
          grossWeight: d.grossWeight,
          tareWeight: d.tareWeight
        }))
      );
      showToast(`Batch '${bmNum}' with ${modalDrums.length} drums successfully created.`);
    } else if (batchModalMode === 'edit' && editBatchId) {
      await updateBatchDrumsBulk(
        editBatchId,
        modalDrums.map(d => ({
          drumNumber: d.drumNumber,
          netWeight: d.netWeight,
          grossWeight: d.grossWeight,
          tareWeight: d.tareWeight
        })),
        '2-Tab Batch Dialog spreadsheet weights update'
      );
      showToast(`Batch '${bmNum}' drum weights updated successfully.`);
    }

    setBatchModalOpen(false);
  };

  // --------------------------------------------------------------------------
  // SINGLE DRUM WEIGHT SAVE HANDLER
  // --------------------------------------------------------------------------
  const handleSingleWeightSave = () => {
    if (!selectedBatch || !weightDrum || !wtReason.trim()) return;
    updateDrumWeight(selectedBatch.id, weightDrum.drumNumber, newNet, newGross, wtReason);
    showToast(`Drum #${weightDrum.drumNumber} weight revised to ${newNet} Kg.`);
    setWeightDrum(null);
    setWtReason('');
  };

  const filtered = batches.filter(
    b =>
      b.batchNumber.toLowerCase().includes(search.toLowerCase()) ||
      b.productName.toLowerCase().includes(search.toLowerCase())
  );

  const drumStatusColor = (status: string) => {
    if (status === 'Printed') return 'bg-[#E7F6EC] text-[#2B9A58]';
    if (status === 'Damaged') return 'bg-[#FDECEC] text-[#D11A2A]';
    return 'bg-[#F7F7F8] text-[#6E7191]';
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
        title="Batch & Drum Management"
        subtitle="Configure bulk manufacturing lots, 2-tab drum container weights, and 21 CFR Part 11 QA line clearance."
        action={
          <div className="flex items-center gap-2.5 flex-wrap">
            <PrimaryBtn type="button" onClick={openCreateBatch} icon={<Plus className="w-4 h-4" />}>
              New Batch
            </PrimaryBtn>
            {selectedBatch && (
              <>
                <SecondaryBtn
                  type="button"
                  onClick={() => openEditBatch(selectedBatch, 'info')}
                  icon={<Edit3 className="w-3.5 h-3.5 text-[#6E7191]" />}
                >
                  Edit Batch
                </SecondaryBtn>
                <SecondaryBtn
                  type="button"
                  onClick={() => openEditBatch(selectedBatch, 'drums')}
                  className="!bg-[#EFEFFF] !text-[#605BFF] hover:!bg-[#605BFF]/15"
                  icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#605BFF]" />}
                >
                  Edit Drum Weights
                </SecondaryBtn>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                fetchBatches();
                showToast('Refreshed batches from database.');
              }}
              title="Refresh batches from database"
              className="w-10 h-10 rounded-[10px] bg-white shadow-[0_6px_24px_rgba(11,16,38,0.03)] hover:bg-[#F7F7F8] text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        }
      />

      {/* Supervisor QA Approval Queue for Operator Reprint & Damage Requests */}
      {['Supervisor', 'Admin', 'SuperAdmin'].includes(currentUser.role) && (() => {
        const pendingItems = batches.flatMap((b) =>
          b.drums
            .filter((d) => !!d.pendingRequestType)
            .map((d) => ({ batch: b, drum: d }))
        );
        if (pendingItems.length === 0) return null;
        return (
          <Card className="border-l-4 border-l-[#D97706]">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#FFF8E7] text-[#D97706] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-bold text-[#030229]">
                    Pending QA Supervisor Approvals ({pendingItems.length})
                  </h3>
                  <p className="text-[12px] text-[#6E7191]">
                    Operator reprint &amp; damaged label requests awaiting 21 CFR Part 11 Supervisor review.
                  </p>
                </div>
              </div>
            </div>
            <div className="space-y-2.5">
              {pendingItems.map(({ batch, drum }) => (
                <div
                  key={`${batch.id}-${drum.drumNumber}`}
                  className="p-4 rounded-[12px] bg-[#F7F7FB] flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-[13px] font-bold text-[#030229]">{batch.batchNumber}</span>
                      <span className="text-[12px] font-mono font-bold text-[#605BFF]">Drum #{drum.drumNumber}</span>
                      <span
                        className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ${
                          drum.pendingRequestType === 'DAMAGE'
                            ? 'bg-[#FDECEC] text-[#D11A2A]'
                            : 'bg-[#FFF8E7] text-[#D97706]'
                        }`}
                      >
                        {drum.pendingRequestType === 'DAMAGE' ? 'DAMAGED REPORT' : 'REPRINT REQUEST'}
                      </span>
                      {drum.sscc && <span className="text-[11px] font-mono text-[#6E7191]">{drum.sscc}</span>}
                    </div>
                    <div className="text-[12px] text-[#6E7191] mt-1">
                      <strong className="text-[#030229]">Mandatory Reason:</strong> &ldquo;{drum.pendingRequestReason}&rdquo;
                      {drum.pendingDisposition ? ` · Disposition: ${drum.pendingDisposition}` : ''}
                      {drum.pendingRequestedBy ? ` · By ${drum.pendingRequestedBy}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await reviewDrumRequest(batch.id, drum.drumNumber, true);
                        if (ok) {
                          showToast(
                            drum.pendingRequestType === 'REPRINT'
                              ? `Approved 1-time reprint for ${batch.batchNumber} Drum #${drum.drumNumber}.`
                              : `Approved damaged label record for ${batch.batchNumber} Drum #${drum.drumNumber}.`
                          );
                        }
                      }}
                      className="px-3.5 py-2 rounded-[10px] bg-[#2B9A58] hover:bg-[#238249] text-white text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await reviewDrumRequest(batch.id, drum.drumNumber, false, 'Rejected by QA Supervisor');
                        if (ok) showToast(`Rejected ${drum.pendingRequestType} request for Drum #${drum.drumNumber}.`);
                      }}
                      className="px-3.5 py-2 rounded-[10px] bg-[#FDECEC] hover:bg-[#FDECEC]/80 text-[#D11A2A] text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Batch List */}
        <div className="lg:col-span-1 space-y-3.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search batches by number or product..."
              className="w-full pl-10 pr-4 py-2.5 text-[13px] bg-white rounded-[12px] shadow-[0_6px_24px_rgba(11,16,38,0.03)] border border-transparent focus:outline-none focus:border-[#605BFF]/40 focus:ring-2 focus:ring-[#605BFF]/15 text-[#030229] placeholder:text-[#9CA3AF] font-medium transition"
            />
          </div>

          <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-0.5">
            {filtered.map(b => {
              const printed = b.drums.filter(d => d.status === 'Printed').length;
              const isActive = selectedBatch?.id === b.id;
              return (
                <div
                  key={b.id}
                  onClick={() => setSelectedBatch(b)}
                  className={`p-4 rounded-[16px] cursor-pointer transition-all duration-150 ${
                    isActive
                      ? 'bg-[#F4F3FF] ring-2 ring-[#605BFF] shadow-[0_8px_24px_rgba(96,91,255,0.10)]'
                      : 'bg-white shadow-[0_6px_24px_rgba(11,16,38,0.03)] hover:shadow-[0_10px_28px_rgba(11,16,38,0.06)]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className={`font-mono font-bold text-[14px] ${
                        isActive ? 'text-[#605BFF]' : 'text-[#030229]'
                      }`}
                    >
                      {b.batchNumber}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className="text-[12.5px] font-semibold text-[#030229] truncate">
                    {b.productName}
                  </div>
                  <div
                    className={`mt-2.5 pt-2.5 border-t text-[11px] font-mono flex justify-between ${
                      isActive
                        ? 'border-[#605BFF]/15 text-[#605BFF] font-semibold'
                        : 'border-slate-100 text-[#6E7191] font-medium'
                    }`}
                  >
                    <span>
                      Drums: <strong className="text-[#030229]">{b.totalDrums}</strong>
                    </span>
                    <span>
                      Printed: <strong className="text-[#030229]">{printed}</strong>
                    </span>
                    <span>Exp: {b.expiryDate}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Drum Details & Spreadsheet View */}
        <div className="lg:col-span-2">
          {selectedBatch ? (
            <Card noPad>
              <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-[17px] text-[#030229]">
                      {selectedBatch.batchNumber}
                    </span>
                    <StatusBadge status={selectedBatch.status} />
                  </div>
                  <div className="text-[12.5px] text-[#6E7191] font-medium mt-1">
                    {selectedBatch.productName} · {selectedBatch.batchSizeKg} Kg · Exp: {selectedBatch.expiryDate}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {(currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin') &&
                    selectedBatch.status === 'Pending' && (
                      <PrimaryBtn
                        type="button"
                        onClick={() => {
                          authorizeBatch(selectedBatch.id);
                          showToast(`Batch '${selectedBatch.batchNumber}' authorized for printing.`);
                        }}
                        icon={<ShieldCheck className="w-4 h-4" />}
                      >
                        Authorize for Printing
                      </PrimaryBtn>
                    )}
                  {(currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin') &&
                    selectedBatch.status === 'In Progress' && (
                      <button
                        type="button"
                        onClick={() => {
                          completeBatch(selectedBatch.id);
                          showToast(`Batch '${selectedBatch.batchNumber}' marked as Completed.`);
                        }}
                        className="flex items-center gap-1.5 text-[13px] text-white font-semibold bg-[#2B9A58] hover:bg-[#238249] px-4 py-2.5 rounded-[10px] transition active:scale-[0.98]"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Complete Batch (QA Release)
                      </button>
                    )}
                  <SecondaryBtn
                    type="button"
                    onClick={() => openEditBatch(selectedBatch, 'drums')}
                    icon={<SlidersHorizontal className="w-3.5 h-3.5 text-[#605BFF]" />}
                  >
                    Bulk Drum Weights Tool
                  </SecondaryBtn>
                </div>
              </div>

              {/* Main Drum Table */}
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="bg-[#F7F7FB] text-[#6E7191] font-semibold text-[11.5px] sticky top-0 z-10">
                    <tr>
                      <th className="px-5 py-3">Drum #</th>
                      <th className="px-4 py-3">Net Wt (Kg)</th>
                      <th className="px-4 py-3">Gross Wt (Kg)</th>
                      <th className="px-4 py-3">Tare (Kg)</th>
                      <th className="px-4 py-3">Allocated SSCC-18</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100/80">
                    {selectedBatch.drums.map(d => (
                      <tr key={d.drumNumber} className="hover:bg-[#F7F7FB]/80 transition">
                        <td className="px-5 py-3 font-bold text-[#030229] font-mono">#{d.drumNumber}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-[#030229]">{d.netWeight.toFixed(2)}</td>
                        <td className="px-4 py-3 font-mono font-medium text-[#6E7191]">{d.grossWeight.toFixed(2)}</td>
                        <td className="px-4 py-3 font-mono text-[#6E7191]">
                          {(d.tareWeight ?? +(d.grossWeight - d.netWeight).toFixed(2)).toFixed(2)}
                        </td>
                        <td className="px-4 py-3">
                          {d.sscc ? (
                            <span className="text-[11px] font-mono font-semibold text-[#2B9A58] bg-[#E7F6EC] px-2.5 py-1 rounded-[8px]">
                              {d.sscc}
                            </span>
                          ) : (
                            <span className="text-[#6E7191] font-medium bg-[#F7F7F8] px-2.5 py-1 rounded-[8px] text-[11px]">
                              Not allocated
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${drumStatusColor(d.status)}`}>
                            {d.status}
                            {d.reprintCount > 0 ? ` (Reprint #${d.reprintCount})` : ''}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin' || currentUser.role === 'Admin' ? (
                            <button
                              onClick={() => {
                                setWeightDrum(d);
                                setNewNet(d.netWeight);
                                setNewGross(d.grossWeight);
                                setWtReason('');
                              }}
                              className="px-3 py-1.5 text-[11.5px] font-semibold bg-[#F7F7F8] hover:bg-[#EFEFFF] text-[#030229] hover:text-[#605BFF] rounded-[8px] transition"
                            >
                              Edit Wt
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#6E7191] bg-[#F7F7F8] px-2.5 py-1 rounded-[8px] inline-block">
                              QA Lock
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Table Footer with Batch Reconciliation Summary */}
              <div className="px-6 py-4 bg-[#F7F7FB] border-t border-slate-100 text-[12px] flex items-center justify-between flex-wrap gap-2 text-[#6E7191] font-mono">
                <div>
                  Total Drums: <strong className="text-[#030229]">{selectedBatch.totalDrums}</strong> · Total Batch Net:{' '}
                  <strong className="text-[#605BFF]">{selectedBatch.drums.reduce((s, d) => s + d.netWeight, 0).toFixed(2)} Kg</strong>
                </div>
                <div>
                  Total Gross: <strong className="text-[#030229]">{selectedBatch.drums.reduce((s, d) => s + d.grossWeight, 0).toFixed(2)} Kg</strong> · Planned:{' '}
                  <strong className="text-[#030229]">{selectedBatch.batchSizeKg.toFixed(2)} Kg</strong>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="flex items-center justify-center h-48 text-[#9CA3AF] text-sm">
              Select a batch to view drum details
            </Card>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 2-TAB BATCH MODAL: BATCH DETAILS & BULK DRUM WEIGHTS SPREADSHEET     */}
      {/* ==================================================================== */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030229]/35 backdrop-blur-xs p-4">
          <div className="bg-white rounded-[20px] shadow-[0_24px_60px_rgba(3,2,41,0.16)] w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="px-7 pt-6 pb-5 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-[18px] text-[#030229] tracking-[-0.01em]">
                    {batchModalMode === 'create' ? 'Initiate New Production Batch' : `Configure Batch: ${bmNum}`}
                  </h3>
                  <p className="text-[12px] text-[#6E7191] mt-0.5">
                    US FDA 21 CFR Part 11 §11.10 & §11.50 Compliant Multi-Container Manufacturing Lot Configuration
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#F7F7F8] hover:bg-slate-200/70 text-[#6E7191] hover:text-[#030229] flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Navigation Tabs */}
            <div className="px-7 pt-4 pb-2">
              <div className="inline-flex bg-[#F7F7F8] p-1 rounded-[12px] gap-1">
                <button
                  type="button"
                  onClick={() => setBatchModalTab('info')}
                  className={`flex items-center gap-2 px-4 py-2 text-[12.5px] font-semibold rounded-[10px] transition ${
                    batchModalTab === 'info'
                      ? 'bg-white text-[#030229] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                      : 'text-[#6E7191] hover:text-[#030229]'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    batchModalTab === 'info' ? 'bg-[#605BFF] text-white' : 'bg-white text-[#6E7191]'
                  }`}>
                    1
                  </span>
                  Batch Info (Batch Details)
                </button>

                <button
                  type="button"
                  onClick={() => setBatchModalTab('drums')}
                  className={`flex items-center gap-2 px-4 py-2 text-[12.5px] font-semibold rounded-[10px] transition ${
                    batchModalTab === 'drums'
                      ? 'bg-white text-[#030229] shadow-[0_2px_8px_rgba(11,16,38,0.06)]'
                      : 'text-[#6E7191] hover:text-[#030229]'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    batchModalTab === 'drums' ? 'bg-[#605BFF] text-white' : 'bg-white text-[#6E7191]'
                  }`}>
                    2
                  </span>
                  <span className="flex items-center gap-2">
                    Individual Drum Weights &amp; Bulk Fill
                    <span className="px-2 py-0.5 rounded-full bg-[#E7F6EC] text-[#2B9A58] text-[10.5px] font-bold">
                      {modalDrums.length} Drums
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="px-7 py-5 overflow-y-auto flex-1 space-y-5">
              {/* TAB 1: BATCH INFO */}
              {batchModalTab === 'info' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-[12px] bg-[#EFEFFF] text-[#030229] text-[12.5px] flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4 text-[#605BFF] shrink-0" />
                    <span>
                      Define core product identity and target output. Drum weights can be reviewed and mass-populated in <strong>Tab 2 (Individual Drum Weights)</strong>.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                      <FormField label="Select Pharmaceutical Product" required>
                        <Select
                          value={bmProduct}
                          onChange={e => {
                            const pId = e.target.value;
                            setBmProduct(pId);
                          }}
                          required
                        >
                          {products.map(p => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.code}) — {p.pharmacopeia || 'IP'}
                            </option>
                          ))}
                        </Select>
                      </FormField>
                    </div>

                    <FormField label="Unique Batch / Lot Number" required>
                      <Input
                        className="font-mono font-bold text-[#605BFF]"
                        value={bmNum}
                        onChange={e => setBmNum(e.target.value)}
                        placeholder="e.g. BATCH-API-2026-081"
                        required
                      />
                    </FormField>

                    <FormField label="Total Planned Batch Size (Kg)" required>
                      <Input
                        type="number"
                        step="0.01"
                        className="font-mono font-bold"
                        value={bmSize}
                        onChange={e => setBmSize(+e.target.value)}
                        required
                      />
                    </FormField>

                    <FormField label="Number of Physical Drums" required>
                      <Input
                        type="number"
                        min={1}
                        max={500}
                        className="font-mono font-bold"
                        value={bmDrumsCount}
                        onChange={e => handleDrumsCountChange(+e.target.value)}
                        required
                      />
                    </FormField>

                    <FormField label="Default Net Weight per Drum (Kg)" required>
                      <Input
                        type="number"
                        step="0.01"
                        className="font-mono font-bold"
                        value={bmDefaultNet}
                        onChange={e => {
                          const net = +e.target.value;
                          setBmDefaultNet(net);
                          setBmDefaultGross(+(net + 2.2).toFixed(2));
                          setBulkFillNet(net);
                          setBulkFillGross(+(net + 2.2).toFixed(2));
                        }}
                        required
                      />
                    </FormField>

                    <FormField label="Manufacturing Date (Mfg. Date)" required>
                      <Input
                        type="date"
                        value={bmMfg}
                        onChange={e => setBmMfg(e.target.value)}
                        required
                      />
                    </FormField>

                    <FormField label="Expiry Date" required>
                      <Input
                        type="date"
                        value={bmExp}
                        onChange={e => setBmExp(e.target.value)}
                        required
                      />
                    </FormField>

                    <div className="md:col-span-2">
                      <FormField label="Retest Date (Optional GMP Stability Interval)">
                        <Input
                          type="date"
                          value={bmRetest}
                          onChange={e => setBmRetest(e.target.value)}
                        />
                      </FormField>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: INDIVIDUAL DRUM WEIGHTS & BULK FILL TOOL */}
              {batchModalTab === 'drums' && (
                <div className="space-y-4">
                  {/* Top Bar: Bulk Fill Tool */}
                  <div className="p-4 rounded-[14px] bg-[#F7F7FB] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
                        <Scale className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-[13px] font-bold text-[#030229]">
                          Bulk Drum Weight Fill Tool
                        </div>
                        <div className="text-[11.5px] text-[#6E7191]">
                          Populate all container weights across the spreadsheet in one click
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-[#6E7191]">Net:</span>
                        <input
                          type="number"
                          step="0.01"
                          value={bulkFillNet}
                          onChange={e => setBulkFillNet(+e.target.value)}
                          className="w-20 px-2.5 py-1.5 text-xs font-mono font-bold text-[#605BFF] bg-white border border-slate-200 rounded-[8px] text-right focus:outline-none focus:border-[#605BFF]"
                        />
                        <span className="text-xs text-[#6E7191] font-mono">Kg</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-[#6E7191]">Gross:</span>
                        <input
                          type="number"
                          step="0.01"
                          value={bulkFillGross}
                          onChange={e => setBulkFillGross(+e.target.value)}
                          className="w-20 px-2.5 py-1.5 text-xs font-mono font-bold text-[#030229] bg-white border border-slate-200 rounded-[8px] text-right focus:outline-none focus:border-[#605BFF]"
                        />
                        <span className="text-xs text-[#6E7191] font-mono">Kg</span>
                      </div>

                      <button
                        type="button"
                        onClick={handleBulkFillAllDrums}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[#2B9A58] hover:bg-[#238249] text-white text-xs font-semibold transition active:scale-[0.98]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Fill All Drums
                      </button>
                    </div>
                  </div>

                  {/* Feedback on Bulk Fill */}
                  {bulkFillFeedback && (
                    <div className="p-3 rounded-[10px] bg-[#E7F6EC] text-[#2B9A58] text-xs font-semibold flex items-center gap-2 animate-in fade-in">
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{bulkFillFeedback}</span>
                    </div>
                  )}

                  {/* Drum Weights Spreadsheet Grid */}
                  <div className="border border-slate-100 rounded-[14px] overflow-hidden">
                    <div className="max-h-[360px] overflow-y-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#F7F7FB] text-[#6E7191] font-semibold text-[11px] sticky top-0 z-10">
                          <tr>
                            <th className="py-3 px-3 w-16 text-center">Drum #</th>
                            <th className="py-3 px-3">Net Weight (Kg)</th>
                            <th className="py-3 px-3">Gross Weight (Kg)</th>
                            <th className="py-3 px-3">Tare Wt (Kg) [Auto]</th>
                            <th className="py-3 px-3">SSCC-18 Allocation</th>
                            <th className="py-3 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {modalDrums.map(d => (
                            <tr key={d.drumNumber} className="hover:bg-[#F7F7FB]/70 transition">
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-[#030229]">
                                #{d.drumNumber}
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={d.netWeight}
                                  onChange={e => handleDrumCellChange(d.drumNumber, 'netWeight', +e.target.value)}
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold text-[#605BFF] bg-[#F7F7F8] border border-transparent rounded-[8px] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none text-right"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={d.grossWeight}
                                  onChange={e => handleDrumCellChange(d.drumNumber, 'grossWeight', +e.target.value)}
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold text-[#030229] bg-[#F7F7F8] border border-transparent rounded-[8px] focus:bg-white focus:border-[#605BFF]/40 focus:outline-none text-right"
                                />
                              </td>
                              <td className="py-2 px-3 font-mono font-medium text-[#6E7191]">
                                {d.tareWeight.toFixed(2)} Kg
                              </td>
                              <td className="py-2 px-3">
                                {d.sscc ? (
                                  <span className="font-mono text-[11px] font-semibold text-[#2B9A58] bg-[#E7F6EC] px-2 py-0.5 rounded-[6px]">
                                    {d.sscc}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-[#9CA3AF] font-mono italic">
                                    Auto-allocated upon packaging
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <span className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full ${drumStatusColor(d.status)}`}>
                                  {d.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Live GMP Reconciliation Footer */}
                    <div className="px-4 py-3.5 bg-[#F7F7FB] border-t border-slate-100 text-xs flex items-center justify-between flex-wrap gap-3">
                      <div className="flex items-center gap-4 font-mono text-[#6E7191]">
                        <span>
                          Drums: <strong className="text-[#030229]">{modalDrums.length}</strong>
                        </span>
                        <span>
                          Total Net: <strong className="text-[#605BFF]">{calculatedTotalNet.toFixed(2)} Kg</strong>
                        </span>
                        <span>
                          Total Gross: <strong className="text-[#030229]">{calculatedTotalGross.toFixed(2)} Kg</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-[#6E7191]">
                          Planned: <strong className="text-[#030229]">{bmSize.toFixed(2)} Kg</strong>
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-[8px] text-xs font-bold flex items-center gap-1 ${
                            isVarianceAcceptable
                              ? 'bg-[#E7F6EC] text-[#2B9A58]'
                              : 'bg-[#FFF8E7] text-[#D97706]'
                          }`}
                        >
                          {isVarianceAcceptable ? <Check className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                          Variance: {netVariancePct > 0 ? '+' : ''}{netVariancePct.toFixed(2)}% ({netVarianceKg.toFixed(2)} Kg)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Bottom Actions */}
            <div className="bg-[#F7F7FB] px-7 py-4 border-t border-slate-100 flex items-center justify-between">
              <div>
                {batchModalTab === 'drums' ? (
                  <SecondaryBtn
                    type="button"
                    onClick={() => setBatchModalTab('info')}
                    icon={<ArrowLeft className="w-3.5 h-3.5" />}
                  >
                    Back to Batch Info
                  </SecondaryBtn>
                ) : (
                  <span className="text-xs text-[#6E7191] font-medium">
                    Step 1 of 2: Define Batch Details
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <SecondaryBtn
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                >
                  Cancel
                </SecondaryBtn>

                {batchModalTab === 'info' ? (
                  <PrimaryBtn
                    type="button"
                    onClick={() => setBatchModalTab('drums')}
                    icon={<ArrowRight className="w-3.5 h-3.5" />}
                  >
                    Proceed to Drum Weights
                  </PrimaryBtn>
                ) : (
                  <button
                    type="button"
                    onClick={handleSaveBatchModal}
                    className="flex items-center gap-1.5 px-5 py-2.5 text-[13px] font-semibold text-white bg-[#2B9A58] hover:bg-[#238249] rounded-[10px] transition active:scale-[0.98]"
                  >
                    <Save className="w-4 h-4" />
                    {batchModalMode === 'create' ? 'Save & Generate Drum Matrix' : 'Save Drum Weight Changes'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* QUICK SINGLE DRUM WEIGHT OVERRIDE MODAL                              */}
      {/* ==================================================================== */}
      {weightDrum && (
        <Modal
          onClose={() => setWeightDrum(null)}
          title={`Supervisor Weight Override — Drum #${weightDrum.drumNumber}`}
          subtitle="Authorized QA scale amendment — logged permanently in 21 CFR Part 11 audit trail"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3.5">
              <FormField label="Revised Net Weight (Kg)" required>
                <Input
                  type="number"
                  step="0.01"
                  className="font-mono font-bold text-[#605BFF]"
                  value={newNet}
                  onChange={e => setNewNet(+e.target.value)}
                  required
                />
              </FormField>
              <FormField label="Revised Gross Weight (Kg)" required>
                <Input
                  type="number"
                  step="0.01"
                  className="font-mono font-bold"
                  value={newGross}
                  onChange={e => setNewGross(+e.target.value)}
                  required
                />
              </FormField>
            </div>
            <FormField label="Mandatory Reason for Amendment" required>
              <textarea
                rows={3}
                value={wtReason}
                onChange={e => setWtReason(e.target.value)}
                placeholder="e.g. Re-weighed on calibrated secondary precision scale, partial tail drum adjustment"
                className="w-full px-4 py-2.5 text-[13px] border border-transparent rounded-[10px] bg-[#F7F7F8] text-[#030229] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#605BFF]/40 focus:ring-2 focus:ring-[#605BFF]/15 resize-none transition"
                required
              />
            </FormField>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <SecondaryBtn
                type="button"
                onClick={() => setWeightDrum(null)}
              >
                Cancel
              </SecondaryBtn>
              <PrimaryBtn type="button" onClick={handleSingleWeightSave} icon={<Scale className="w-4 h-4" />}>
                Authorize Override
              </PrimaryBtn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
