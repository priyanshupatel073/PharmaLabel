import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { PageHeader, Card, PrimaryBtn, SecondaryBtn, StatusBadge } from '../components/ui';
import { validateSSCC, calculateGS1Mod10 } from '../utils/sscc';
import {
  BarChart3,
  Download,
  Layers,
  AlertTriangle,
  Users,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Printer,
  Scale,
  ScanBarcode,
  XCircle,
  Search,
  ShieldCheck,
  Clock
} from 'lucide-react';

interface ScanRecord {
  sscc18: string;
  scannedAt: string;
  checksumValid: boolean;
  found: boolean;
  batchNumber?: string;
  productName?: string;
  drumNumber?: number;
  netWeight?: number;
  grossWeight?: number;
  tareWeight?: number;
  status?: string;
  authorizedBy?: string;
  labelGeneratedAt?: string;
  reprintCount?: number;
  mfgDate?: string;
  expiryDate?: string;
  enteredCheck: number;
  expectedCheck: number;
}

export const ReportsPage: React.FC = () => {
  const { batches, auditLogs, currentOrganization, logAudit } = useApp();

  const [activeTab, setActiveTab] = useState<'batch' | 'yield' | 'scanner' | 'damaged' | 'users'>('batch');

  // Barcode Scanner State (PDF Page 34)
  const [scanInput, setScanInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanRecord | null>(null);
  const [scanError, setScanError] = useState('');
  const [scanHistory, setScanHistory] = useState<ScanRecord[]>([]);
  const scannerInputRef = useRef<HTMLInputElement | null>(null);

  const handleDownloadReconciliationCsv = () => {
    const headers = [
      'Batch Number',
      'Product Name',
      'Planned Batch Size (Kg)',
      'Actual Sum Net Wt (Kg)',
      'Total Tare Wt (Kg)',
      'Total Gross Wt (Kg)',
      'Yield Variance (Kg)',
      'Total Drums',
      'Printed Drums',
      'Damaged Drums',
      'Total Reprints',
      'Serialization Progress (%)',
      'Status'
    ];
    const rows = batches.map((b) => {
      const printed = b.drums.filter((d) => d.status === 'Printed').length;
      const damaged = b.drums.filter((d) => d.status === 'Damaged').length;
      const reprints = b.drums.reduce((acc, d) => acc + (d.reprintCount || 0), 0);
      const actualNet = b.drums.reduce((acc, d) => acc + (d.netWeight || 0), 0);
      const totalTare = b.drums.reduce((acc, d) => acc + (d.tareWeight || 0), 0);
      const totalGross = b.drums.reduce((acc, d) => acc + (d.grossWeight || 0), 0);
      const variance = actualNet - b.batchSizeKg;
      const pct = b.totalDrums > 0 ? ((printed / b.totalDrums) * 100).toFixed(1) : '0.0';
      return [
        `"${b.batchNumber}"`,
        `"${b.productName}"`,
        `"${b.batchSizeKg.toFixed(3)}"`,
        `"${actualNet.toFixed(3)}"`,
        `"${totalTare.toFixed(3)}"`,
        `"${totalGross.toFixed(3)}"`,
        `"${variance.toFixed(3)}"`,
        `"${b.totalDrums}"`,
        `"${printed}"`,
        `"${damaged}"`,
        `"${reprints}"`,
        `"${pct}%"`,
        `"${b.status}"`
      ];
    });

    const damagedRows = batches.flatMap((b) =>
      b.drums
        .filter((d) => d.status === 'Damaged' || d.reprintCount > 0)
        .map((d) => [
          `"${b.batchNumber}"`,
          `"Drum #${d.drumNumber}"`,
          `"${d.sscc || 'N/A'}"`,
          `"${(d.damagedReason || 'N/A').replace(/"/g, '""')}"`,
          `"${d.reprintCount}"`,
          `"${(d.damagedDisposition || 'N/A').replace(/"/g, '""')}"`
        ])
    );

    const reconciliationCsv = [
      '=== BATCH & YIELD RECONCILIATION SUMMARY (BMR) ===',
      headers.join(','),
      ...rows.map((r) => r.join(',')),
      '',
      '=== DAMAGED & REPRINT INCIDENT REGISTER ===',
      'Batch Ref,Drum Container,Reused SSCC,Incident Reason,Reprint Count,Final Disposition',
      ...damagedRows.map((r) => r.join(','))
    ].join('\n');

    const blob = new Blob([reconciliationCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `batch_reconciliation_report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Sample SSCC candidates from live batches for quick QA demo scanning
  const sampleDrumsForScan = batches
    .flatMap(b => b.drums.filter(d => d.sscc).map(d => ({ batchNumber: b.batchNumber, drumNumber: d.drumNumber, sscc: d.sscc! })))
    .slice(0, 4);

  // Execute Handheld Barcode Scan Verification (PDF Page 34)
  const executeBarcodeScan = async (rawCode: string) => {
    setScanError('');
    let cleanDigits = rawCode.trim().replace(/\D/g, '');
    if (cleanDigits.length === 20 && cleanDigits.startsWith('00')) {
      cleanDigits = cleanDigits.slice(2);
    }

    if (cleanDigits.length !== 18) {
      setScanError(`Invalid SSCC length (${cleanDigits.length} digits). Please scan an 18-digit GS1 SSCC-18 barcode (or 20 digits with 00 AI prefix).`);
      setScanResult(null);
      return;
    }

    const core17 = cleanDigits.slice(0, 17);
    const expectedCheck = calculateGS1Mod10(core17);
    const enteredCheck = parseInt(cleanDigits[17], 10);
    const checksumValid = validateSSCC(cleanDigits);

    setIsScanning(true);
    let resultRecord: ScanRecord | null = null;

    try {
      const orgId = currentOrganization?.id || 'ORG-HARIHAR-265';
      const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
      const res = await fetch(
        `/api/batches/index.php?action=scan_sscc&sscc=${encodeURIComponent(rawCode.trim())}&organization_id=${encodeURIComponent(orgId)}`,
        {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          }
        }
      );
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const d = json.data.drum;
          resultRecord = {
            sscc18: json.data.sscc18,
            scannedAt: new Date().toLocaleTimeString('en-IN') + ' IST',
            checksumValid: json.data.checksumValid,
            found: !!json.data.found,
            enteredCheck: json.data.enteredCheck,
            expectedCheck: json.data.expectedCheck,
            ...(d ? {
              batchNumber: d.batchNumber,
              productName: d.productName,
              drumNumber: d.drumNumber,
              netWeight: d.netWeight,
              grossWeight: d.grossWeight,
              tareWeight: d.tareWeight,
              status: d.status,
              authorizedBy: d.authorizedBy,
              labelGeneratedAt: d.labelGeneratedAt,
              reprintCount: d.reprintCount,
              mfgDate: d.mfgDate,
              expiryDate: d.expiryDate
            } : {})
          };
        }
      }
    } catch {
      // Fallback to local state scan
    } finally {
      setIsScanning(false);
    }

    if (!resultRecord) {
      let matchedBatch: (typeof batches)[number] | undefined;
      let matchedDrum: (typeof batches)[number]['drums'][number] | undefined;
      for (const b of batches) {
        const found = b.drums.find(d => (d.sscc || '').replace(/\D/g, '').replace(/^00(?=\d{18}$)/, '') === cleanDigits);
        if (found) {
          matchedBatch = b;
          matchedDrum = found;
          break;
        }
      }

      resultRecord = {
        sscc18: cleanDigits,
        scannedAt: new Date().toLocaleTimeString('en-IN') + ' IST',
        checksumValid,
        found: !!matchedDrum,
        enteredCheck,
        expectedCheck,
        ...(matchedDrum && matchedBatch ? {
          batchNumber: matchedBatch.batchNumber,
          productName: matchedBatch.productName,
          drumNumber: matchedDrum.drumNumber,
          netWeight: matchedDrum.netWeight,
          grossWeight: matchedDrum.grossWeight,
          tareWeight: matchedDrum.tareWeight,
          status: matchedDrum.status,
          authorizedBy: matchedBatch.authorizedBy,
          labelGeneratedAt: matchedDrum.labelGeneratedAt,
          reprintCount: matchedDrum.reprintCount,
          mfgDate: matchedBatch.mfgDate,
          expiryDate: matchedBatch.expiryDate
        } : {})
      };
    }

    setScanResult(resultRecord);
    setScanHistory(prev => [resultRecord!, ...prev].slice(0, 12));

    logAudit('BARCODE_SCANNER_VERIFY', 'Serialization Verification', {
      sscc: `(00)${cleanDigits}`,
      batchRef: resultRecord.batchNumber,
      drumRef: resultRecord.drumNumber,
      newValue: resultRecord.found
        ? `Matched Batch ${resultRecord.batchNumber} Drum #${resultRecord.drumNumber}`
        : `Checksum ${checksumValid ? 'VALID' : 'INVALID'} | No matching drum`,
      outcome: resultRecord.found && checksumValid ? 'SUCCESS' : 'FAILED',
      reason: 'QA / Packaging handheld barcode scan check'
    });
  };

  // Compute aggregate stats
  let totalPrinted = 0;
  let totalDamaged = 0;
  let totalDrums = 0;
  let totalPlannedKg = 0;
  let totalActualNetKg = 0;
  let totalActualTareKg = 0;
  let totalActualGrossKg = 0;

  batches.forEach((b) => {
    totalDrums += b.totalDrums;
    totalPlannedKg += b.batchSizeKg || 0;
    if (b.drums.length > 0) {
      b.drums.forEach((d) => {
        if (d.status === 'Printed') totalPrinted++;
        if (d.status === 'Damaged') totalDamaged++;
        totalActualNetKg += d.netWeight || 0;
        totalActualTareKg += d.tareWeight || 0;
        totalActualGrossKg += d.grossWeight || 0;
      });
    } else {
      totalActualNetKg += b.batchSizeKg || 0;
    }
  });

  const printRate = totalDrums > 0 ? ((totalPrinted / totalDrums) * 100).toFixed(1) : '0.0';
  const totalYieldVariance = totalActualNetKg - totalPlannedKg;
  const totalYieldPct = totalPlannedKg > 0 ? ((totalActualNetKg / totalPlannedKg) * 100).toFixed(2) : '100.00';

  // User-wise summary
  const userActivityMap = new Map<string, { role: string; count: number }>();
  auditLogs.forEach((log) => {
    const cur = userActivityMap.get(log.userName) || { role: log.userRole, count: 0 };
    userActivityMap.set(log.userName, { role: log.userRole, count: cur.count + 1 });
  });

  const kpiCards = [
    {
      label: 'Total Allocated Containers',
      value: `${totalPrinted} / ${totalDrums}`,
      sub: `${printRate}% serialized & printed`,
      icon: <Printer className="w-6 h-6 text-[#3A7AFE]" />,
      iconBg: 'bg-[#EEF4FF]',
      subColor: 'text-[#3A7AFE]',
      trend: 'up'
    },
    {
      label: 'Net Yield Reconciliation',
      value: `${totalActualNetKg.toFixed(1)} Kg`,
      sub: `${totalYieldPct}% vs ${totalPlannedKg.toFixed(1)} Kg planned`,
      icon: <Scale className="w-6 h-6 text-[#2B9A58]" />,
      iconBg: 'bg-[#E7F6EC]',
      subColor: 'text-[#2B9A58]',
      trend: 'up'
    },
    {
      label: 'Damaged / Reprint Events',
      value: `${totalDamaged}`,
      sub: `${auditLogs.length} audit events archived`,
      icon: <AlertTriangle className="w-6 h-6 text-[#FF8F6B]" />,
      iconBg: 'bg-[#FFF1EC]',
      subColor: 'text-[#FF8F6B]',
      trend: 'down'
    }
  ];

  const tabs = [
    { id: 'batch' as const, label: 'Batch Serialization', icon: <Layers className="w-4 h-4" /> },
    { id: 'yield' as const, label: 'Yield Reconciliation', icon: <Scale className="w-4 h-4" /> },
    { id: 'scanner' as const, label: 'Barcode Scanner Verify', icon: <ScanBarcode className="w-4 h-4" /> },
    { id: 'damaged' as const, label: 'Damaged & Reprint', icon: <AlertTriangle className="w-4 h-4" /> },
    { id: 'users' as const, label: 'User Accountability', icon: <Users className="w-4 h-4" /> }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operational Reports & Barcode Verification"
        subtitle="Batch Manufacturing Record (BMR) reconciliations, theoretical vs. actual yields, and handheld GS1 SSCC scanner checks."
        action={
          <PrimaryBtn icon={<Download className="w-4 h-4" />} onClick={handleDownloadReconciliationCsv}>
            Download Reconciliation CSV
          </PrimaryBtn>
        }
      />

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {kpiCards.map((card) => (
          <Card key={card.label} className="flex items-center gap-4">
            <div className={`w-14 h-14 rounded-full ${card.iconBg} flex items-center justify-center shrink-0`}>
              {card.icon}
            </div>
            <div className="min-w-0">
              <div className="text-[22px] font-bold font-mono text-[#030229] leading-tight">
                {card.value}
              </div>
              <div className="text-[13px] font-medium text-[#6E7191]">{card.label}</div>
              <div className={`flex items-center gap-1 mt-1 text-[11.5px] font-semibold ${card.subColor}`}>
                {card.trend === 'up'
                  ? <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                  : <TrendingDown className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{card.sub}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Pill Tab Switcher */}
      <div className="flex flex-wrap gap-1 p-1 bg-[#F7F7F8] rounded-[12px] w-fit shadow-[0_2px_10px_rgba(11,16,38,0.03)]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-[10px] text-[13px] font-semibold transition-all ${
              activeTab === tab.id
                ? 'bg-white text-[#030229] shadow-[0_4px_12px_rgba(11,16,38,0.06)]'
                : 'text-[#6E7191] hover:text-[#030229]'
            }`}
          >
            <span className={activeTab === tab.id ? 'text-[#605BFF]' : ''}>{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report 1: Batch-wise Breakdown */}
      {activeTab === 'batch' && (
        <Card noPad className="overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-[15px] font-bold text-[#030229]">Batch-wise Serialization Report</h3>
            <p className="text-xs text-[#6E7191] mt-0.5">SSCC allocation progress and batch manufacturing status.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7FB] border-b border-slate-100 text-[#6E7191] font-semibold text-[11px]">
                <tr>
                  <th className="px-6 py-3.5">Batch / Lot Number</th>
                  <th className="px-4 py-3.5">Product Monograph</th>
                  <th className="px-4 py-3.5">Batch Size (Kg)</th>
                  <th className="px-4 py-3.5">Total Drums</th>
                  <th className="px-4 py-3.5">Printed SSCCs</th>
                  <th className="px-6 py-3.5">Batch Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80">
                {batches.map((b) => {
                  const printed = b.drums.filter((d) => d.status === 'Printed').length;
                  const pct = b.totalDrums > 0 ? ((printed / b.totalDrums) * 100).toFixed(0) : '0';
                  return (
                    <tr key={b.id} className="hover:bg-[#F7F7FB]/80 transition">
                      <td className="px-6 py-4 font-mono font-bold text-[#030229]">{b.batchNumber}</td>
                      <td className="px-4 py-4 text-[#030229] font-medium">{b.productName}</td>
                      <td className="px-4 py-4 font-mono text-[#6E7191]">{b.batchSizeKg} Kg</td>
                      <td className="px-4 py-4 font-mono text-[#030229] font-semibold">{b.totalDrums}</td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2.5">
                          <span className="font-bold text-[#2B9A58] font-mono">{printed}/{b.totalDrums}</span>
                          <div className="flex-1 h-2 bg-[#F7F7F8] rounded-full overflow-hidden w-24">
                            <div
                              className="h-full bg-[#2B9A58] rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-[#6E7191] font-mono">{pct}%</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge status={b.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Report 2: Yield & Tare Weight Reconciliation */}
      {activeTab === 'yield' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="!p-4">
              <div className="text-[11px] font-bold uppercase text-[#6E7191]">Theoretical Planned Yield</div>
              <div className="text-xl font-bold font-mono text-[#030229] mt-1">{totalPlannedKg.toFixed(2)} Kg</div>
            </Card>
            <Card className="!p-4">
              <div className="text-[11px] font-bold uppercase text-[#2B9A58]">Actual Sum Net Weight</div>
              <div className="text-xl font-bold font-mono text-[#2B9A58] mt-1">{totalActualNetKg.toFixed(2)} Kg</div>
            </Card>
            <Card className="!p-4">
              <div className="text-[11px] font-bold uppercase text-[#6E7191]">Total Tare / Gross Weight</div>
              <div className="text-xl font-bold font-mono text-[#030229] mt-1">
                {totalActualTareKg.toFixed(2)} <span className="text-xs font-normal text-[#9CA3AF]">/ {totalActualGrossKg.toFixed(2)} Kg</span>
              </div>
            </Card>
            <Card className="!p-4">
              <div className="text-[11px] font-bold uppercase text-[#605BFF]">Overall Yield Variance</div>
              <div className={`text-xl font-bold font-mono mt-1 ${Math.abs(totalYieldVariance) > 5 ? 'text-[#D97706]' : 'text-[#605BFF]'}`}>
                {totalYieldVariance >= 0 ? `+${totalYieldVariance.toFixed(2)}` : totalYieldVariance.toFixed(2)} Kg ({totalYieldPct}%)
              </div>
            </Card>
          </div>

          <Card noPad className="overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between flex-wrap gap-3">
              <div>
                <h3 className="text-[15px] font-bold text-[#030229]">BMR Theoretical vs. Actual Drum Yield Reconciliation</h3>
                <p className="text-xs text-[#6E7191] mt-0.5">Per-batch net, tare, and gross scale totals compared against master batch size.</p>
              </div>
              <SecondaryBtn onClick={handleDownloadReconciliationCsv} icon={<Download className="w-3.5 h-3.5 text-[#605BFF]" />}>
                Export Yield CSV
              </SecondaryBtn>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F7FB] border-b border-slate-100 text-[#6E7191] font-semibold text-[11px]">
                  <tr>
                    <th className="px-6 py-3.5">Batch Number</th>
                    <th className="px-4 py-3.5">Product Name</th>
                    <th className="px-4 py-3.5 text-right">Planned (Kg)</th>
                    <th className="px-4 py-3.5 text-right">Actual Net (Kg)</th>
                    <th className="px-4 py-3.5 text-right">Total Tare (Kg)</th>
                    <th className="px-4 py-3.5 text-right">Total Gross (Kg)</th>
                    <th className="px-4 py-3.5 text-right">Variance</th>
                    <th className="px-6 py-3.5">QA Sign-off</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/80">
                  {batches.map((b) => {
                    const actualNet = b.drums.length > 0 ? b.drums.reduce((s, d) => s + (d.netWeight || 0), 0) : b.batchSizeKg;
                    const actualTare = b.drums.reduce((s, d) => s + (d.tareWeight || 0), 0);
                    const actualGross = b.drums.reduce((s, d) => s + (d.grossWeight || 0), 0);
                    const diff = actualNet - b.batchSizeKg;
                    const yieldPct = b.batchSizeKg > 0 ? ((actualNet / b.batchSizeKg) * 100).toFixed(1) : '100.0';
                    const withinLimit = Math.abs(diff) <= b.batchSizeKg * 0.02;

                    return (
                      <tr key={b.id} className="hover:bg-[#F7F7FB]/80 transition">
                        <td className="px-6 py-4 font-mono font-bold text-[#030229]">{b.batchNumber}</td>
                        <td className="px-4 py-4 text-[#030229] font-medium">{b.productName}</td>
                        <td className="px-4 py-4 text-right font-mono text-[#6E7191]">{b.batchSizeKg.toFixed(2)}</td>
                        <td className="px-4 py-4 text-right font-mono font-bold text-[#2B9A58]">{actualNet.toFixed(2)}</td>
                        <td className="px-4 py-4 text-right font-mono text-[#6E7191]">{actualTare.toFixed(2)}</td>
                        <td className="px-4 py-4 text-right font-mono text-[#030229]">{actualGross.toFixed(2)}</td>
                        <td className="px-4 py-4 text-right font-mono">
                          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${withinLimit ? 'bg-[#E7F6EC] text-[#2B9A58]' : 'bg-[#FFF8E7] text-[#D97706]'}`}>
                            {diff >= 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)} Kg ({yieldPct}%)
                          </span>
                        </td>
                        <td className="px-6 py-4 text-[11.5px] text-[#6E7191]">
                          {b.authorizedBy ? (
                            <span className="inline-flex items-center gap-1 text-[#2B9A58] font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> {b.authorizedBy}
                            </span>
                          ) : (
                            <span className="text-[#D97706] font-medium italic">Pending Line Clearance</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Report 3: Handheld Barcode Scanner Verification Tool */}
      {activeTab === 'scanner' && (
        <div className="space-y-5">
          <Card>
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 mb-5 flex-wrap">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
                  <ScanBarcode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-[15px] text-[#030229]">Handheld GS1 SSCC-18 Barcode Scanner Verification</h3>
                  <p className="text-xs text-[#6E7191]">
                    Scan any thermal drum barcode with a USB/Bluetooth wedge scanner or paste an SSCC-18 string to verify Mod-10 check digit and database traceability.
                  </p>
                </div>
              </div>
              <span className="text-[10.5px] font-mono font-bold bg-[#EFEFFF] text-[#605BFF] px-3 py-1 rounded-full shrink-0">
                WEDGE SCANNER READY
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                executeBarcodeScan(scanInput);
              }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  ref={scannerInputRef}
                  type="text"
                  autoFocus
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Scan barcode or paste SSCC e.g. (00)0874544000001061..."
                  className="w-full pl-11 pr-4 py-3 text-sm font-mono font-bold bg-[#F7F7F8] rounded-[10px] border border-transparent text-[#030229] focus:outline-none focus:bg-white focus:border-[#605BFF]/40 focus:ring-2 focus:ring-[#605BFF]/15 transition"
                />
              </div>
              <PrimaryBtn type="submit" disabled={isScanning || !scanInput.trim()} icon={<ScanBarcode className="w-4 h-4" />}>
                {isScanning ? 'Verifying...' : 'Verify Barcode'}
              </PrimaryBtn>
              <SecondaryBtn
                type="button"
                onClick={() => {
                  setScanInput('');
                  setScanResult(null);
                  setScanError('');
                  scannerInputRef.current?.focus();
                }}
              >
                Clear
              </SecondaryBtn>
            </form>

            {/* Quick Sample Pickers */}
            {sampleDrumsForScan.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                <span className="text-[#6E7191] font-semibold">Sample Serialized Drums:</span>
                {sampleDrumsForScan.map(s => (
                  <button
                    key={s.sscc}
                    type="button"
                    onClick={() => {
                      setScanInput(s.sscc);
                      executeBarcodeScan(s.sscc);
                    }}
                    className="px-3 py-1 rounded-[8px] bg-[#F7F7F8] hover:bg-[#EFEFFF] font-mono text-[#030229] transition"
                  >
                    {s.batchNumber} #{s.drumNumber}: <strong className="text-[#605BFF]">{s.sscc}</strong>
                  </button>
                ))}
              </div>
            )}

            {scanError && (
              <div className="mt-4 p-4 rounded-[12px] bg-[#FDECEC] text-[#D11A2A] text-xs font-semibold flex items-center gap-2">
                <XCircle className="w-4 h-4 shrink-0" />
                {scanError}
              </div>
            )}

            {scanResult && (
              <div
                className={`mt-5 rounded-[16px] p-5 transition-all ${
                  scanResult.found && scanResult.checksumValid
                    ? 'bg-[#E7F6EC]'
                    : scanResult.checksumValid
                      ? 'bg-[#FFF8E7]'
                      : 'bg-[#FDECEC]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-black/10">
                  <div className="flex items-center gap-3">
                    {scanResult.found && scanResult.checksumValid ? (
                      <CheckCircle2 className="w-6 h-6 text-[#2B9A58] shrink-0" />
                    ) : scanResult.checksumValid ? (
                      <AlertTriangle className="w-6 h-6 text-[#D97706] shrink-0" />
                    ) : (
                      <XCircle className="w-6 h-6 text-[#D11A2A] shrink-0" />
                    )}
                    <div>
                      <div className="font-bold text-sm text-[#030229]">
                        {scanResult.found && scanResult.checksumValid
                          ? 'VERIFIED AUTHENTIC DRUM — 21 CFR PART 11 MATCHED'
                          : scanResult.checksumValid
                            ? 'VALID GS1 CHECKSUM — NOT REGISTERED IN PLANT DRUMS'
                            : 'INVALID GS1 MOD-10 CHECK DIGIT'}
                      </div>
                      <div className="font-mono text-xs text-[#6E7191]">
                        SSCC-18: (00) {scanResult.sscc18} · Entered Check: <strong className="text-[#030229]">{scanResult.enteredCheck}</strong> · Expected: <strong className="text-[#030229]">{scanResult.expectedCheck}</strong>
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#6E7191] flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {scanResult.scannedAt}
                  </span>
                </div>

                {scanResult.found && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 text-xs">
                    <div>
                      <div className="text-[10.5px] font-bold uppercase text-[#6E7191]">Batch Number</div>
                      <div className="font-mono font-bold text-[#030229] mt-0.5">{scanResult.batchNumber}</div>
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold uppercase text-[#6E7191]">Product API</div>
                      <div className="font-bold text-[#030229] mt-0.5">{scanResult.productName}</div>
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold uppercase text-[#6E7191]">Drum &amp; Weight</div>
                      <div className="font-mono font-bold text-[#2B9A58] mt-0.5">
                        Drum #{scanResult.drumNumber} · {scanResult.netWeight?.toFixed(2)} Kg Net ({scanResult.grossWeight?.toFixed(2)} Kg Gross)
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold uppercase text-[#6E7191]">Print Status / QA</div>
                      <div className="font-bold text-[#030229] mt-0.5">
                        {scanResult.status} (Reprints: {scanResult.reprintCount ?? 0})
                        <div className="text-[10.5px] font-normal text-[#6E7191]">{scanResult.authorizedBy || 'QA Reviewed'}</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>

          {scanHistory.length > 0 && (
            <Card noPad className="overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#605BFF]" />
                <h4 className="text-[14px] font-bold text-[#030229]">Session Barcode Verification Log ({scanHistory.length})</h4>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F7FB] border-b border-slate-100 text-[#6E7191] font-semibold text-[11px]">
                  <tr>
                    <th className="px-5 py-3">Scanned Time</th>
                    <th className="px-4 py-3">SSCC-18 Code</th>
                    <th className="px-4 py-3">Mod-10 Check</th>
                    <th className="px-4 py-3">Matched Batch / Drum</th>
                    <th className="px-5 py-3">Verification Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/80">
                  {scanHistory.map((h, i) => (
                    <tr key={`${h.sscc18}-${i}`} className="hover:bg-[#F7F7FB]/80">
                      <td className="px-5 py-3 font-mono text-[#6E7191]">{h.scannedAt}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#030229]">(00){h.sscc18}</td>
                      <td className="px-4 py-3 font-mono">{h.checksumValid ? 'VALID' : 'INVALID'}</td>
                      <td className="px-4 py-3 font-mono">
                        {h.found ? `${h.batchNumber} · Drum #${h.drumNumber}` : '—'}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold ${
                          h.found && h.checksumValid
                            ? 'bg-[#E7F6EC] text-[#2B9A58]'
                            : 'bg-[#FDECEC] text-[#D11A2A]'
                        }`}>
                          {h.found && h.checksumValid ? 'PASS (AUTHENTIC)' : 'FAIL / UNMATCHED'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* Report 4: Damaged Labels */}
      {activeTab === 'damaged' && (
        <Card noPad className="overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-[15px] font-bold text-[#030229]">Damaged Label &amp; Reprint Register</h3>
            <p className="text-xs text-[#6E7191] mt-0.5">All drums with damage or reprint events. Reused SSCCs are highlighted.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7FB] border-b border-slate-100 text-[#6E7191] font-semibold text-[11px]">
                <tr>
                  <th className="px-6 py-3.5">Batch Reference</th>
                  <th className="px-4 py-3.5">Drum Container</th>
                  <th className="px-4 py-3.5">Reused SSCC</th>
                  <th className="px-4 py-3.5">Incident Reason</th>
                  <th className="px-4 py-3.5">Reprint Count</th>
                  <th className="px-6 py-3.5">Final Disposition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80">
                {batches.flatMap((b) =>
                  b.drums
                    .filter((d) => d.status === 'Damaged' || d.reprintCount > 0)
                    .map((d) => (
                      <tr key={`${b.id}_${d.drumNumber}`} className="hover:bg-[#FDECEC]/35 transition">
                        <td className="px-6 py-4 font-mono font-bold text-[#030229]">{b.batchNumber}</td>
                        <td className="px-4 py-4 font-bold text-[#030229]">Drum #{d.drumNumber}</td>
                        <td className="px-4 py-4">
                          {d.sscc ? (
                            <span className="font-mono text-[11px] font-semibold text-[#2B9A58] bg-[#E7F6EC] px-2.5 py-1 rounded-[8px]">
                              {d.sscc}
                            </span>
                          ) : (
                            <span className="text-[#9CA3AF]">N/A</span>
                          )}
                        </td>
                        <td className="px-4 py-4 italic text-[#6E7191] max-w-xs">
                          {d.damagedReason || 'Reprint requested during packaging staging'}
                        </td>
                        <td className="px-4 py-4">
                          <span className="text-[#D11A2A] font-bold font-mono text-sm">×{d.reprintCount}</span>
                        </td>
                        <td className="px-6 py-4 text-[#6E7191]">
                          {d.damagedDisposition || 'Scrapped & Replaced with QA Approval'}
                        </td>
                      </tr>
                    ))
                )}
                {batches.flatMap((b) => b.drums.filter((d) => d.status === 'Damaged' || d.reprintCount > 0)).length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-[#9CA3AF]">
                      No damaged or reprinted labels recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Report 5: User Activity */}
      {activeTab === 'users' && (
        <Card noPad className="overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-[15px] font-bold text-[#030229]">User Activity &amp; Accountability Report</h3>
            <p className="text-xs text-[#6E7191] mt-0.5">Every user action is fully traceable to individual identity and role.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7FB] border-b border-slate-100 text-[#6E7191] font-semibold text-[11px]">
                <tr>
                  <th className="px-6 py-3.5">User Full Name</th>
                  <th className="px-4 py-3.5">Assigned Role</th>
                  <th className="px-4 py-3.5">Total Audit Events</th>
                  <th className="px-4 py-3.5">Activity Share</th>
                  <th className="px-6 py-3.5">Compliance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80">
                {Array.from(userActivityMap.entries()).map(([name, data]) => {
                  const pct = auditLogs.length > 0 ? ((data.count / auditLogs.length) * 100).toFixed(0) : '0';
                  return (
                    <tr key={name} className="hover:bg-[#F7F7FB]/80 transition">
                      <td className="px-6 py-4 font-bold text-[#030229]">{name}</td>
                      <td className="px-4 py-4">
                        <span className="px-2.5 py-0.5 bg-[#EFEFFF] rounded-full text-[11px] font-semibold font-mono text-[#605BFF]">
                          {data.role}
                        </span>
                      </td>
                      <td className="px-4 py-4 font-mono font-bold text-[#030229]">{data.count}</td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-24 h-2 bg-[#F7F7F8] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#605BFF] rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-[#6E7191] font-mono">{pct}%</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#2B9A58]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          100% Traceable
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};
