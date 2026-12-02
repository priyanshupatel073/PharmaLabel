import React, { useEffect, useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/ui';
import {
  Layers, Barcode, ArrowRight, Printer, FileCheck,
  CheckCircle2, ShieldCheck, Package, Clock, RotateCcw,
  Scale, Calendar, MoreHorizontal
} from 'lucide-react';

export const DashboardPage: React.FC = () => {
  const {
    currentUser, setActiveTab,
    batches, products, templates, auditLogs,
    companySettings, currentOrganization
  } = useApp();

  const [serverAuditCount, setServerAuditCount] = useState<number | null>(null);
  const [serverLogs, setServerLogs] = useState<typeof auditLogs>([]);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const currentHour = new Date().getHours();
  const greeting =
    currentHour < 12
      ? 'Good Morning'
      : currentHour < 17
        ? 'Good Afternoon'
        : 'Good Evening';

  // Fetch server audit stats & logs for live analytics accuracy
  useEffect(() => {
    setServerAuditCount(null);
    setServerLogs([]);
    const orgId = currentOrganization?.id || 'ORG-HARIHAR-265';
    const token = localStorage.getItem('pharmalabel_token') || localStorage.getItem('token') || '';
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    fetch(`/api/audit/logs.php?organization_id=${encodeURIComponent(orgId)}&limit=150`, { headers })
      .then(res => res.json())
      .then(json => {
        if (json.success && json.data) {
          if (typeof json.data.statistics?.audit_entries === 'number') {
            setServerAuditCount(json.data.statistics.audit_entries);
          }
          if (Array.isArray(json.data.logs)) {
            setServerLogs(json.data.logs);
          }
        }
      })
      .catch(() => {});
  }, [currentOrganization?.id]);

  // Real-time production calculations
  const activeProductsCount = products.filter(p => p.status === 'Active').length;
  const totalBatchesCount = batches.length;
  const pendingBatchesCount = batches.filter(b => b.status === 'Pending').length;
  const inProgressBatchesCount = batches.filter(b => b.status === 'In Progress').length;
  const completedBatchesCount = batches.filter(b => b.status === 'Completed').length;
  const cancelledBatchesCount = batches.filter(b => b.status === 'Cancelled').length;

  const pendingProducts = products.filter(p => p.status === 'Pending Approval');
  const pendingTemplates = templates.filter(t => t.status === 'In Review');
  const totalPending = pendingProducts.length + pendingTemplates.length;

  let totalPrinted = 0;
  let totalDamaged = 0;
  let totalDrums = 0;
  let totalReprints = 0;
  let totalNetWeightKg = 0;
  let totalGrossWeightKg = 0;

  batches.forEach(b => {
    totalDrums += b.totalDrums;
    if (b.drums.length > 0) {
      b.drums.forEach(d => {
        if (d.status === 'Printed') totalPrinted++;
        if (d.status === 'Damaged') totalDamaged++;
        totalReprints += d.reprintCount || 0;
        totalNetWeightKg += d.netWeight || 0;
        totalGrossWeightKg += d.grossWeight || 0;
      });
    } else {
      totalNetWeightKg += b.batchSizeKg || 0;
    }
  });

  const pendingDrumsCount = Math.max(0, totalDrums - totalPrinted - totalDamaged);

  // Top 6 KPI Summary Cards styled cleanly like Base SaaS Dashboard.png
  const kpiCards = [
    {
      title: 'Active Products',
      value: activeProductsCount,
      sub: `${products.length} total monographs`,
      icon: Package,
      circleBg: 'bg-[#EEF4FF]',
      iconColor: 'text-[#5B93FF]'
    },
    {
      title: 'Total Batches',
      value: totalBatchesCount,
      sub: `${inProgressBatchesCount} in progress`,
      icon: Layers,
      circleBg: 'bg-[#EFEFFF]',
      iconColor: 'text-[#605BFF]'
    },
    {
      title: 'Labels Printed',
      value: totalPrinted,
      sub: `of ${totalDrums} drum units`,
      icon: Printer,
      circleBg: 'bg-[#E7F6EC]',
      iconColor: 'text-[#2B9A58]'
    },
    {
      title: 'Pending Batches',
      value: pendingBatchesCount,
      sub: 'Awaiting line clearance',
      icon: Clock,
      circleBg: 'bg-[#FFF8E7]',
      iconColor: 'text-[#F59E0B]'
    },
    {
      title: 'Completed',
      value: completedBatchesCount,
      sub: 'Released for dispatch',
      icon: CheckCircle2,
      circleBg: 'bg-[#E9F8F1]',
      iconColor: 'text-[#26B87A]'
    },
    {
      title: 'Reprints',
      value: totalReprints,
      sub: `${totalDamaged} damaged reported`,
      icon: RotateCcw,
      circleBg: 'bg-[#FFF1EC]',
      iconColor: 'text-[#FF8F6B]'
    }
  ];

  // Top Products by Labels Printed
  const topProductsByLabels = useMemo(() => {
    const map = new Map<string, { name: string; printed: number; totalDrums: number; netKg: number }>();
    products.forEach(p => {
      map.set(p.name, { name: p.name, printed: 0, totalDrums: 0, netKg: 0 });
    });
    batches.forEach(b => {
      const existing = map.get(b.productName) || { name: b.productName, printed: 0, totalDrums: 0, netKg: 0 };
      const bPrinted = b.drums.filter(d => d.status === 'Printed').length;
      const bNetKg = b.drums.length > 0
        ? b.drums.reduce((s, d) => s + (d.netWeight || 0), 0)
        : (b.batchSizeKg || 0);
      existing.printed += bPrinted;
      existing.totalDrums += b.totalDrums;
      existing.netKg += bNetKg;
      map.set(b.productName, existing);
    });
    return Array.from(map.values())
      .sort((a, b) => b.printed - a.printed || b.totalDrums - a.totalDrums)
      .slice(0, 4);
  }, [batches, products]);

  // Batch Status Donut Ring (Base Analytics.png style)
  const statusBreakdown = useMemo(() => {
    const items = [
      { label: 'Completed', count: completedBatchesCount, color: '#605BFF', dot: 'bg-[#605BFF]' },
      { label: 'In Progress', count: inProgressBatchesCount, color: '#5B93FF', dot: 'bg-[#5B93FF]' },
      { label: 'Pending', count: pendingBatchesCount, color: '#FFD66B', dot: 'bg-[#FFD66B]' },
      { label: 'Cancelled', count: cancelledBatchesCount, color: '#FF8F6B', dot: 'bg-[#FF8F6B]' }
    ];
    const total = Math.max(totalBatchesCount, 1);
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let accumOffset = 0;

    const arcs = items
      .filter(i => i.count > 0)
      .map(i => {
        const dashLength = (i.count / total) * circumference;
        const offset = accumOffset;
        accumOffset += dashLength;
        return { ...i, dashArray: `${Math.max(4, dashLength)} ${circumference}`, dashOffset: -offset };
      });

    const pct = totalDrums > 0 ? Math.round((totalPrinted / totalDrums) * 100) : 0;
    return { items, arcs, radius, circumference, total: totalBatchesCount, pct };
  }, [completedBatchesCount, inProgressBatchesCount, pendingBatchesCount, cancelledBatchesCount, totalBatchesCount, totalDrums, totalPrinted]);

  // Trailing 6 Months Print Activity (Spline Curve Chart matching Reports card in Dashboard.png)
  const monthlyPrintActivity = useMemo(() => {
    const now = new Date();
    const months: { key: string; label: string; prints: number }[] = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short' });
      months.push({ key, label, prints: 0 });
    }

    const bucketMap = new Map(months.map(m => [m.key, m]));
    batches.forEach(b => {
      const monthKey = (b.mfgDate || b.createdAt || '').slice(0, 7);
      const bucket = bucketMap.get(monthKey);
      if (bucket) {
        bucket.prints += b.drums.filter(d => d.status === 'Printed').length;
      } else if (months.length > 0) {
        months[months.length - 1].prints += b.drums.filter(d => d.status === 'Printed').length;
      }
    });

    const mergedLogs = serverLogs.length > 0 ? serverLogs : auditLogs;
    mergedLogs.forEach(l => {
      if (l.action === 'PRINT_DRUM_LABELS' || l.action === 'LABEL_PRINTED') {
        const key = (l.timestamp || '').slice(0, 7);
        const bucket = bucketMap.get(key);
        if (bucket) bucket.prints += 1;
      }
    });

    const maxPrints = Math.max(...months.map(m => m.prints), 10);
    return { months, maxPrints };
  }, [batches, auditLogs, serverLogs]);

  // Build smooth SVG spline path
  const chartCoords = useMemo(() => {
    const w = 560;
    const h = 190;
    const padX = 28;
    const padY = 24;
    const pts = monthlyPrintActivity.months.map((m, idx) => {
      const x = padX + (idx * (w - padX * 2)) / Math.max(monthlyPrintActivity.months.length - 1, 1);
      const ratio = m.prints / monthlyPrintActivity.maxPrints;
      const y = h - padY - ratio * (h - padY * 2);
      return { x, y, ...m };
    });

    let d = '';
    pts.forEach((p, i) => {
      if (i === 0) {
        d += `M ${p.x} ${p.y}`;
      } else {
        const prev = pts[i - 1];
        const cx = (prev.x + p.x) / 2;
        d += ` C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
      }
    });
    const areaD = pts.length > 0 ? `${d} L ${pts[pts.length - 1].x} ${h - 10} L ${pts[0].x} ${h - 10} Z` : '';
    return { w, h, pts, d, areaD };
  }, [monthlyPrintActivity]);

  const combinedRecentLogs = serverLogs.length > 0 ? serverLogs : auditLogs;
  const displayAuditTotal = serverAuditCount ?? auditLogs.length;
  const activeHoverIdx = hoveredMonthIdx ?? (chartCoords.pts.length - 1);
  const activePt = chartCoords.pts[activeHoverIdx];

  return (
    <div className="space-y-6">
      {/* Header Row matching Base Dashboard.png */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#030229] tracking-tight">
            {greeting}, {currentUser.name.split(' ')[0]}
          </h1>
          <p className="text-[13px] text-[#6E7191] mt-1 font-medium">
            Manufacturing overview for <strong className="text-[#030229]">{currentOrganization?.name || companySettings.companyName || 'Plant Workspace'}</strong>
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Date Chip matching Dashboard.png */}
          <div className="bg-white px-4 py-2.5 rounded-[12px] shadow-card text-xs font-semibold text-[#030229] flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-[#605BFF]" />
            <span>{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
          </div>

          {currentUser.role === 'Supervisor' && totalPending > 0 && (
            <button
              onClick={() => setActiveTab('products')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-[12px] bg-[#FFF4E5] text-[#D97706] text-xs font-bold shadow-card hover:bg-amber-100 transition"
            >
              <FileCheck className="w-4 h-4" />
              <span>{totalPending} Pending Approvals</span>
            </button>
          )}

          {currentUser.role === 'Operator' && (
            <button
              onClick={() => setActiveTab('printing')}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#605BFF] hover:bg-[#4B45E5] text-white rounded-[10px] text-xs font-bold shadow-[0_6px_18px_rgba(96,91,255,0.24)] transition"
            >
              <Printer className="w-4 h-4" />
              <span>Open Printing Station</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards Strip (Base SaaS Pastel Circle Badges) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-5">
        {kpiCards.map(c => {
          const Icon = c.icon;
          return (
            <div
              key={c.title}
              className="bg-white rounded-[16px] shadow-card card-lift p-5 flex items-center gap-4"
            >
              <div className={`w-12 h-12 rounded-full ${c.circleBg} flex items-center justify-center shrink-0`}>
                <Icon className={`w-5 h-5 ${c.iconColor}`} />
              </div>
              <div className="min-w-0">
                <div className="text-2xl font-extrabold text-[#030229] leading-none">{c.value}</div>
                <div className="text-xs font-semibold text-[#6E7191] mt-1.5 truncate">{c.title}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Batch Production Totals Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white rounded-[16px] shadow-card p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-[#6E7191] uppercase tracking-wider">Total Containers</div>
            <div className="text-lg font-extrabold text-[#030229] mt-0.5">{totalDrums.toLocaleString()} Drums</div>
            <div className="text-[11px] text-[#6E7191]">{totalPrinted} printed · {pendingDrumsCount} ready</div>
          </div>
        </div>

        <div className="bg-white rounded-[16px] shadow-card p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-[#E7F6EC] text-[#2B9A58] flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-[#6E7191] uppercase tracking-wider">Total Net Weight</div>
            <div className="text-lg font-extrabold text-[#030229] mt-0.5">
              {totalNetWeightKg.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KG
            </div>
            <div className="text-[11px] text-[#6E7191]">Calibrated net API quantity</div>
          </div>
        </div>

        <div className="bg-white rounded-[16px] shadow-card p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-[#FFF8E7] text-[#F59E0B] flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-[#6E7191] uppercase tracking-wider">Total Gross Weight</div>
            <div className="text-lg font-extrabold text-[#030229] mt-0.5">
              {totalGrossWeightKg.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KG
            </div>
            <div className="text-[11px] text-[#6E7191]">Includes container tare</div>
          </div>
        </div>

        <div className="bg-white rounded-[16px] shadow-card p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-[#EEF4FF] text-[#5B93FF] flex items-center justify-center shrink-0">
            <Barcode className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#6E7191] uppercase tracking-wider">Next SSCC Ref</div>
            <div className="text-lg font-extrabold font-mono text-[#605BFF] mt-0.5">
              #{companySettings.nextSerialReference.toString().padStart(5, '0')}
            </div>
            <div className="text-[11px] text-[#6E7191] truncate">Prefix: {companySettings.gs1CompanyPrefix || 'Not set'}</div>
          </div>
        </div>
      </div>

      {/* Main Analytics Row matching Base Dashboard.png (8 col Reports Spline + 4 col Donut) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 cols: Monthly Print Activity Smooth Gradient Spline */}
        <div className="lg:col-span-7 bg-white rounded-[18px] shadow-card p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-[#030229] text-base">Print Activity Reports</h3>
              <p className="text-xs text-[#6E7191] mt-0.5">Trailing 6-month serialized label output</p>
            </div>
            <button
              onClick={() => setActiveTab('reports')}
              className="text-xs font-bold text-[#605BFF] hover:underline flex items-center gap-1"
            >
              <span>Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="relative w-full">
            {activePt && (
              <div className="mb-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] bg-[#030229] text-white text-xs font-bold shadow-md">
                <span className="text-[#9CA3AF] font-medium">{activePt.label}:</span>
                <span>{activePt.prints} Labels Printed</span>
              </div>
            )}
            <svg viewBox={`0 0 ${chartCoords.w} ${chartCoords.h}`} className="w-full h-52 overflow-visible">
              <defs>
                <linearGradient id="baseSplineStroke" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#5B93FF" />
                  <stop offset="50%" stopColor="#9E5BFF" />
                  <stop offset="100%" stopColor="#FF6B9D" />
                </linearGradient>
                <linearGradient id="baseSplineFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#605BFF" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#605BFF" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0.25, 0.5, 0.75, 1].map((g) => (
                <line
                  key={g}
                  x1={20}
                  x2={chartCoords.w - 20}
                  y1={20 + g * (chartCoords.h - 40)}
                  y2={20 + g * (chartCoords.h - 40)}
                  stroke="#F1F5F9"
                  strokeWidth="1"
                />
              ))}

              {chartCoords.areaD && <path d={chartCoords.areaD} fill="url(#baseSplineFill)" />}
              {chartCoords.d && (
                <path
                  d={chartCoords.d}
                  fill="none"
                  stroke="url(#baseSplineStroke)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              )}

              {chartCoords.pts.map((pt, i) => (
                <g
                  key={pt.key}
                  onMouseEnter={() => setHoveredMonthIdx(i)}
                  className="cursor-pointer"
                >
                  <circle cx={pt.x} cy={pt.y} r={hoveredMonthIdx === i ? 6 : 4.5} fill="#FFFFFF" stroke="#605BFF" strokeWidth="2.5" />
                  <text x={pt.x} y={chartCoords.h - 2} textAnchor="middle" className="fill-[#6E7191] text-[10px] font-semibold">
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Right 5 cols: Batch Status Analytics Donut */}
        <div className="lg:col-span-5 bg-white rounded-[18px] shadow-card p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-[#030229] text-base">Batch Analytics</h3>
              <p className="text-xs text-[#6E7191] mt-0.5">QA release lifecycle breakdown</p>
            </div>
            <button
              onClick={() => setActiveTab('batches')}
              className="w-8 h-8 rounded-full hover:bg-[#F7F7FB] flex items-center justify-center text-[#6E7191]"
              title="Open Batch Management"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-center my-2">
            <div className="relative w-44 h-44 flex items-center justify-center">
              <svg width="176" height="176" viewBox="0 0 150 150" className="-rotate-90">
                <circle cx="75" cy="75" r={statusBreakdown.radius} fill="transparent" stroke="#F4F4F8" strokeWidth="16" />
                {statusBreakdown.arcs.map((arc) => (
                  <circle
                    key={arc.label}
                    cx="75"
                    cy="75"
                    r={statusBreakdown.radius}
                    fill="transparent"
                    stroke={arc.color}
                    strokeWidth="16"
                    strokeDasharray={arc.dashArray}
                    strokeDashoffset={arc.dashOffset}
                    strokeLinecap="round"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <div className="text-2xl font-extrabold text-[#030229] leading-none">{statusBreakdown.pct}%</div>
                <div className="text-[11px] font-semibold text-[#6E7191] mt-1">{statusBreakdown.total} Batches</div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-3">
            {statusBreakdown.items.map(item => (
              <div key={item.label} className="flex items-center gap-2 text-xs">
                <span className={`w-2.5 h-2.5 rounded-full ${item.dot}`} />
                <span className="font-semibold text-[#030229]">{item.label}</span>
                <span className="text-[#6E7191] font-bold">({item.count})</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row matching Base Dashboard.png (Recent Batches Table + Top Products & Activity) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Batches Table */}
        <div className="lg:col-span-7 bg-white rounded-[18px] shadow-card p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-bold text-[#030229] text-base">Recent Batches</h3>
              <p className="text-xs text-[#6E7191] mt-0.5">Latest manufacturing packaging lots</p>
            </div>
            <button
              onClick={() => setActiveTab('batches')}
              className="text-xs font-bold text-[#605BFF] hover:underline flex items-center gap-1"
            >
              <span>Manage All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {batches.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#6E7191]">
              No batches created yet. Start by adding a product and creating your first batch.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-separate border-spacing-y-2">
                <thead>
                  <tr className="text-[11px] font-bold text-[#6E7191]">
                    <th className="pb-2 pl-3">Batch No</th>
                    <th className="pb-2">Product</th>
                    <th className="pb-2">Printed</th>
                    <th className="pb-2">Net Qty</th>
                    <th className="pb-2 pr-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.slice(0, 5).map(b => {
                    const bPrinted = b.drums.filter(d => d.status === 'Printed').length;
                    return (
                      <tr
                        key={b.id}
                        onClick={() => setActiveTab('batches')}
                        className="bg-[#F7F7FB]/70 hover:bg-[#F4F3FF] cursor-pointer transition rounded-xl"
                      >
                        <td className="py-3 pl-3 font-mono text-xs font-bold text-[#030229] rounded-l-xl">
                          {b.batchNumber}
                        </td>
                        <td className="py-3 text-xs font-semibold text-[#030229] max-w-[180px] truncate">
                          {b.productName}
                        </td>
                        <td className="py-3">
                          <span className="px-2.5 py-1 rounded-lg bg-[#E6F7FF] text-[#0EA5E9] text-[11px] font-bold font-mono">
                            {bPrinted}/{b.totalDrums}
                          </span>
                        </td>
                        <td className="py-3 text-xs font-semibold text-[#6E7191]">
                          {b.batchSizeKg} KG
                        </td>
                        <td className="py-3 pr-3 text-right rounded-r-xl">
                          <StatusBadge status={b.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Products + Recent Audit Activity */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-[18px] shadow-card p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-[#030229] text-base">Top API Products</h3>
              <button
                onClick={() => setActiveTab('products')}
                className="text-xs font-bold text-[#605BFF] hover:underline"
              >
                View Catalog
              </button>
            </div>
            <div className="space-y-3.5">
              {topProductsByLabels.map((item, idx) => {
                const bgTints = ['bg-[#EEF4FF] text-[#5B93FF]', 'bg-[#EFEFFF] text-[#605BFF]', 'bg-[#E7F6EC] text-[#2B9A58]', 'bg-[#FFF8E7] text-[#F59E0B]'];
                return (
                  <div key={item.name} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 ${bgTints[idx % bgTints.length]}`}>
                        <Package className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#030229] truncate">{item.name}</div>
                        <div className="text-[11px] text-[#6E7191]">{item.netKg.toFixed(1)} KG total</div>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-[#030229] font-mono shrink-0">
                      {item.printed}/{item.totalDrums}
                    </span>
                  </div>
                );
              })}
              {topProductsByLabels.length === 0 && (
                <div className="text-xs text-[#6E7191] py-4 text-center">No product label data available yet.</div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-[18px] shadow-card p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#605BFF]" />
                <h3 className="font-bold text-[#030229] text-sm">Recent Audit Trail ({displayAuditTotal})</h3>
              </div>
              <button onClick={() => setActiveTab('audit')} className="text-xs text-[#605BFF] hover:underline font-bold">
                See all
              </button>
            </div>
            <div className="space-y-2.5 max-h-44 overflow-y-auto pr-1">
              {combinedRecentLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-3 text-xs py-1.5 border-b border-slate-50 last:border-0">
                  <div className="min-w-0">
                    <div className="font-bold text-[#030229] truncate">{log.action.replace(/_/g, ' ')}</div>
                    <div className="text-[10px] text-[#6E7191] truncate">{log.userName} · {log.module}</div>
                  </div>
                  <span className="text-[10px] font-mono text-[#9CA3AF] shrink-0">{(log.timestamp || '').slice(0, 16)}</span>
                </div>
              ))}
              {combinedRecentLogs.length === 0 && (
                <div className="text-xs text-[#6E7191] text-center py-3">No recent activity logged yet.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
