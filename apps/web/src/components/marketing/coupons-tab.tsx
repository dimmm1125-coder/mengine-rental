'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Download, Edit3, Plus, Search, Ticket, Trash2, X } from 'lucide-react';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface CouponCampaignRow {
  id: string;
  campaignCode: string;
  campaignName: string;
  couponType: 'CASH' | 'DISCOUNT' | 'RENT_FREE';
  faceValue: string;
  minSpendAmount: string;
  totalQuota: number;
  issuedCount: number;
  usedCount: number;
  remainingQuota: number;
  applicableScope: 'ALL' | 'JOINT' | 'WHOLE' | 'CENTRALIZED';
  validFrom: string;
  validTo: string;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ENDED';
  approvalRequired: boolean;
  remark: string | null;
  createdByName: string;
}

interface CouponIssueRow {
  id: string;
  campaignId: string;
  campaignCode: string;
  campaignName: string;
  couponType: string;
  couponCode: string;
  recipientName: string;
  recipientPhoneMasked: string;
  roomId: string | null;
  roomAddress: string;
  faceValue: string;
  issueStatus: 'UNUSED' | 'USED' | 'EXPIRED' | 'VOIDED';
  issuedByName: string;
  issuedAt: string;
  usedAt: string | null;
  usedBillCode: string | null;
  remark: string | null;
}

interface CouponsOverviewPayload {
  summary: {
    campaignCount: number;
    activeCampaignCount: number;
    totalIssued: number;
    totalUsed: number;
    unusedCount: number;
    totalUsedDiscountAmount: string;
  };
  campaigns: CouponCampaignRow[];
  issues: CouponIssueRow[];
  availableRooms: Array<{ id: string; label: string; businessType: string; pricingAmount: string }>;
}

const COUPON_TYPE_MAP: Record<string, string> = { CASH: '现金抵扣券', DISCOUNT: '租金折扣券', RENT_FREE: '免租天数券' };
const SCOPE_MAP: Record<string, string> = { ALL: '全业态通用', JOINT: '仅合租', WHOLE: '仅整租', CENTRALIZED: '仅集中式' };
const CAMPAIGN_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: '草稿', cls: 'bg-[#f2f5fb] text-[#526077]' },
  ACTIVE: { label: '进行中', cls: 'bg-[#edf9f2] text-[#17784d]' },
  PAUSED: { label: '已暂停', cls: 'bg-[#fff7ea] text-[#9a5b10]' },
  ENDED: { label: '已结束', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
};
const ISSUE_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  UNUSED: { label: '待核销', cls: 'bg-[#e4eeff] text-[#245ce5]' },
  USED: { label: '已核销', cls: 'bg-[#edf9f2] text-[#17784d]' },
  EXPIRED: { label: '已过期', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
  VOIDED: { label: '已作废', cls: 'bg-[#fff1f0] text-[#a43e42]' },
};

export function MarketingCouponsTab({
  onNotify,
  onError,
}: {
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [issueStatus, setIssueStatus] = useState('');
  const [keyword, setKeyword] = useState('');

  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CouponCampaignRow | null>(null);
  const [campForm, setCampForm] = useState({
    campaignName: '',
    couponType: 'CASH' as 'CASH' | 'DISCOUNT' | 'RENT_FREE',
    faceValue: '200.00',
    minSpendAmount: '1500.00',
    totalQuota: '50',
    applicableScope: 'ALL' as 'ALL' | 'JOINT' | 'WHOLE' | 'CENTRALIZED',
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
    status: 'ACTIVE' as 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ENDED',
    approvalRequired: false,
    remark: '',
  });

  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueForm, setIssueForm] = useState({
    campaignId: '',
    recipientName: '',
    recipientPhone: '',
    roomId: '',
    roomAddress: '',
    remark: '',
  });

  const [useTarget, setUseTarget] = useState<CouponIssueRow | null>(null);
  const [useBillCode, setUseBillCode] = useState('');
  const [voidTarget, setVoidTarget] = useState<CouponIssueRow | null>(null);
  const [deleteCampaignTarget, setDeleteCampaignTarget] = useState<CouponCampaignRow | null>(null);
  const [busy, setBusy] = useState(false);

  const qs = new URLSearchParams();
  if (selectedCampaignId) qs.set('campaignId', selectedCampaignId);
  if (issueStatus) qs.set('issueStatus', issueStatus);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['marketing-coupons', profile?.companyId, selectedCampaignId, issueStatus, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<CouponsOverviewPayload>(`/api/v1/marketing/coupons?${qs.toString()}`)).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['marketing-coupons'] });
  };

  const openCreateCampaign = () => {
    setEditingCampaign(null);
    setCampForm({
      campaignName: '',
      couponType: 'CASH',
      faceValue: '200.00',
      minSpendAmount: '1500.00',
      totalQuota: '50',
      applicableScope: 'ALL',
      validFrom: new Date().toISOString().slice(0, 10),
      validTo: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
      status: 'ACTIVE',
      approvalRequired: false,
      remark: '',
    });
    setCampaignModalOpen(true);
  };

  const openEditCampaign = (c: CouponCampaignRow) => {
    setEditingCampaign(c);
    setCampForm({
      campaignName: c.campaignName,
      couponType: c.couponType,
      faceValue: c.faceValue,
      minSpendAmount: c.minSpendAmount,
      totalQuota: String(c.totalQuota),
      applicableScope: c.applicableScope,
      validFrom: c.validFrom,
      validTo: c.validTo,
      status: c.status,
      approvalRequired: c.approvalRequired,
      remark: c.remark ?? '',
    });
    setCampaignModalOpen(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    setBusy(true);
    try {
      const payload = {
        campaignName: campForm.campaignName.trim(),
        couponType: campForm.couponType,
        faceValue: normalizeMoneyInput(campForm.faceValue, '100.00'),
        minSpendAmount: normalizeMoneyInput(campForm.minSpendAmount, '0.00'),
        totalQuota: Number(campForm.totalQuota) || 1,
        applicableScope: campForm.applicableScope,
        validFrom: campForm.validFrom,
        validTo: campForm.validTo,
        status: campForm.status,
        approvalRequired: campForm.approvalRequired,
        remark: campForm.remark.trim() || null,
      };
      if (editingCampaign) {
        await apiRequest(`/api/v1/marketing/coupons/campaigns/${editingCampaign.id}`, {
          method: 'PATCH',
          body: payload,
        });
        onNotify(`已更新代金券活动【${payload.campaignName}】`);
      } else {
        await apiRequest('/api/v1/marketing/coupons/campaigns', {
          method: 'POST',
          body: payload,
        });
        onNotify(`已创建代金券活动【${payload.campaignName}】`);
      }
      setCampaignModalOpen(false);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存代金券活动失败');
    } finally {
      setBusy(false);
    }
  };

  const openIssueModal = (campaignId?: string) => {
    const firstActive = data?.campaigns.find((c) => c.status === 'ACTIVE');
    const firstRoom = data?.availableRooms?.[0];
    setIssueForm({
      campaignId: campaignId || firstActive?.id || '',
      recipientName: '',
      recipientPhone: '',
      roomId: firstRoom?.id || '',
      roomAddress: firstRoom?.label || '',
      remark: '',
    });
    setIssueModalOpen(true);
  };

  const handleIssueCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    setBusy(true);
    try {
      await apiRequest('/api/v1/marketing/coupons/issues', {
        method: 'POST',
        body: {
          campaignId: issueForm.campaignId,
          recipientName: issueForm.recipientName.trim(),
          recipientPhone: issueForm.recipientPhone.trim(),
          roomId: issueForm.roomId || null,
          roomAddress: issueForm.roomAddress.trim(),
          remark: issueForm.remark.trim() || null,
        },
      });
      setIssueModalOpen(false);
      onNotify(`已向 ${issueForm.recipientName.trim()} 发放代金券`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '发放代金券失败');
    } finally {
      setBusy(false);
    }
  };

  const handleUseCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!useTarget) return;
    onError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/marketing/coupons/issues/${useTarget.id}/use`, {
        method: 'POST',
        body: { usedBillCode: useBillCode.trim() || null },
      });
      setUseTarget(null);
      setUseBillCode('');
      onNotify(`代金券 ${useTarget.couponCode} 已核销入账`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '核销失败');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const fname = await apiDownloadFile(`/api/v1/marketing/coupons/issues/export?${qs.toString()}`, `代金券发放核销明细_${today}.xlsx`);
    onNotify(`已导出 Excel：${fname}`);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">进行中活动</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">
            {data?.summary.activeCampaignCount ?? 0} / {data?.summary.campaignCount ?? 0}
          </div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">累计发放张数</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.totalIssued ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">待核销张数</div>
          <div className="mt-1 text-[20px] font-bold text-[#9a5b10] tabular-nums">{data?.summary.unusedCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">已核销张数</div>
          <div className="mt-1 text-[20px] font-bold text-[#17784d] tabular-nums">{data?.summary.totalUsed ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">累计核销抵扣额</div>
          <div className="mt-1 text-[20px] font-bold text-[#17784d] tabular-nums">
            ¥{data?.summary.totalUsedDiscountAmount ?? '0.00'}
          </div>
        </div>
      </div>

      {/* 活动台账 */}
      <div className="mw-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eceff5] px-4 py-3">
          <div className="flex items-center gap-2">
            <Ticket className="h-4 w-4 text-[#245ce5]" />
            <span className="text-[13px] font-semibold text-[#191b2e]">代金券营销活动</span>
            <span className="text-[11px] text-[#7a8699]">支持立减券、折扣券、免租天数券与审批风控门控</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => openIssueModal()} className="mw-btn mw-btn-outline text-[12px]">
              发放代金券
            </button>
            <button type="button" onClick={openCreateCampaign} className="mw-btn mw-btn-primary text-[12px]">
              <Plus className="h-3.5 w-3.5" /> 新建代金券活动
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="mw-table">
            <thead>
              <tr>
                <th>活动编号 / 名称</th>
                <th>券类型与适用业态</th>
                <th className="text-right">面额 / 门槛</th>
                <th className="text-right">配额(已发/已核/余)</th>
                <th>有效期</th>
                <th>审批要求</th>
                <th>状态</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.campaigns || []).map((c) => {
                const st = CAMPAIGN_STATUS_MAP[c.status] ?? CAMPAIGN_STATUS_MAP.ACTIVE;
                return (
                  <tr key={c.id}>
                    <td>
                      <div className="font-semibold text-[#191b2e]">{c.campaignName}</div>
                      <div className="text-[11px] text-[#7a8699]">{c.campaignCode}</div>
                    </td>
                    <td>
                      <div className="text-[12px] text-[#191b2e]">{COUPON_TYPE_MAP[c.couponType] ?? c.couponType}</div>
                      <div className="text-[11px] text-[#647189]">{SCOPE_MAP[c.applicableScope] ?? c.applicableScope}</div>
                    </td>
                    <td className="text-right tabular-nums">
                      <div className="font-semibold text-[#245ce5]">¥{c.faceValue}</div>
                      <div className="text-[11px] text-[#7a8699]">满 ¥{c.minSpendAmount} 可用</div>
                    </td>
                    <td className="text-right tabular-nums text-[12px]">
                      {c.totalQuota} / <span className="text-[#245ce5]">{c.issuedCount}</span> /{' '}
                      <span className="text-[#17784d]">{c.usedCount}</span> / {c.remainingQuota}
                    </td>
                    <td className="text-[12px] text-[#526077] tabular-nums">
                      {c.validFrom} ~ {c.validTo}
                    </td>
                    <td className="text-[12px] text-[#526077]">{c.approvalRequired ? '需审批核销' : '直接发券'}</td>
                    <td>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>
                        {st.label}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {c.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => openIssueModal(c.id)}
                            className="rounded px-2 py-1 text-[11px] font-medium text-[#245ce5] hover:bg-[#eff4ff]"
                          >
                            发券
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditCampaign(c)}
                          className="rounded px-2 py-1 text-[11px] text-[#526077] hover:bg-[#f2f5fb]"
                          title="编辑活动"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCampaignTarget(c)}
                          className="rounded px-2 py-1 text-[11px] text-[#a43e42] hover:bg-[#fff1f0]"
                          title="删除活动"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {(!data?.campaigns || data.campaigns.length === 0) && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[12px] text-[#7a8699]">
                    暂无符合条件的代金券活动
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 发放与核销明细 */}
      <div className="mw-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eceff5] px-4 py-3">
          <span className="text-[13px] font-semibold text-[#191b2e]">发放与核销流水明细</span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#7a8699]" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜券码 / 领券人 / 房源"
                className="mw-input w-48 pl-8 text-[12px]"
              />
            </div>
            <MwSelect
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              options={[
                { value: '', label: '全部活动' },
                ...(data?.campaigns || []).map((c) => ({ value: c.id, label: c.campaignName })),
              ]}
              className="w-48"
            />
            <MwSelect
              value={issueStatus}
              onChange={(e) => setIssueStatus(e.target.value)}
              options={[
                { value: '', label: '全部状态' },
                { value: 'UNUSED', label: '待核销' },
                { value: 'USED', label: '已核销' },
                { value: 'VOIDED', label: '已作废' },
              ]}
              className="w-32"
            />
            <button type="button" onClick={handleExport} className="mw-btn mw-btn-outline text-[12px]">
              <Download className="h-3.5 w-3.5" /> 导出明细
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="mw-table">
            <thead>
              <tr>
                <th>代金券券码</th>
                <th>所属活动</th>
                <th>领券租客 / 电话</th>
                <th>绑定房源地址</th>
                <th className="text-right">面额</th>
                <th>状态</th>
                <th>核销账单号</th>
                <th>发放时间</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.issues || []).map((i) => {
                const st = ISSUE_STATUS_MAP[i.issueStatus] ?? ISSUE_STATUS_MAP.UNUSED;
                return (
                  <tr key={i.id}>
                    <td className="font-mono text-[12px] font-semibold text-[#191b2e]">{i.couponCode}</td>
                    <td className="text-[12px] text-[#526077]">{i.campaignName}</td>
                    <td>
                      <div className="text-[12px] font-medium text-[#191b2e]">{i.recipientName}</div>
                      <div className="text-[11px] text-[#7a8699]">{i.recipientPhoneMasked}</div>
                    </td>
                    <td className="text-[12px] text-[#526077]">{i.roomAddress}</td>
                    <td className="text-right font-semibold text-[#245ce5] tabular-nums">¥{i.faceValue}</td>
                    <td>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>
                        {st.label}
                      </span>
                    </td>
                    <td className="font-mono text-[12px] text-[#526077]">{i.usedBillCode || '-'}</td>
                    <td className="text-[12px] text-[#7a8699] tabular-nums">{i.issuedAt.slice(0, 16).replace('T', ' ')}</td>
                    <td className="text-right">
                      {i.issueStatus === 'UNUSED' ? (
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setUseTarget(i);
                              setUseBillCode('');
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#17784d] hover:bg-[#edf9f2]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> 核销
                          </button>
                          <button
                            type="button"
                            onClick={() => setVoidTarget(i)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#a43e42] hover:bg-[#fff1f0]"
                          >
                            <Ban className="h-3.5 w-3.5" /> 作废
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#98a2b3]">已办结</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {(!data?.issues || data.issues.length === 0) && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[12px] text-[#7a8699]">
                    暂无符合条件的发券核销记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 新建/编辑活动弹窗 */}
      {campaignModalOpen && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setCampaignModalOpen(false)}>
          <form
            onSubmit={handleSaveCampaign}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#eceff5] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">{editingCampaign ? '编辑代金券活动' : '新建代金券活动'}</h3>
              <button type="button" onClick={() => setCampaignModalOpen(false)} className="text-[#7a8699] hover:text-[#191b2e]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">活动名称 *</label>
                <input
                  required
                  value={campForm.campaignName}
                  onChange={(e) => setCampForm((p) => ({ ...p, campaignName: e.target.value }))}
                  placeholder="如：冬季新签租金立减 300 元"
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">券类型</label>
                <MwSelect
                  value={campForm.couponType}
                  onChange={(e) => setCampForm((p) => ({ ...p, couponType: e.target.value as 'CASH' | 'DISCOUNT' | 'RENT_FREE' }))}
                  options={[
                    { value: 'CASH', label: '现金抵扣券' },
                    { value: 'DISCOUNT', label: '租金折扣券' },
                    { value: 'RENT_FREE', label: '免租天数券' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">适用业态</label>
                <MwSelect
                  value={campForm.applicableScope}
                  onChange={(e) =>
                    setCampForm((p) => ({ ...p, applicableScope: e.target.value as 'ALL' | 'JOINT' | 'WHOLE' | 'CENTRALIZED' }))
                  }
                  options={[
                    { value: 'ALL', label: '全业态通用' },
                    { value: 'JOINT', label: '仅合租' },
                    { value: 'WHOLE', label: '仅整租' },
                    { value: 'CENTRALIZED', label: '仅集中式' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">面额(元) *</label>
                <input
                  required
                  value={campForm.faceValue}
                  onChange={(e) => setCampForm((p) => ({ ...p, faceValue: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">最低使用门槛(元)</label>
                <input
                  value={campForm.minSpendAmount}
                  onChange={(e) => setCampForm((p) => ({ ...p, minSpendAmount: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">发行总配额(张) *</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={campForm.totalQuota}
                  onChange={(e) => setCampForm((p) => ({ ...p, totalQuota: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">活动状态</label>
                <MwSelect
                  value={campForm.status}
                  onChange={(e) => setCampForm((p) => ({ ...p, status: e.target.value as 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ENDED' }))}
                  options={[
                    { value: 'ACTIVE', label: '进行中' },
                    { value: 'PAUSED', label: '已暂停' },
                    { value: 'DRAFT', label: '草稿' },
                    { value: 'ENDED', label: '已结束' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">生效起始日</label>
                <input
                  required
                  type="date"
                  value={campForm.validFrom}
                  onChange={(e) => setCampForm((p) => ({ ...p, validFrom: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">失效截止日</label>
                <input
                  required
                  type="date"
                  value={campForm.validTo}
                  onChange={(e) => setCampForm((p) => ({ ...p, validTo: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <input
                  id="coupon-approval-req"
                  type="checkbox"
                  checked={campForm.approvalRequired}
                  onChange={(e) => setCampForm((p) => ({ ...p, approvalRequired: e.target.checked }))}
                />
                <label htmlFor="coupon-approval-req" className="text-[#526077]">
                  联动审批中心「业务审批 · 审核代金券」审批通过后方可抵扣账单
                </label>
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">使用规则说明</label>
                <input
                  value={campForm.remark}
                  onChange={(e) => setCampForm((p) => ({ ...p, remark: e.target.value }))}
                  placeholder="可选填写核销说明"
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCampaignModalOpen(false)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '保存中...' : '保存活动'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 发券弹窗 */}
      {issueModalOpen && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setIssueModalOpen(false)}>
          <form
            onSubmit={handleIssueCoupon}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#eceff5] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">发放租客代金券</h3>
              <button type="button" onClick={() => setIssueModalOpen(false)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">选择活动 *</label>
                <MwSelect
                  value={issueForm.campaignId}
                  onChange={(e) => setIssueForm((p) => ({ ...p, campaignId: e.target.value }))}
                  options={(data?.campaigns || [])
                    .filter((c) => c.status === 'ACTIVE')
                    .map((c) => ({ value: c.id, label: `${c.campaignName}（¥${c.faceValue}）` }))}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">领券租客姓名 *</label>
                <input
                  required
                  value={issueForm.recipientName}
                  onChange={(e) => setIssueForm((p) => ({ ...p, recipientName: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">领券手机号 *</label>
                <input
                  required
                  value={issueForm.recipientPhone}
                  onChange={(e) => setIssueForm((p) => ({ ...p, recipientPhone: e.target.value }))}
                  placeholder="13800138000"
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">关联意向房间</label>
                <MwSelect
                  value={issueForm.roomId}
                  onChange={(e) => {
                    const v = e.target.value;
                    const found = data?.availableRooms.find((r) => r.id === v);
                    setIssueForm((p) => ({ ...p, roomId: v, roomAddress: found?.label || p.roomAddress }));
                  }}
                  options={[
                    { value: '', label: '手动输入房源地址' },
                    ...(data?.availableRooms || []).map((r) => ({ value: r.id, label: r.label })),
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">绑定房源地址 *</label>
                <input
                  required
                  value={issueForm.roomAddress}
                  onChange={(e) => setIssueForm((p) => ({ ...p, roomAddress: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">发放备注</label>
                <input
                  value={issueForm.remark}
                  onChange={(e) => setIssueForm((p) => ({ ...p, remark: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIssueModalOpen(false)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy || !issueForm.campaignId} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '发放中...' : '确认发放'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 核销弹窗 */}
      {useTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setUseTarget(null)}>
          <form
            onSubmit={handleUseCoupon}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[15px] font-semibold text-[#191b2e]">核销代金券 · {useTarget.couponCode}</h3>
            <p className="text-[12px] text-[#526077]">
              租客 <strong>{useTarget.recipientName}</strong>（面额 ¥{useTarget.faceValue}）用于【{useTarget.roomAddress}】。
            </p>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#526077]">关联账单号（可选，留空自动生成）</label>
              <input
                value={useBillCode}
                onChange={(e) => setUseBillCode(e.target.value)}
                placeholder="如：ZD-202611-0008"
                className="mw-input w-full text-[12px]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setUseTarget(null)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '核销中...' : '确认核销'}
              </button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(voidTarget)}
        title="作废未使用代金券"
        description={`确认作废券码 ${voidTarget?.couponCode ?? ''}（${voidTarget?.recipientName ?? ''}）？作废后不可再核销抵扣。`}
        confirmText="确认作废"
        tone="danger"
        loading={busy}
        onCancel={() => setVoidTarget(null)}
        onConfirm={async () => {
          if (!voidTarget) return;
          setBusy(true);
          try {
            await apiRequest(`/api/v1/marketing/coupons/issues/${voidTarget.id}/void`, { method: 'POST' });
            onNotify(`已作废代金券 ${voidTarget.couponCode}`);
            setVoidTarget(null);
            await refresh();
          } catch (err) {
            onError(err instanceof Error ? err.message : '作废失败');
          } finally {
            setBusy(false);
          }
        }}
      />

      <MwConfirmDialog
        open={Boolean(deleteCampaignTarget)}
        title="删除代金券活动"
        description={`确认删除活动【${deleteCampaignTarget?.campaignName ?? ''}】及其未核销明细？`}
        confirmText="确认删除"
        tone="danger"
        loading={busy}
        onCancel={() => setDeleteCampaignTarget(null)}
        onConfirm={async () => {
          if (!deleteCampaignTarget) return;
          setBusy(true);
          try {
            await apiRequest(`/api/v1/marketing/coupons/campaigns/${deleteCampaignTarget.id}`, { method: 'DELETE' });
            onNotify(`已删除代金券活动【${deleteCampaignTarget.campaignName}】`);
            setDeleteCampaignTarget(null);
            await refresh();
          } catch (err) {
            onError(err instanceof Error ? err.message : '删除活动失败');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
