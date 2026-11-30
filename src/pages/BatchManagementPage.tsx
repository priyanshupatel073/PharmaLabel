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
    if (status === 'Printed') return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    if (status === 'Damaged') return 'bg-rose-100 text-rose-800 border-rose-300';
    return 'bg-slate-100 text-slate-600 border-slate-300';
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

      {/* Page Header matching PDF Page 4 */}
      <PageHeader
        title="Batch & Drum Management"
        subtitle="Configure bulk manufacturing lots, 2-tab drum container weights, and 21 CFR Part 11 QA line clearance."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCreateBatch}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b2b52] hover:bg-[#081e39] text-white text-xs font-bold shadow-xs transition active:scale-95"
            >
              <Plus className="w-4 h-4 text-[#0088ff]" />
              New Batch
            </button>
            {selectedBatch && (
              <>
                <button
                  type="button"
                  onClick={() => openEditBatch(selectedBatch, 'info')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-xs transition"
                >
                  <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                  Edit Batch
                </button>
                <button
                  type="button"
                  onClick={() => openEditBatch(selectedBatch, 'drums')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 hover:bg-blue-100 text-[#0d3b75] text-xs font-bold shadow-xs transition"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#0088ff]" />
                  Edit Drum Weights
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                fetchBatches();
                showToast('Refreshed batches from database.');
              }}
              title="Refresh batches from database"
              className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition"
            >
              <RefreshCw className="w-4 h-4 text-slate-500" />
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Batch List */}
        <div className="lg:col-span-1 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search batches by number or product..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0088ff]/30 text-slate-800 font-medium"
            />
          </div>

          <div className="space-y-2">
            {filtered.map(b => {
              const printed = b.drums.filter(d => d.status === 'Printed').length;
              const isActive = selectedBatch?.id === b.id;
              return (
                <div
                  key={b.id}
                  onClick={() => setSelectedBatch(b)}
                  className={`p-4 rounded-2xl cursor-pointer transition-all duration-150 ${
                    isActive
                      ? 'bg-blue-50/90 border-2 border-[#0088ff] shadow-sm ring-1 ring-[#0088ff]/20'
                      : 'bg-white border border-slate-200 hover:border-slate-300 hover:shadow-card'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`font-mono font-black text-sm ${
                        isActive ? 'text-[#0d3b75]' : 'text-slate-900'
                      }`}
                    >
                      {b.batchNumber}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <div
                    className={`text-[11px] font-bold truncate ${
                      isActive ? 'text-slate-800' : 'text-slate-700'
                    }`}
                  >
                    {b.productName}
                  </div>
                  <div
                    className={`mt-2 pt-2 border-t text-[11px] font-mono flex justify-between ${
                      isActive
                        ? 'border-blue-200 text-[#0d3b75] font-bold'
                        : 'border-slate-200 text-slate-600 font-semibold'
                    }`}
                  >
                    <span>
                      Drums: <strong>{b.totalDrums}</strong>
                    </span>
                    <span>
                      Printed: <strong>{printed}</strong>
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
              <div className="p-5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-3 bg-slate-50/50">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-base text-slate-900">
                      {selectedBatch.batchNumber}
                    </span>
                    <StatusBadge status={selectedBatch.status} />
                  </div>
                  <div className="text-xs text-slate-600 font-medium mt-0.5">
                    {selectedBatch.productName} · {selectedBatch.batchSizeKg} Kg · Exp: {selectedBatch.expiryDate}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {(currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin') &&
                    selectedBatch.status === 'Pending' && (
                      <button
                        onClick={() => {
                          authorizeBatch(selectedBatch.id);
                          showToast(`Batch '${selectedBatch.batchNumber}' authorized for printing.`);
                        }}
                        className="flex items-center gap-1.5 text-xs text-white font-bold bg-[#0088ff] hover:bg-[#0070d6] px-3.5 py-1.5 rounded-xl border border-blue-600 shadow-sm transition active:scale-95"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-white" /> Authorize for Printing (Line Clearance)
                      </button>
                    )}
                  {(currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin') &&
                    selectedBatch.status === 'In Progress' && (
                      <button
                        onClick={() => {
                          completeBatch(selectedBatch.id);
                          showToast(`Batch '${selectedBatch.batchNumber}' marked as Completed.`);
                        }}
                        className="flex items-center gap-1.5 text-xs text-white font-bold bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 rounded-xl border border-emerald-700 shadow-sm transition active:scale-95"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-white" /> Complete Batch (QA Release)
                      </button>
                    )}
                  <button
                    onClick={() => openEditBatch(selectedBatch, 'drums')}
                    className="flex items-center gap-1.5 text-xs text-[#0d3b75] font-bold bg-white hover:bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-300 shadow-xs transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#0088ff]" />
                    Bulk Drum Weights Tool
                  </button>
                </div>
              </div>

              {/* Main Drum Table */}
              <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0b2b52] text-white font-bold uppercase tracking-wider text-[10px] sticky top-0 z-10">
                    <tr>
                      <th className="px-4 py-2.5">Drum #</th>
                      <th className="px-4 py-2.5">Net Wt (Kg)</th>
                      <th className="px-4 py-2.5">Gross Wt (Kg)</th>
                      <th className="px-4 py-2.5">Tare (Kg)</th>
                      <th className="px-4 py-2.5">Allocated SSCC-18</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedBatch.drums.map(d => (
                      <tr key={d.drumNumber} className="hover:bg-slate-50 transition">
                        <td className="px-4 py-2.5 font-bold text-slate-900 font-mono">#{d.drumNumber}</td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{d.netWeight.toFixed(2)}</td>
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-700">{d.grossWeight.toFixed(2)}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-500">
                          {(d.tareWeight ?? +(d.grossWeight - d.netWeight).toFixed(2)).toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5">
                          {d.sscc ? (
                            <span className="text-[11px] font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                              {d.sscc}
                            </span>
                          ) : (
                            <span className="text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded text-[10px] border border-slate-200">
                              Not allocated
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${drumStatusColor(d.status)}`}>
                            {d.status}
                            {d.reprintCount > 0 ? ` (Reprint #${d.reprintCount})` : ''}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin' || currentUser.role === 'Admin' ? (
                            <button
                              onClick={() => {
                                setWeightDrum(d);
                                setNewNet(d.netWeight);
                                setNewGross(d.grossWeight);
                                setWtReason('');
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold border border-slate-300 bg-white hover:bg-slate-100 rounded-lg text-slate-800 shadow-xs transition"
                            >
                              Edit Wt
                            </button>
                          ) : (
                            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md inline-block">
                              🔒 QA Lock
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Table Footer with Batch Reconciliation Summary */}
              <div className="p-3.5 bg-slate-50 border-t border-slate-200 text-xs flex items-center justify-between flex-wrap gap-2 text-slate-700 font-medium font-mono">
                <div>
                  Total Drums: <strong>{selectedBatch.totalDrums}</strong> | Total Batch Net: <strong>{selectedBatch.drums.reduce((s, d) => s + d.netWeight, 0).toFixed(2)} Kg</strong>
                </div>
                <div>
                  Total Gross: <strong>{selectedBatch.drums.reduce((s, d) => s + d.grossWeight, 0).toFixed(2)} Kg</strong> | Planned: <strong>{selectedBatch.batchSizeKg.toFixed(2)} Kg</strong>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="flex items-center justify-center h-48 text-slate-400 text-sm">
              Select a batch to view drum details
            </Card>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 2-TAB BATCH MODAL: BATCH DETAILS & BULK DRUM WEIGHTS SPREADSHEET     */}
      {/* (Implements Old Software Specification: Pages 17 & 18)               */}
      {/* ==================================================================== */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="bg-[#0b2b52] text-white px-6 py-4 flex items-center justify-between border-b border-[#1a3d69]">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#0088ff]" />
                  {batchModalMode === 'create' ? 'Initiate New Production Batch' : `Configure Batch: ${bmNum}`}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  US FDA 21 CFR Part 11 §11.10 & §11.50 Compliant Multi-Container Manufacturing Lot Configuration
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Navigation Tabs (PDF Pages 17 & 18) */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-3 gap-2">
              <button
                type="button"
                onClick={() => setBatchModalTab('info')}
                className={`flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-t-lg transition border-t border-l border-r ${
                  batchModalTab === 'info'
                    ? 'bg-white text-[#0d3b75] border-slate-200 border-b-white -mb-px shadow-xs'
                    : 'bg-transparent text-slate-500 border-transparent hover:text-slate-800'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-[#0088ff]/10 text-[#0088ff] flex items-center justify-center text-[10px] font-black">
                  1
                </span>
                Batch Info (Batch Details)
              </button>

              <button
                type="button"
                onClick={() => setBatchModalTab('drums')}
                className={`flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-t-lg transition border-t border-l border-r ${
                  batchModalTab === 'drums'
                    ? 'bg-white text-[#0d3b75] border-slate-200 border-b-white -mb-px shadow-xs'
                    : 'bg-transparent text-slate-500 border-transparent hover:text-slate-800'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center text-[10px] font-black">
                  2
                </span>
                <span className="flex items-center gap-1.5">
                  Individual Drum Weights &amp; Bulk Fill
                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    {modalDrums.length} Drums
                  </span>
                </span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              {/* ============================================================ */}
              {/* TAB 1: BATCH INFO                                            */}
              {/* ============================================================ */}
              {batchModalTab === 'info' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-[#0d3b75] text-xs flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#0088ff] shrink-0" />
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
                        className="font-mono font-bold text-[#0d3b75]"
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

              {/* ============================================================ */}
              {/* TAB 2: INDIVIDUAL DRUM WEIGHTS & BULK FILL TOOL (PDF Page 18)*/}
              {/* ============================================================ */}
              {batchModalTab === 'drums' && (
                <div className="space-y-4">
                  {/* Top Bar: Bulk Fill Tool (Matching Screenshot/PDF Page 18) */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Scale className="w-5 h-5 text-[#0088ff]" />
                      <div>
                        <div className="text-xs font-bold text-[#0d3b75]">
                          Bulk Drum Weight Fill Tool
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Populate all container weights across the spreadsheet in one click
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-600">Net:</span>
                        <input
                          type="number"
                          step="0.01"
                          value={bulkFillNet}
                          onChange={e => setBulkFillNet(+e.target.value)}
                          className="w-20 px-2.5 py-1 text-xs font-mono font-bold text-[#0d3b75] bg-white border border-slate-300 rounded-lg text-right focus:outline-blue-500"
                        />
                        <span className="text-xs text-slate-500 font-mono">Kg</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-600">Gross:</span>
                        <input
                          type="number"
                          step="0.01"
                          value={bulkFillGross}
                          onChange={e => setBulkFillGross(+e.target.value)}
                          className="w-20 px-2.5 py-1 text-xs font-mono font-bold text-[#0d3b75] bg-white border border-slate-300 rounded-lg text-right focus:outline-blue-500"
                        />
                        <span className="text-xs text-slate-500 font-mono">Kg</span>
                      </div>

                      <button
                        type="button"
                        onClick={handleBulkFillAllDrums}
                        className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition active:scale-95"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Fill All Drums
                      </button>
                    </div>
                  </div>

                  {/* Feedback on Bulk Fill */}
                  {bulkFillFeedback && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2 animate-in fade-in">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{bulkFillFeedback}</span>
                    </div>
                  )}

                  {/* Drum Weights Spreadsheet Grid */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                    <div className="max-h-[380px] overflow-y-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#0b2b52] text-white font-bold uppercase tracking-wider text-[10px] sticky top-0 z-10">
                          <tr>
                            <th className="py-2.5 px-3 w-16 text-center">Drum #</th>
                            <th className="py-2.5 px-3">Net Weight (Kg) ✎</th>
                            <th className="py-2.5 px-3">Gross Weight (Kg) ✎</th>
                            <th className="py-2.5 px-3">Tare Wt (Kg) [Auto]</th>
                            <th className="py-2.5 px-3">SSCC-18 Allocation</th>
                            <th className="py-2.5 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {modalDrums.map(d => (
                            <tr key={d.drumNumber} className="hover:bg-blue-50/40 transition">
                              <td className="py-2 px-3 text-center font-mono font-bold text-slate-800 bg-slate-50/50">
                                #{d.drumNumber}
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={d.netWeight}
                                  onChange={e => handleDrumCellChange(d.drumNumber, 'netWeight', +e.target.value)}
                                  className="w-24 px-2 py-1 text-xs font-mono font-bold text-[#0d3b75] bg-white border border-slate-300 rounded focus:border-[#0088ff] focus:ring-1 focus:ring-[#0088ff] text-right"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={d.grossWeight}
                                  onChange={e => handleDrumCellChange(d.drumNumber, 'grossWeight', +e.target.value)}
                                  className="w-24 px-2 py-1 text-xs font-mono font-bold text-slate-800 bg-white border border-slate-300 rounded focus:border-[#0088ff] focus:ring-1 focus:ring-[#0088ff] text-right"
                                />
                              </td>
                              <td className="py-2 px-3 font-mono font-medium text-slate-600">
                                {d.tareWeight.toFixed(2)} Kg
                              </td>
                              <td className="py-2 px-3">
                                {d.sscc ? (
                                  <span className="font-mono text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    {d.sscc}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-400 font-mono italic">
                                    Auto-allocated upon packaging
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${drumStatusColor(d.status)}`}>
                                  {d.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Live GMP Reconciliation Footer */}
                    <div className="p-3.5 bg-slate-50 border-t border-slate-200 text-xs flex items-center justify-between flex-wrap gap-3">
                      <div className="flex items-center gap-4 font-mono text-slate-700">
                        <span>
                          Drums: <strong>{modalDrums.length}</strong>
                        </span>
                        <span>
                          Total Net: <strong className="text-[#0d3b75]">{calculatedTotalNet.toFixed(2)} Kg</strong>
                        </span>
                        <span>
                          Total Gross: <strong>{calculatedTotalGross.toFixed(2)} Kg</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-slate-600">
                          Planned: <strong>{bmSize.toFixed(2)} Kg</strong>
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                            isVarianceAcceptable
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                        >
                          {isVarianceAcceptable ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                          Variance: {netVariancePct > 0 ? '+' : ''}{netVariancePct.toFixed(2)}% ({netVarianceKg.toFixed(2)} Kg)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Bottom Actions */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex items-center justify-between">
              <div>
                {batchModalTab === 'drums' ? (
                  <button
                    type="button"
                    onClick={() => setBatchModalTab('info')}
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Batch Info
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">
                    Step 1 of 2: Define Batch Details
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition"
                >
                  Cancel
                </button>

                {batchModalTab === 'info' ? (
                  <button
                    type="button"
                    onClick={() => setBatchModalTab('drums')}
                    className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#0088ff] hover:bg-[#0070d6] rounded-xl shadow-xs transition active:scale-95"
                  >
                    Proceed to Drum Weights
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSaveBatchModal}
                    className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#27783d] hover:bg-[#1f6331] rounded-xl shadow-xs transition active:scale-95"
                  >
                    <Save className="w-3.5 h-3.5" />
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
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Revised Net Weight (Kg)" required>
                <Input
                  type="number"
                  step="0.01"
                  className="font-mono font-bold text-[#0d3b75]"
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
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-slate-50/70 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-[#0088ff]/30 resize-none"
                required
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setWeightDrum(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl transition"
              >
                Cancel
              </button>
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
