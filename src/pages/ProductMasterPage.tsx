import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Product } from '../types';
import { Search, Plus, Edit3, FileCheck2, CheckCircle, Eye, RefreshCw, CheckCircle2, Package } from 'lucide-react';
import { PageHeader, Card, PrimaryBtn, SecondaryBtn, StatusBadge, Modal, Drawer, FormField, Input, Select } from '../components/ui';

export const ProductMasterPage: React.FC = () => {
  const { products, currentUser, companySettings, addProduct, updateProduct, approveProductChange, fetchProducts } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('q') ?? '';
  const setSearch = (val: string) => {
    setSearchParams(val ? { q: val } : {}, { replace: true });
  };
  const [pharmFilter, setPharmFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [modalTab, setModalTab] = useState<'general' | 'regulatory' | 'custom'>('general');
  const [changeReason, setChangeReason] = useState('');
  const [diffProduct, setDiffProduct] = useState<Product | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const defaultMfgLic = companySettings.mfgLicenseNumber || '';

  const [form, setForm] = useState<Omit<Product, 'id' | 'status'>>({
    name: '',
    code: '',
    apiName: '',
    brandName: '',
    gtin14: '',
    mfgLicenseNumber: defaultMfgLic,
    storageConditions: 'Store below 25°C in well-closed containers.',
    ndc: '',
    casNumber: '',
    pharmacopeia: 'IP',
    potencyAssay: '',
    hsCode: '',
    countryOfOrigin: 'India',
    cautionText: 'FOR PHARMACEUTICAL MANUFACTURING USE ONLY.',
    customField1: '',
    customField2: '',
    customField3: ''
  });

  const openAdd = () => {
    setEditingProduct(null);
    setForm({
      name: '',
      code: '',
      apiName: '',
      brandName: '',
      gtin14: '',
      mfgLicenseNumber: defaultMfgLic,
      storageConditions: 'Store below 25°C in well-closed containers.',
      ndc: '',
      casNumber: '',
      pharmacopeia: 'IP',
      potencyAssay: '',
      hsCode: '',
      countryOfOrigin: 'India',
      cautionText: 'FOR PHARMACEUTICAL MANUFACTURING USE ONLY.',
      customField1: '',
      customField2: '',
      customField3: ''
    });
    setChangeReason('');
    setModalTab('general');
    setIsModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingProduct(p);
    setForm({
      name: p.name,
      code: p.code,
      apiName: p.apiName,
      brandName: p.brandName,
      gtin14: p.gtin14,
      mfgLicenseNumber: p.mfgLicenseNumber,
      storageConditions: p.storageConditions,
      ndc: p.ndc || '',
      casNumber: p.casNumber || '',
      pharmacopeia: p.pharmacopeia,
      potencyAssay: p.potencyAssay || '',
      hsCode: p.hsCode || '',
      countryOfOrigin: p.countryOfOrigin || 'India',
      cautionText: p.cautionText,
      customField1: p.customField1 || '',
      customField2: p.customField2 || '',
      customField3: p.customField3 || ''
    });
    setChangeReason('');
    setModalTab('general');
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingProduct) {
      updateProduct(editingProduct.id, form, changeReason || 'Product update');
      showToast(`Product ${form.code} update saved & logged to Audit Trail.`);
    } else {
      addProduct(form as any, changeReason || 'New product registration');
      showToast(`Product ${form.code} registered & synced with MySQL.`);
    }
    setIsModalOpen(false);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchProducts();
    setTimeout(() => {
      setIsRefreshing(false);
      showToast('Synchronized product catalog from server.');
    }, 300);
  };

  const filtered = products.filter(p => {
    const s = search.toLowerCase();
    return (
      (p.name.toLowerCase().includes(s) ||
        p.code.toLowerCase().includes(s) ||
        p.gtin14.includes(s) ||
        (p.apiName || '').toLowerCase().includes(s)) &&
      (pharmFilter === 'ALL' || p.pharmacopeia === pharmFilter)
    );
  });

  const pharmColor: Record<string, string> = {
    IP: 'bg-[#EEF4FF] text-[#3A7AFE]',
    USP: 'bg-[#EFEFFF] text-[#605BFF]',
    BP: 'bg-[#E7F6EC] text-[#2B9A58]',
    EP: 'bg-[#FFF4E5] text-[#D97706]',
    JP: 'bg-[#FDECEC] text-[#D11A2A]'
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Master"
        subtitle="Authorized pharmaceutical APIs, monograph specs, 14-digit GTINs, and QA maker-checker approvals."
        badge={{ label: `${products.filter(p => p.status === 'Active').length} Active`, color: 'emerald' }}
        action={
          <div className="flex items-center gap-3 flex-wrap">
            {toastMsg && (
              <span className="text-xs font-bold text-[#2B9A58] bg-[#E7F6EC] px-3.5 py-2 rounded-[10px] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {toastMsg}
              </span>
            )}
            <SecondaryBtn
              onClick={handleRefresh}
              icon={<RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />}
            >
              Refresh
            </SecondaryBtn>
            {currentUser.role !== 'Operator' && (
              <PrimaryBtn onClick={openAdd} icon={<Plus className="w-4 h-4" />}>
                Add Product
              </PrimaryBtn>
            )}
          </div>
        }
      />

      {/* Filter Bar */}
      <Card>
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search product, API monograph, code, or GTIN-14..."
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-[#F7F7F8] border border-transparent rounded-[10px] text-[#030229] font-medium focus:outline-none focus:ring-2 focus:ring-[#605BFF]/20 focus:border-[#605BFF] focus:bg-white transition"
            />
          </div>
          <div className="flex items-center gap-2.5 text-xs">
            <span className="text-[#6E7191] font-semibold shrink-0">Standard:</span>
            <Select value={pharmFilter} onChange={e => setPharmFilter(e.target.value)} className="w-auto min-w-[180px]">
              <option value="ALL">All Pharmacopeias</option>
              <option value="IP">IP – Indian</option>
              <option value="USP">USP – American</option>
              <option value="BP">BP – British</option>
              <option value="EP">EP – European</option>
              <option value="JP">JP – Japanese</option>
            </Select>
          </div>
        </div>
      </Card>

      {/* Base SaaS Floating Row Table (matching Invoice List.png & Customer List.png) */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-separate border-spacing-y-2.5">
          <thead>
            <tr className="text-[#6E7191] font-bold text-[11px]">
              <th className="px-5 py-2">Product / API</th>
              <th className="px-4 py-2">Code</th>
              <th className="px-4 py-2">GTIN-14</th>
              <th className="px-4 py-2">Standard</th>
              <th className="px-4 py-2">Assay</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-5 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id} className="saas-row-card">
                <td className="px-5 py-4 rounded-l-[14px]">
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-full bg-[#EFEFFF] text-[#605BFF] flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-bold text-[#030229] text-sm">{p.name}</div>
                      <div className="text-[11px] text-[#6E7191] font-medium mt-0.5">
                        {p.apiName} {p.brandName ? `· ${p.brandName}` : ''}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-4 font-mono font-bold text-[#030229] text-xs">{p.code}</td>
                <td className="px-4 py-4 font-mono font-medium text-[#6E7191] text-xs">{p.gtin14}</td>
                <td className="px-4 py-4">
                  <span className={`px-3 py-1 rounded-full text-[11px] font-bold ${pharmColor[p.pharmacopeia] || 'bg-slate-100 text-[#6E7191]'}`}>
                    {p.pharmacopeia}
                  </span>
                </td>
                <td className="px-4 py-4 font-mono text-xs font-semibold text-[#030229]">{p.potencyAssay || 'Standard Spec'}</td>
                <td className="px-4 py-4"><StatusBadge status={p.status} /></td>
                <td className="px-5 py-4 text-right rounded-r-[14px]">
                  <div className="flex items-center justify-end gap-2">
                    {p.status === 'Pending Approval' && (currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin') && (
                      <button
                        onClick={() => { setDiffProduct(p); setReviewReason(''); }}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-[#FFF4E5] hover:bg-amber-100 text-[#D97706] rounded-[10px] text-xs font-bold transition"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" /> Review QA
                      </button>
                    )}
                    {currentUser.role !== 'Operator' ? (
                      <button
                        onClick={() => openEdit(p)}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-[#F4F3FF] hover:bg-[#EAE8FF] rounded-[10px] text-[#605BFF] text-xs font-bold transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                    ) : (
                      <button
                        onClick={() => openEdit(p)}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-[#F7F7F8] hover:bg-slate-200/70 rounded-[10px] text-[#030229] text-xs font-bold transition"
                      >
                        <Eye className="w-3.5 h-3.5" /> View Specs
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-6 py-14 text-center bg-white rounded-[16px] shadow-card text-sm text-[#6E7191] font-medium">
                  No products found. Click <strong className="text-[#605BFF]">Add Product</strong> to register your first API monograph.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Slide-Over Right Drawer (matching Add Product.png) */}
      {isModalOpen && (
        <Drawer
          onClose={() => setIsModalOpen(false)}
          title={editingProduct ? `Edit: ${editingProduct.code}` : 'Add a New Product'}
          subtitle="Complete monograph tabs and provide a mandatory change reason."
          widthClass="max-w-xl"
        >
          {/* Segmented Pill Tabs */}
          <div className="bg-[#F7F7F8] p-1 rounded-[12px] flex items-center mb-6 text-xs">
            {(['general', 'regulatory', 'custom'] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setModalTab(tab)}
                className={`flex-1 py-2 px-3 rounded-[9px] font-bold transition ${
                  modalTab === tab ? 'bg-[#605BFF] text-white shadow-2xs' : 'text-[#6E7191] hover:text-[#030229]'
                }`}
              >
                {tab === 'general' ? '1. Identity' : tab === 'regulatory' ? '2. Regulatory' : '3. Custom Fields'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {modalTab === 'general' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <FormField label="Product Trade Name" required>
                    <Input
                      value={form.name}
                      onChange={e => setForm({ ...form, name: e.target.value })}
                      placeholder="Enter pharmaceutical trade name..."
                      required
                    />
                  </FormField>
                </div>
                <FormField label="Product Code" required>
                  <Input
                    className="font-mono"
                    value={form.code}
                    onChange={e => setForm({ ...form, code: e.target.value })}
                    placeholder="API-CODE-01"
                    required
                  />
                </FormField>
                <FormField label="Generic API Name" required>
                  <Input
                    value={form.apiName}
                    onChange={e => setForm({ ...form, apiName: e.target.value })}
                    placeholder="Active ingredient monograph"
                    required
                  />
                </FormField>
                <FormField label="Commercial Brand Name">
                  <Input
                    value={form.brandName}
                    onChange={e => setForm({ ...form, brandName: e.target.value })}
                    placeholder="Brand identifier"
                  />
                </FormField>
                <FormField label="Drug Mfg License No." required>
                  <Input
                    className="font-mono"
                    value={form.mfgLicenseNumber}
                    onChange={e => setForm({ ...form, mfgLicenseNumber: e.target.value })}
                    required
                  />
                </FormField>
                <div className="sm:col-span-2">
                  <FormField label="Storage Conditions" required>
                    <Input
                      value={form.storageConditions}
                      onChange={e => setForm({ ...form, storageConditions: e.target.value })}
                      required
                    />
                  </FormField>
                </div>
                <div className="sm:col-span-2">
                  <FormField label="Caution / Hazard Text" required>
                    <Input
                      value={form.cautionText}
                      onChange={e => setForm({ ...form, cautionText: e.target.value })}
                      required
                    />
                  </FormField>
                </div>
              </div>
            )}

            {modalTab === 'regulatory' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="14-Digit GTIN" required>
                  <Input
                    className="font-mono"
                    maxLength={14}
                    value={form.gtin14}
                    onChange={e => setForm({ ...form, gtin14: e.target.value })}
                    placeholder="08901234567890"
                    required
                  />
                </FormField>
                <FormField label="Pharmacopeia Standard" required>
                  <Select value={form.pharmacopeia} onChange={e => setForm({ ...form, pharmacopeia: e.target.value as any })}>
                    <option value="IP">IP – Indian Pharmacopoeia</option>
                    <option value="USP">USP – US Pharmacopeia</option>
                    <option value="BP">BP – British Pharmacopoeia</option>
                    <option value="EP">EP – European Pharmacopoeia</option>
                    <option value="JP">JP – Japanese Pharmacopoeia</option>
                  </Select>
                </FormField>
                <FormField label="CAS Registry Number">
                  <Input
                    className="font-mono"
                    value={form.casNumber}
                    onChange={e => setForm({ ...form, casNumber: e.target.value })}
                    placeholder="e.g. 103-90-2"
                  />
                </FormField>
                <FormField label="Assay / Potency Specification" required>
                  <Input
                    className="font-mono"
                    value={form.potencyAssay}
                    onChange={e => setForm({ ...form, potencyAssay: e.target.value })}
                    placeholder="99.5% - 100.5%"
                    required
                  />
                </FormField>
                <FormField label="NDC Code">
                  <Input
                    className="font-mono"
                    value={form.ndc}
                    onChange={e => setForm({ ...form, ndc: e.target.value })}
                    placeholder="Optional NDC"
                  />
                </FormField>
                <FormField label="HS / Tariff Code">
                  <Input
                    className="font-mono"
                    value={form.hsCode}
                    onChange={e => setForm({ ...form, hsCode: e.target.value })}
                    placeholder="29222990"
                  />
                </FormField>
                <div className="sm:col-span-2">
                  <FormField label="Country of Origin" required>
                    <Input
                      value={form.countryOfOrigin}
                      onChange={e => setForm({ ...form, countryOfOrigin: e.target.value })}
                      required
                    />
                  </FormField>
                </div>
              </div>
            )}

            {modalTab === 'custom' && (
              <div className="space-y-4">
                <FormField label="Custom Field 1 (e.g. Mesh Size)">
                  <Input value={form.customField1 || ''} onChange={e => setForm({ ...form, customField1: e.target.value })} />
                </FormField>
                <FormField label="Custom Field 2 (e.g. Solubility)">
                  <Input value={form.customField2 || ''} onChange={e => setForm({ ...form, customField2: e.target.value })} />
                </FormField>
                <FormField label="Custom Field 3 (Additional Specification)">
                  <Input value={form.customField3 || ''} onChange={e => setForm({ ...form, customField3: e.target.value })} />
                </FormField>
              </div>
            )}

            <div className="pt-4 border-t border-slate-100">
              <FormField label="Reason for Change (Audit Requirement)" required>
                <Input
                  value={changeReason}
                  onChange={e => setChangeReason(e.target.value)}
                  placeholder="e.g. Regular monograph review"
                  required
                />
              </FormField>
            </div>

            {currentUser.role !== 'Operator' && (
              <div className="flex items-center gap-3 pt-4">
                <SecondaryBtn type="button" onClick={() => setIsModalOpen(false)} className="flex-1">
                  Cancel
                </SecondaryBtn>
                <PrimaryBtn type="submit" className="flex-1">
                  {currentUser.role === 'Supervisor' || currentUser.role === 'SuperAdmin'
                    ? 'Save & Authorize'
                    : 'Submit for QA Review'}
                </PrimaryBtn>
              </div>
            )}
          </form>
        </Drawer>
      )}

      {/* Maker-Checker Diff Modal */}
      {diffProduct && (
        <Modal
          onClose={() => setDiffProduct(null)}
          title="QA Maker-Checker Review"
          subtitle={`${diffProduct.name} — Proposed changes by ${diffProduct.updatedBy}`}
        >
          <div className="space-y-4">
            <div className="bg-[#FFF8E7] rounded-[14px] p-4 text-xs space-y-2">
              <div className="font-bold text-[#030229] text-sm">Change Request Details:</div>
              <div className="text-[#6E7191] font-medium">
                <strong>Reason:</strong> &ldquo;{diffProduct.changeReason}&rdquo;
              </div>
              {diffProduct.pendingChanges && (
                <div className="mt-2 bg-white rounded-[12px] p-3.5 font-mono text-[11px] space-y-1.5 shadow-2xs">
                  {Object.entries(diffProduct.pendingChanges).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between">
                      <span className="text-[#6E7191] font-semibold">{k}:</span>
                      <span className="font-bold text-[#2B9A58] bg-[#E7F6EC] px-2 py-0.5 rounded-full">{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <FormField label="Supervisor Review Remarks">
              <Input
                value={reviewReason}
                onChange={e => setReviewReason(e.target.value)}
                placeholder="e.g. Verified against USP 44 monograph certificate"
              />
            </FormField>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <SecondaryBtn type="button" onClick={() => setDiffProduct(null)}>
                Close
              </SecondaryBtn>
              <button
                type="button"
                onClick={() => {
                  approveProductChange(diffProduct.id, false, reviewReason);
                  setDiffProduct(null);
                  showToast(`Rejected changes for ${diffProduct.code}.`);
                }}
                className="px-4 py-2.5 text-xs bg-[#FDECEC] text-[#D11A2A] hover:bg-rose-200/70 rounded-[10px] font-bold transition"
              >
                Reject Changes
              </button>
              <PrimaryBtn
                type="button"
                onClick={() => {
                  approveProductChange(diffProduct.id, true, reviewReason);
                  setDiffProduct(null);
                  showToast(`Approved and activated ${diffProduct.code}.`);
                }}
                icon={<CheckCircle className="w-4 h-4" />}
              >
                Approve &amp; Activate
              </PrimaryBtn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
