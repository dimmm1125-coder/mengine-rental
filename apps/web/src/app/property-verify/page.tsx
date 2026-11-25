'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Download, FileCheck2, RotateCcw, Search, Trash2 } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { QftDetailModal } from '@/components/qft-detail-modal';
import { QftPagination } from '@/components/qft-pagination';
import { apiDownloadFile, apiRequest } from '@/lib/api';

interface VerifyItem {
  id: string;
  verifyNo: string;
  roomId: string;
  houseCode: string;
  roomAddress: string;
  cityName: string;
  verifyChannel: string;
  certNo: string | null;
  verifyStatus: 'UNVERIFIED' | 'VERIFIED' | 'FILED';
  verifyCode: string | null;
  filingNo: string | null;
  verifiedAt: string | null;
  expiresAt: string | null;
  operatorName: string;
}

interface VerifyOverviewData {
  summary: {
    total: number;
    unverifiedCount: number;
    verifiedCount: number;
    filedCount: number;
  };
  items: VerifyItem[];
  candidateRooms: Array<{ id: string; houseCode: string; cityName: string; label: string }>;
}

const VERIFY_BADGES: Record<string, { label: string; cls: string }> = {
  UNVERIFIED: { label: '待核验', cls: 'rounded-full bg-[#fef7ec] px-2 py-0.5 text-[11px] font-medium text-[#9a5b10]' },
  VERIFIED: { label: '核验通过', cls: 'rounded-full bg-[#e4eeff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1]' },
  FILED: { label: '已网签备案', cls: 'rounded-full bg-[#edf8f2] px-2 py-0.5 text-[11px] font-medium text-[#216c54]' },
};

export default function PropertyVerifyPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<VerifyItem | null>(null);

  const [batchOpen, setBatchOpen] = useState(false);
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);
  const [batchForm, setBatchForm] = useState({
    cityName: '上海市',
    verifyChannel: '上海市住房租赁公共服务平台(沙箱)',
    certNoPrefix: '沪(2026)浦字不动产权',
  });

  const params = new URLSearchParams();
  if (statusFilter) params.set('verifyStatus', statusFilter);
  if (keyword.trim()) params.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['property-verify-overview', profile?.companyId, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<VerifyOverviewData>(`/api/v1/property-verify/overview?${params.toString()}`)).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['property-verify-overview'] });
  };

  const handleBatchVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRoomIds.length === 0) {
      setErrorMsg('请至少勾选一间房源执行批量核验');
      return;
    }
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ verifiedCount: number }>('/api/v1/property-verify/batch', {
        method: 'POST',
        body: {
          roomIds: selectedRoomIds,
          cityName: batchForm.cityName,
          verifyChannel: batchForm.verifyChannel,
          certNoPrefix: batchForm.certNoPrefix || undefined,
        },
      });
      setBatchOpen(false);
      setSelectedRoomIds([]);
      setNotice(`已批量核验 ${res.data.verifiedCount} 间房源并生成官方核验码（Clean-Room 沙箱通道）`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleFiling = async (item: VerifyItem) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ filingNo: string }>(`/api/v1/property-verify/${item.id}/filing`, {
        method: 'POST',
        body: {},
      });
      setNotice(`房源 ${item.roomAddress} 已完成网签备案，备案号：${res.data.filingNo}`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDelete = async (item: VerifyItem) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/property-verify/${item.id}`, { method: 'DELETE' });
      setNotice(`已删除核验记录 ${item.verifyNo}`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const canWrite = hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);
  const items = data?.items ?? [];
  const pagedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  return (
    <AppShell>
      <div className="space-y-3">
        <div className="mw-saas-sheet flex flex-col">
          {/* Underline Module Tab & Right Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5eaf2] bg-white px-4">
            <div className="flex items-center gap-6">
              <span className="relative whitespace-nowrap py-2.5 text-[13.5px] font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#245ce5]">
                批量核验与网签备案
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 py-1.5">
              <button
                type="button"
                onClick={() => void apiDownloadFile(`/api/v1/property-verify/export?${params.toString()}`, '房源核验与网签备案.xlsx')}
                className="mw-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-2.5 text-[12px]"
              >
                <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                导出 Excel
              </button>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRoomIds(data?.candidateRooms.slice(0, 2).map((r) => r.id) ?? []);
                    setBatchOpen(true);
                  }}
                  className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  发起批量房源核验
                </button>
              )}
            </div>
          </div>

          {/* 2-Row QFT Filter Strip + Status Pills */}
          <div className="space-y-2 border-b border-[#e5eaf2] bg-[#fafbfd] px-4 py-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setPage(1);
                  }}
                  placeholder="搜核验流水号 / 核验码 / 备案号 / 房号"
                  className="h-[28px] w-64 rounded-[6px] border border-[#dce4ec] bg-white pl-8 pr-2.5 text-[12px] focus:border-[#245ce5] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setKeyword('');
                  setPage(1);
                }}
                className="mw-btn-secondary inline-flex h-[28px] items-center gap-1 px-2.5 text-[12px]"
              >
                <RotateCcw className="h-3 w-3" />
                重置
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
              {[
                { k: '', l: `全部 (${data?.summary.total ?? 0})` },
                { k: 'UNVERIFIED', l: `待核验 (${data?.summary.unverifiedCount ?? 0})` },
                { k: 'VERIFIED', l: `核验通过 (${data?.summary.verifiedCount ?? 0})` },
                { k: 'FILED', l: `已网签备案 (${data?.summary.filedCount ?? 0})` },
              ].map((s) => (
                <button
                  key={s.k || 'ALL'}
                  type="button"
                  onClick={() => {
                    setStatusFilter(s.k);
                    setPage(1);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 transition ${
                    statusFilter === s.k
                      ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                      : 'border-[#dce4ec] bg-white text-[#526077]'
                  }`}
                >
                  {s.l}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && <div className="mx-4 mt-2.5 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
          {notice && <div className="mx-4 mt-2.5 rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{notice}</div>}

          <div className="mw-saas-sheet-body max-h-[calc(100vh-300px)] overflow-auto">
            <table className="mw-qft-table">
              <thead>
                <tr>
                  <th>核验流水号</th>
                  <th>房源编号</th>
                  <th>房源地址</th>
                  <th>城市</th>
                  <th>监管核验渠道</th>
                  <th>产权证号</th>
                  <th>官方核验码</th>
                  <th>网签备案号</th>
                  <th>状态 / 有效期</th>
                  <th>经办人</th>
                  <th className="mw-qft-sticky-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-12 text-center text-[#8b8fa3]">
                      暂无匹配的房源核验与网签备案记录
                    </td>
                  </tr>
                ) : (
                  pagedItems.map((item) => {
                    const badge = VERIFY_BADGES[item.verifyStatus] || VERIFY_BADGES.UNVERIFIED;
                    return (
                      <tr key={item.id}>
                        <td className="font-mono font-semibold text-[#245ce5]">
                          <button type="button" onClick={() => setDetailItem(item)} className="hover:underline">
                            {item.verifyNo}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#4f5368]">{item.houseCode}</td>
                        <td className="max-w-[180px] truncate px-3 py-2 font-medium text-[#191b2e]" title={item.roomAddress}>
                          {item.roomAddress}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#4f5368]">{item.cityName}</td>
                        <td className="max-w-[180px] truncate px-3 py-2 text-[#4f5368]" title={item.verifyChannel}>
                          {item.verifyChannel}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#647189]">{item.certNo || '待补齐'}</td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#185bb1]">{item.verifyCode || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#216c54]">{item.filingNo || '未网签'}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className={badge.cls}>{badge.label}</span>
                          {item.expiresAt && (
                            <span className="ml-1.5 text-[10.5px] text-[#8b8fa3]">
                              至 {item.expiresAt.slice(0, 10)}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#4f5368]">{item.operatorName}</td>
                        <td className="mw-qft-sticky-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailItem(item)}
                              className="mw-qft-btn-view"
                            >
                              查看
                            </button>
                            {item.verifyStatus !== 'FILED' && canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleFiling(item)}
                                className="mw-qft-btn-more inline-flex items-center gap-1"
                              >
                                <FileCheck2 className="h-3 w-3" /> 网签备案
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(item)}
                                className="inline-flex items-center gap-1 rounded-[4px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-0.5 text-[11.5px] text-[#a43e42] hover:bg-[#fee2e2]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <QftPagination
            page={page}
            pageSize={pageSize}
            total={items.length}
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setPage(1);
            }}
            leftSummary={
              <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#526077] tabular-nums">
                <span>共 <strong className="text-[#191b2e]">{items.length}</strong> 条核验记录</span>
                <span className="text-[#245ce5]">已过验 {data?.summary.verifiedCount ?? 0}</span>
                <span className="text-[#216c54]">已网签 {data?.summary.filedCount ?? 0}</span>
              </div>
            }
          />
        </div>

        {/* Batch Verify Modal */}
        {batchOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleBatchVerify(e)} className="w-full max-w-lg space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl text-[12.5px]">
              <h3 className="text-[15.5px] font-semibold text-[#191b2e]">批量房源核验 (沙箱监管平台)</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  value={batchForm.cityName}
                  onChange={(e) => setBatchForm({ ...batchForm, cityName: e.target.value })}
                  placeholder="城市（如 上海市）"
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] px-3"
                />
                <input
                  value={batchForm.certNoPrefix}
                  onChange={(e) => setBatchForm({ ...batchForm, certNoPrefix: e.target.value })}
                  placeholder="产权证前缀"
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] px-3"
                />
              </div>
              <input
                required
                value={batchForm.verifyChannel}
                onChange={(e) => setBatchForm({ ...batchForm, verifyChannel: e.target.value })}
                placeholder="政府监管核验渠道"
                className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-3"
              />
              <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                <div className="font-semibold text-[#526077]">勾选需要提交批量核验的房源 ({selectedRoomIds.length})</div>
                {(data?.candidateRooms ?? []).map((r) => (
                  <label key={r.id} className="flex cursor-pointer items-center gap-2 rounded bg-white px-2.5 py-1.5 border border-[#dce4ec]/70">
                    <input
                      type="checkbox"
                      checked={selectedRoomIds.includes(r.id)}
                      onChange={(e) =>
                        setSelectedRoomIds((prev) =>
                          e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                        )
                      }
                    />
                    <span className="font-mono text-[#245ce5]">{r.houseCode}</span>
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setBatchOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 font-medium">提交批量核验</button>
              </div>
            </form>
          </div>
        )}
        <QftDetailModal
          open={Boolean(detailItem)}
          title={`核验与网签详情 · ${detailItem?.verifyNo || ''}`}
          subtitle={`${detailItem?.roomAddress || ''}${detailItem?.cityName ? ` · ${detailItem.cityName}` : ''}`}
          badges={
            detailItem
              ? [
                  {
                    label: (VERIFY_BADGES[detailItem.verifyStatus] || VERIFY_BADGES.UNVERIFIED).label,
                    className: (VERIFY_BADGES[detailItem.verifyStatus] || VERIFY_BADGES.UNVERIFIED).cls,
                  },
                ]
              : []
          }
          headerActions={
            detailItem && canWrite && (
              <>
                {detailItem.verifyStatus !== 'FILED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailItem;
                      setDetailItem(null);
                      void handleFiling(target);
                    }}
                    className="mw-btn-primary px-3 py-1.5 text-[12px] font-medium"
                  >
                    提交网签备案
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = detailItem;
                    setDetailItem(null);
                    void handleDelete(target);
                  }}
                  className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-1.5 text-[12px] text-[#a43e42]"
                >
                  删除核验记录
                </button>
              </>
            )
          }
          onClose={() => setDetailItem(null)}
        >
          {detailItem && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 text-[12.5px]">
              <div>
                <span className="text-[#647189]">核验流水号：</span>
                <strong className="font-mono text-[#191b2e]">{detailItem.verifyNo}</strong>
              </div>
              <div>
                <span className="text-[#647189]">房源编号：</span>
                <span className="font-mono text-[#191b2e]">{detailItem.houseCode}</span>
              </div>
              <div>
                <span className="text-[#647189]">监管核验渠道：</span>
                <span className="text-[#191b2e]">{detailItem.verifyChannel}</span>
              </div>
              <div>
                <span className="text-[#647189]">产权证号：</span>
                <span className="font-mono text-[#191b2e]">{detailItem.certNo || '待补齐'}</span>
              </div>
              <div>
                <span className="text-[#647189]">官方核验码：</span>
                <span className="font-mono text-[#185bb1]">{detailItem.verifyCode || '—'}</span>
              </div>
              <div>
                <span className="text-[#647189]">网签备案号：</span>
                <span className="font-mono text-[#216c54]">{detailItem.filingNo || '未网签'}</span>
              </div>
              <div>
                <span className="text-[#647189]">核验时间：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailItem.verifiedAt ? detailItem.verifiedAt.slice(0, 16).replace('T', ' ') : '—'}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">有效期至：</span>
                <span className="font-mono text-[#191b2e]">{detailItem.expiresAt ? detailItem.expiresAt.slice(0, 10) : '—'}</span>
              </div>
              <div className="col-span-2">
                <span className="text-[#647189]">经办人：</span>
                <span className="text-[#191b2e]">{detailItem.operatorName}</span>
              </div>
            </div>
          )}
        </QftDetailModal>
      </div>
    </AppShell>
  );
}
