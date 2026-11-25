'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  Handshake,
  History,
  KeyRound,
  LogOut,
  Megaphone,
  MessageSquare,
  MessageSquareText,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Wrench,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { WechatAnnouncementsTab } from '@/components/wechat/wechat-announcements-tab';
import { WechatLandlordJoinsTab } from '@/components/wechat/wechat-landlord-joins-tab';
import { WechatReviewsTab } from '@/components/wechat/wechat-reviews-tab';
import { apiRequest } from '@/lib/api';
import { exportToCsv } from '@/lib/csv-export';
import { normalizeMoneyInput } from '@/lib/format';
import {
  FLOW_STAGE_BADGES,
  LANDLORD_FEEDBACK_CATEGORY_LABELS,
  LANDLORD_FEEDBACK_STATUS_BADGES,
  LISTING_CHANNEL_LABELS,
  LISTING_STATUS_BADGES,
  PAYMENT_METHOD_LABELS,
  WECHAT_CHECKOUT_STATUS_BADGES,
  WECHAT_VIEWING_RESULT_LABELS,
  WORK_ORDER_KIND_LABELS,
  WORK_ORDER_STATUS_BADGES,
} from '@/lib/labels';

interface WorkOrderRow {
  id: string;
  orderNo: string;
  roomLabel: string;
  kind: string;
  description: string;
  orderStatus: string;
  directEnterRepair: boolean;
  collectCost: string;
  partsCost: string;
  version: number;
}

interface ComplainRow {
  id: string;
  complainKind: string;
  submitterName: string;
  content: string;
  roomLabel: string;
  isHandled: boolean;
  isClosed: boolean;
  visitResultText: string | null;
  createdAt: string;
}

interface ViewingRow {
  id: string;
  roomLabel: string;
  visitorName: string;
  visitorPhoneMasked: string;
  lookingTime: string;
  timeSlot: string | null;
  allowDirectEnter: boolean;
  channelSource: string | null;
  resultCode: string | null;
  resultRemark: string | null;
}

interface CheckoutReqRow {
  id: string;
  contractId: string;
  contractNo: string;
  tenantName: string;
  roomLabel: string;
  requestType: string;
  expectedDate: string;
  reason: string | null;
  refundAccountName: string | null;
  refundBankName: string | null;
  refundAccountMasked: string | null;
  status: string;
}

interface WechatPaymentsPayload {
  summary: {
    wechatCount: number;
    wechatTotalAmount: string;
    pendingAuditCount: number;
    pendingAuditAmount: string;
    allChannelCount: number;
    allChannelAmount: string;
  };
  items: Array<{
    id: string;
    serialNumber: string;
    outTradeNo: string | null;
    storeName: string;
    paymentMethodCode: string;
    tradeAmount: string;
    lateAmount: string;
    auditStatus: string;
    finalAuditStatus: string;
    ledgerStatus: string;
    transactionAt: string;
    billCodes: string[];
    counterpartyName: string;
    propertyAddress: string;
  }>;
}

interface LandlordFeedbackRow {
  id: string;
  housingId: string | null;
  houseCode: string | null;
  housingAddress: string | null;
  storeName: string | null;
  landlordName: string;
  landlordPhoneMasked: string;
  category: string;
  content: string;
  status: string;
  replyText: string | null;
  handlerName: string | null;
  handledAt: string | null;
  createdAt: string;
}

interface WechatListingRow {
  id: string;
  roomId: string;
  storeName: string;
  houseCode: string;
  roomNumber: string;
  doorNumber: string;
  communityName: string;
  businessType: string;
  leaseState: string;
  roomPricingAmount: string;
  title: string;
  listedPrice: string;
  publishStatus: 'PUBLISHED' | 'UNLISTED';
  channels: string[];
  highlights: string | null;
  viewCount: number;
  inquiryCount: number;
  promoLogs: Array<{ id: string; action: string; channels: string[]; price: string; actorName: string; createdAt: string }>;
  updatedAt: string;
}

interface WechatListingsPayload {
  summary: {
    total: number;
    publishedCount: number;
    unlistedCount: number;
    totalViews: number;
    totalInquiries: number;
  };
  items: WechatListingRow[];
}

type WechatTab =
  | 'repair'
  | 'complain'
  | 'viewing'
  | 'checkout'
  | 'announcements'
  | 'payments'
  | 'landlord_feedback'
  | 'landlord_join'
  | 'reviews'
  | 'listings';

function normalizeWechatTab(raw: string | null): WechatTab {
  if (
    raw === 'complain' ||
    raw === 'viewing' ||
    raw === 'checkout' ||
    raw === 'announcements' ||
    raw === 'payments' ||
    raw === 'landlord_feedback' ||
    raw === 'landlord_join' ||
    raw === 'reviews' ||
    raw === 'listings'
  ) {
    return raw;
  }
  return 'repair';
}

function WeChatContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = normalizeWechatTab(searchParams.get('tab'));
  const [tab, setTab] = useState<WechatTab>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Viewing modal
  const [viewingOpen, setViewingOpen] = useState(false);
  const [vForm, setVForm] = useState({
    roomId: '',
    visitorName: '',
    visitorPhone: '',
    lookingTime: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    timeSlot: '15:00-16:00',
    allowDirectEnter: true,
    channelSource: '小程序预约',
  });

  // Payments filters
  const [payChannel, setPayChannel] = useState<'WECHAT' | 'ALL'>('WECHAT');
  const [payKeyword, setPayKeyword] = useState('');

  // Landlord feedback state
  const [fbStatusFilter, setFbStatusFilter] = useState('');
  const [fbCategoryFilter, setFbCategoryFilter] = useState('');
  const [fbKeyword, setFbKeyword] = useState('');
  const [fbCreateOpen, setFbCreateOpen] = useState(false);
  const [fbForm, setFbForm] = useState({
    housingId: '',
    landlordName: '',
    landlordPhone: '',
    category: 'SETTLEMENT' as 'SETTLEMENT' | 'MAINTENANCE' | 'CONTRACT' | 'SERVICE' | 'OTHER',
    content: '',
  });
  const [fbReplyTarget, setFbReplyTarget] = useState<LandlordFeedbackRow | null>(null);
  const [fbReplyForm, setFbReplyForm] = useState({ replyText: '', status: 'REPLIED' as 'REPLIED' | 'CLOSED' });

  // Listings state
  const [listStatusFilter, setListStatusFilter] = useState('');
  const [listChannelFilter, setListChannelFilter] = useState('');
  const [listKeyword, setListKeyword] = useState('');
  const [listingModalOpen, setListingModalOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<WechatListingRow | null>(null);
  const [listingForm, setListingForm] = useState({
    roomId: '',
    title: '',
    listedPrice: '',
    channels: ['WECHAT'] as Array<'WECHAT' | 'XIANYU' | 'WUBA_58'>,
    highlights: '',
    publishStatus: 'PUBLISHED' as 'PUBLISHED' | 'UNLISTED',
  });
  const [promoLogTarget, setPromoLogTarget] = useState<WechatListingRow | null>(null);

  // Confirm delete dialog
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'feedback' | 'listing'; id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data: wechatRepairs } = useQuery({
    queryKey: ['wechat-repairs', profile?.companyId],
    enabled: Boolean(profile && tab === 'repair'),
    queryFn: async () => (await apiRequest<WorkOrderRow[]>('/api/v1/work-orders?source=WECHAT_TENANT&pageSize=50')).data,
  });

  const { data: complains } = useQuery({
    queryKey: ['wechat-complains', profile?.companyId],
    enabled: Boolean(profile && tab === 'complain'),
    queryFn: async () => (await apiRequest<ComplainRow[]>('/api/v1/wechat/complains')).data,
  });

  const { data: viewings } = useQuery({
    queryKey: ['wechat-viewings', profile?.companyId],
    enabled: Boolean(profile && tab === 'viewing'),
    queryFn: async () => (await apiRequest<ViewingRow[]>('/api/v1/wechat/viewings')).data,
  });

  const { data: checkoutReqs } = useQuery({
    queryKey: ['wechat-checkouts', profile?.companyId],
    enabled: Boolean(profile && tab === 'checkout'),
    queryFn: async () => (await apiRequest<CheckoutReqRow[]>('/api/v1/wechat/checkout-requests')).data,
  });

  const payQuery = new URLSearchParams({ channel: payChannel });
  if (payKeyword.trim()) payQuery.set('keyword', payKeyword.trim());
  const { data: paymentsData } = useQuery({
    queryKey: ['wechat-payments', profile?.companyId, payChannel, payKeyword],
    enabled: Boolean(profile && tab === 'payments'),
    queryFn: async () => (await apiRequest<WechatPaymentsPayload>(`/api/v1/wechat/payments?${payQuery.toString()}`)).data,
  });

  const fbQuery = new URLSearchParams();
  if (fbStatusFilter) fbQuery.set('status', fbStatusFilter);
  if (fbCategoryFilter) fbQuery.set('category', fbCategoryFilter);
  if (fbKeyword.trim()) fbQuery.set('keyword', fbKeyword.trim());
  const { data: feedbacks } = useQuery({
    queryKey: ['wechat-feedbacks', profile?.companyId, fbStatusFilter, fbCategoryFilter, fbKeyword],
    enabled: Boolean(profile && tab === 'landlord_feedback'),
    queryFn: async () => (await apiRequest<LandlordFeedbackRow[]>(`/api/v1/wechat/landlord-feedbacks?${fbQuery.toString()}`)).data,
  });

  const listQuery = new URLSearchParams();
  if (listStatusFilter) listQuery.set('publishStatus', listStatusFilter);
  if (listChannelFilter) listQuery.set('channel', listChannelFilter);
  if (listKeyword.trim()) listQuery.set('keyword', listKeyword.trim());
  const { data: listingsData } = useQuery({
    queryKey: ['wechat-listings', profile?.companyId, listStatusFilter, listChannelFilter, listKeyword],
    enabled: Boolean(profile && tab === 'listings'),
    queryFn: async () => (await apiRequest<WechatListingsPayload>(`/api/v1/wechat/listings?${listQuery.toString()}`)).data,
  });

  const { data: allRooms } = useQuery({
    queryKey: ['wechat-all-rooms', profile?.companyId],
    enabled: Boolean(profile && (viewingOpen || listingModalOpen)),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; houseCode: string; roomNumber: string; pricingAmount: string; leaseState: string; communityName?: string }>>('/api/v1/rooms?pageSize=100')).data,
  });

  const { data: housingsList } = useQuery({
    queryKey: ['wechat-housings', profile?.companyId],
    enabled: Boolean(profile && fbCreateOpen),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; houseCode: string; doorNumber: string; communityName: string }>>('/api/v1/housings?pageSize=50')).data,
  });

  const refreshWechat = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['wechat-repairs'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-complains'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-viewings'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-checkouts'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-payments'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-feedbacks'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-listings'] }),
      queryClient.invalidateQueries({ queryKey: ['rooms'] }),
    ]);
  };

  const switchTab = (next: WechatTab) => {
    setActionError(null);
    setModalError(null);
    setTab(next);
    router.replace(`/wechat?tab=${next}`);
  };

  const handleTransitionRepair = async (wo: WorkOrderRow, nextStatus: string) => {
    setActionError(null);
    try {
      await apiRequest(`/api/v1/work-orders/${wo.id}/transition`, {
        method: 'POST',
        body: { nextStatus, version: wo.version },
      });
      setStatusNotice(`微信报修单 ${wo.orderNo} 状态已更新`);
      await refreshWechat();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleCloseComplain = async (c: ComplainRow) => {
    setActionError(null);
    try {
      await apiRequest(`/api/v1/wechat/complains/${c.id}/close`, {
        method: 'POST',
        body: { visitResultText: '客服已联系租客致歉并安排清理整改完毕，租客反馈满意' },
      });
      setStatusNotice('微信投诉建议已办结回访归档');
      await refreshWechat();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleCreateViewing = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const vacant = allRooms?.filter((r) => r.leaseState === 'VACANT') ?? [];
    const roomId = vForm.roomId || vacant[0]?.id || allRooms?.[0]?.id;
    if (!roomId) {
      setModalError('请先选择带看房源');
      return;
    }
    try {
      await apiRequest('/api/v1/wechat/viewings', {
        method: 'POST',
        body: { ...vForm, roomId, lookingTime: new Date(vForm.lookingTime).toISOString() },
      });
      setViewingOpen(false);
      setVForm((prev) => ({ ...prev, visitorName: '', visitorPhone: '' }));
      setStatusNotice('已登记微信预约看房日程');
      await refreshWechat();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '预约创建失败');
    }
  };

  const handleViewingResult = async (id: string, resultCode: 'INTENDED' | 'RESERVED' | 'NO_INTEREST') => {
    setActionError(null);
    try {
      await apiRequest(`/api/v1/wechat/viewings/${id}/result`, {
        method: 'POST',
        body: { resultCode, resultRemark: '带看完成现场反馈' },
      });
      setStatusNotice('已回填带看结果');
      await refreshWechat();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleProcessCheckout = async (id: string, status: 'IN_PROGRESS' | 'APPROVED' | 'REJECTED') => {
    setActionError(null);
    try {
      await apiRequest(`/api/v1/wechat/checkout-requests/${id}/process`, {
        method: 'POST',
        body: { status },
      });
      setStatusNotice(status === 'APPROVED' ? '已审核通过并联动房间打标待退/待转租' : '已更新自助退转租申请状态');
      await refreshWechat();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleIssueTempPassword = async (id: string) => {
    setActionError(null);
    try {
      const res = await apiRequest<{ passcodePlain: string; deviceSerialNo: string; validEndAt: string }>(
        `/api/v1/wechat/viewings/${id}/issue-temp-password`,
        { method: 'POST' },
      );
      setStatusNotice(`已下发门锁 ${res.data.deviceSerialNo} 2小时看房临时密码：${res.data.passcodePlain}`);
      await queryClient.invalidateQueries({ queryKey: ['iot-passwords'] });
    } catch (err) {
      setActionError(`密码下发提示：${(err as Error).message}`);
    }
  };

  const handleExportPaymentsCsv = () => {
    if (!paymentsData) return;
    exportToCsv(
      `微信收款流水_${new Date().toISOString().slice(0, 10)}`,
      ['流水号', '门店', '支付方式', '交易金额', '关联账单', '付款方/房源', '审核状态', '交易时间'],
      paymentsData.items.map((p) => [
        p.serialNumber,
        p.storeName,
        PAYMENT_METHOD_LABELS[p.paymentMethodCode] || p.paymentMethodCode,
        p.tradeAmount,
        p.billCodes.join('; '),
        `${p.counterpartyName} (${p.propertyAddress})`,
        FLOW_STAGE_BADGES[p.finalAuditStatus]?.label || p.finalAuditStatus,
        p.transactionAt.slice(0, 16).replace('T', ' '),
      ]),
    );
  };

  const handleCreateFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      await apiRequest('/api/v1/wechat/landlord-feedbacks', {
        method: 'POST',
        body: {
          housingId: fbForm.housingId || null,
          landlordName: fbForm.landlordName.trim(),
          landlordPhone: fbForm.landlordPhone.trim(),
          category: fbForm.category,
          content: fbForm.content.trim(),
        },
      });
      setFbCreateOpen(false);
      setFbForm({ housingId: '', landlordName: '', landlordPhone: '', category: 'SETTLEMENT', content: '' });
      setStatusNotice('已登记房东微信反馈单');
      await refreshWechat();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '提交反馈失败');
    }
  };

  const handleReplyFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbReplyTarget) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/wechat/landlord-feedbacks/${fbReplyTarget.id}/reply`, {
        method: 'POST',
        body: {
          replyText: fbReplyForm.replyText.trim(),
          status: fbReplyForm.status,
        },
      });
      setFbReplyTarget(null);
      setStatusNotice('已回复房东并更新工单状态');
      await refreshWechat();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '回复提交失败');
    }
  };

  const openCreateListing = () => {
    setModalError(null);
    setEditingListing(null);
    setListingForm({
      roomId: '',
      title: '',
      listedPrice: '',
      channels: ['WECHAT'],
      highlights: '',
      publishStatus: 'PUBLISHED',
    });
    setListingModalOpen(true);
  };

  const openEditListing = (l: WechatListingRow) => {
    setModalError(null);
    setEditingListing(l);
    setListingForm({
      roomId: l.roomId,
      title: l.title,
      listedPrice: l.listedPrice,
      channels: (l.channels.length > 0 ? l.channels : ['WECHAT']) as Array<'WECHAT' | 'XIANYU' | 'WUBA_58'>,
      highlights: l.highlights || '',
      publishStatus: l.publishStatus,
    });
    setListingModalOpen(true);
  };

  const toggleListingChannel = (ch: 'WECHAT' | 'XIANYU' | 'WUBA_58') => {
    setListingForm((prev) => {
      const exists = prev.channels.includes(ch);
      if (exists && prev.channels.length === 1) return prev;
      return {
        ...prev,
        channels: exists ? prev.channels.filter((x) => x !== ch) : [...prev.channels, ch],
      };
    });
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const listedPrice = normalizeMoneyInput(listingForm.listedPrice);
    try {
      if (editingListing) {
        await apiRequest(`/api/v1/wechat/listings/${editingListing.id}`, {
          method: 'PATCH',
          body: {
            title: listingForm.title.trim(),
            listedPrice,
            channels: listingForm.channels,
            highlights: listingForm.highlights.trim() || null,
            publishStatus: listingForm.publishStatus,
          },
        });
        setStatusNotice('已更新发房推广信息并记录渠道日志');
      } else {
        const roomId = listingForm.roomId || allRooms?.[0]?.id;
        if (!roomId) {
          setModalError('请选择需要发房的房间');
          return;
        }
        await apiRequest('/api/v1/wechat/listings', {
          method: 'POST',
          body: {
            roomId,
            title: listingForm.title.trim(),
            listedPrice,
            channels: listingForm.channels,
            highlights: listingForm.highlights.trim() || null,
            publishStatus: listingForm.publishStatus,
          },
        });
        setStatusNotice('已完成微信发房上架推广');
      }
      setListingModalOpen(false);
      await refreshWechat();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '发房保存失败');
    }
  };

  const handleToggleListingStatus = async (l: WechatListingRow) => {
    setActionError(null);
    const next = l.publishStatus === 'PUBLISHED' ? 'UNLISTED' : 'PUBLISHED';
    try {
      await apiRequest(`/api/v1/wechat/listings/${l.id}`, {
        method: 'PATCH',
        body: { publishStatus: next },
      });
      setStatusNotice(next === 'PUBLISHED' ? '房源已重新上架微站推广' : '房源已下架撤回');
      await refreshWechat();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '状态切换失败');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setModalError(null);
    try {
      if (deleteTarget.kind === 'feedback') {
        await apiRequest(`/api/v1/wechat/landlord-feedbacks/${deleteTarget.id}`, { method: 'DELETE' });
        setStatusNotice('已删除该房东反馈记录');
      } else {
        await apiRequest(`/api/v1/wechat/listings/${deleteTarget.id}`, { method: 'DELETE' });
        setStatusNotice('已删除该发房推广记录');
      }
      setDeleteTarget(null);
      await refreshWechat();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">微信租客与房东服务</h1>

        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap gap-1 rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            {[
              { id: 'repair', label: '微信报修', icon: Wrench },
              { id: 'complain', label: '微信投诉', icon: MessageSquare },
              { id: 'viewing', label: '预约看房', icon: CalendarClock },
              { id: 'checkout', label: '退房转租', icon: LogOut },
              { id: 'announcements', label: '微信公告', icon: Megaphone },
              { id: 'payments', label: '微信收款', icon: Coins },
              { id: 'landlord_feedback', label: '房东反馈', icon: MessageSquareText },
              { id: 'landlord_join', label: '房东加盟', icon: Handshake },
              { id: 'reviews', label: '评价管理', icon: Star },
              { id: 'listings', label: '微信发房', icon: Building2 },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id as WechatTab)}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 whitespace-nowrap transition ${
                    tab === t.id ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2">
            {tab === 'viewing' && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setViewingOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" /> 新增预约看房
              </button>
            )}
            {tab === 'payments' && (
              <button type="button" onClick={handleExportPaymentsCsv} className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium">
                <Download className="h-3.5 w-3.5 text-[#245ce5]" /> 导出收款 CSV
              </button>
            )}
            {tab === 'landlord_feedback' && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setFbCreateOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" /> 登记房东反馈
              </button>
            )}
            {tab === 'listings' && (
              <button type="button" onClick={openCreateListing} className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium">
                <Plus className="h-3.5 w-3.5" /> 新增微信发房
              </button>
            )}
          </div>
        </div>

        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}
        {actionError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{actionError}</div>}

        {/* TAB 1: WECHAT REPAIR */}
        {tab === 'repair' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">工单编号</th>
                  <th className="px-3 py-2.5">房源 / 报修内容</th>
                  <th className="px-3 py-2.5">当前状态</th>
                  <th className="px-3 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {wechatRepairs?.map((wo) => {
                  const badge = WORK_ORDER_STATUS_BADGES[wo.orderStatus] || WORK_ORDER_STATUS_BADGES.SUBMITTED;
                  return (
                    <tr key={wo.id} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#245ce5]">
                        {wo.orderNo}
                        <div className="text-[11px] font-normal text-[#8b8fa3]">{WORK_ORDER_KIND_LABELS[wo.kind]}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[#191b2e]">
                          {wo.roomLabel} {wo.directEnterRepair && <span className="ml-1 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[10px] text-[#216c54]">租客允许直接进门</span>}
                        </div>
                        <div className="text-[11px] text-[#647189]">{wo.description}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className={badge.className}>{badge.label}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {wo.orderStatus === 'PRE_AUDIT_PENDING' && (
                          <button type="button" onClick={() => void handleTransitionRepair(wo, 'SUBMITTED')} className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]">
                            <ShieldCheck className="h-3 w-3" /> 客服接单审核
                          </button>
                        )}
                        {wo.orderStatus === 'SUBMITTED' && (
                          <button type="button" onClick={() => void handleTransitionRepair(wo, 'DISPATCHED')} className="mw-btn-primary px-2.5 py-1 text-[11px]">
                            指派师傅上门
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: COMPLAINS */}
        {tab === 'complain' && (
          <div className="space-y-3">
            {complains?.map((c) => (
              <div key={c.id} className="mw-card flex flex-wrap items-center justify-between gap-4 p-4 text-[13px]">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#e4eeff] px-2 py-0.5 text-[11px] font-semibold text-[#185bb1]">
                      {c.complainKind === 'COMPLAIN' ? '投诉工单' : '改善建议'}
                    </span>
                    <span className="font-semibold text-[#191b2e]">{c.submitterName}</span>
                    <span className="text-[12px] text-[#647189]">· {c.roomLabel}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c.isClosed ? 'bg-[#edf8f2] text-[#216c54]' : 'bg-[#fef7ec] text-[#9a5b10]'}`}>
                      {c.isClosed ? '已回访闭环' : c.isHandled ? '已受理待回访' : '待受理'}
                    </span>
                  </div>
                  <p className="text-[#293746]">{c.content}</p>
                  {c.visitResultText && <p className="text-[12px] text-[#216c54]">回访结论：{c.visitResultText}</p>}
                </div>
                {!c.isClosed && (
                  <button type="button" onClick={() => void handleCloseComplain(c)} className="mw-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[12px]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> 受理并回访结案
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: VIEWINGS */}
        {tab === 'viewing' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">约看房源</th>
                  <th className="px-3 py-2.5">预约人 / 渠道</th>
                  <th className="px-3 py-2.5">预约看房时间段</th>
                  <th className="px-3 py-2.5">带看结果反馈</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {viewings?.map((v) => (
                  <tr key={v.id} className="hover:bg-[#f8fbff]">
                    <td className="px-3 py-2.5 font-medium text-[#191b2e]">
                      {v.roomLabel}
                      {v.allowDirectEnter && <span className="ml-1.5 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[10px] text-[#216c54]">可密码自助看房</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {v.visitorName} ({v.visitorPhoneMasked})
                      <div className="text-[11px] text-[#8b8fa3]">{v.channelSource || '微信官微'}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#4f5368]">
                      {v.lookingTime.slice(0, 10)} {v.timeSlot || ''}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {v.resultCode ? (
                          <div>
                            <span className="rounded bg-[#e4eeff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1]">
                              {WECHAT_VIEWING_RESULT_LABELS[v.resultCode] || v.resultCode}
                            </span>
                            {v.resultRemark && <div className="mt-0.5 text-[11px] text-[#647189]">{v.resultRemark}</div>}
                          </div>
                        ) : (
                          <div className="flex gap-1">
                            <button type="button" onClick={() => void handleViewingResult(v.id, 'INTENDED')} className="mw-btn-primary px-2 py-1 text-[11px]">标记有意向</button>
                            <button type="button" onClick={() => void handleViewingResult(v.id, 'NO_INTEREST')} className="mw-btn-secondary px-2 py-1 text-[11px]">暂不合适</button>
                          </div>
                        )}
                        {v.allowDirectEnter && (
                          <button type="button" onClick={() => void handleIssueTempPassword(v.id)} className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]">
                            <KeyRound className="h-3 w-3" /> 下发看房临时密码
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: CHECKOUT & SUBLEASE REQUESTS */}
        {tab === 'checkout' && (
          <div className="space-y-3">
            {checkoutReqs?.map((r) => {
              const badge = WECHAT_CHECKOUT_STATUS_BADGES[r.status] || WECHAT_CHECKOUT_STATUS_BADGES.PENDING;
              return (
                <div key={r.id} className="mw-card flex flex-wrap items-center justify-between gap-4 p-4 text-[13px]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#fff6f5] px-2 py-0.5 text-[11px] font-semibold text-[#a43e42]">
                        {r.requestType === 'CHECKOUT' ? '微信退房申请' : '微信转租申请'}
                      </span>
                      <span className="font-mono font-semibold text-[#245ce5]">{r.contractNo}</span>
                      <span className="font-semibold text-[#191b2e]">{r.tenantName}</span>
                      <span className="text-[#647189]">· {r.roomLabel} · 期望日 {r.expectedDate}</span>
                      <span className={badge.className}>{badge.label}</span>
                    </div>
                    <div className="text-[12px] text-[#4f5368]">申请原因：{r.reason || '租客在线自助提交'}</div>
                    {r.refundAccountMasked && (
                      <div className="text-[12px] text-[#216c54]">
                        退款银行账户：{r.refundAccountName} · {r.refundBankName} ({r.refundAccountMasked})
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {(r.status === 'PENDING' || r.status === 'IN_PROGRESS') && (
                      <>
                        <button type="button" onClick={() => void handleProcessCheckout(r.id, 'APPROVED')} className="mw-btn-primary px-3 py-1.5 text-[12px]">
                          核准并打标房态
                        </button>
                        <button type="button" onClick={() => void handleProcessCheckout(r.id, 'REJECTED')} className="mw-btn-secondary px-3 py-1.5 text-[12px] text-[#a43e42]">
                          驳回申请
                        </button>
                      </>
                    )}
                    {r.status === 'APPROVED' && r.requestType === 'CHECKOUT' && (
                      <Link href={`/contracts?tab=tenant&checkoutContractId=${r.contractId}`} className="mw-btn-primary px-3 py-1.5 text-[12px]">
                        代办退房结算
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 5: WECHAT PAYMENTS */}
        {tab === 'payments' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">微信线上收款笔数</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#216c54]">{paymentsData?.summary.wechatCount ?? 0} 笔</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">微信渠道实收总额</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#245ce5]">¥{paymentsData?.summary.wechatTotalAmount ?? '0.00'}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">待四段终审流水 ({paymentsData?.summary.pendingAuditCount ?? 0} 笔)</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#9a5b10]">¥{paymentsData?.summary.pendingAuditAmount ?? '0.00'}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">全渠道收款流水参考</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#191b2e]">¥{paymentsData?.summary.allChannelAmount ?? '0.00'}</div>
              </div>
            </div>

            <div className="mw-card flex flex-wrap items-center gap-2.5 p-3 text-[12px]">
              <MwSelect size="sm" value={payChannel} onChange={(e) => setPayChannel(e.target.value as 'WECHAT' | 'ALL')}>
                <option value="WECHAT">仅微信线上付款流水</option>
                <option value="ALL">全部收款渠道对照</option>
              </MwSelect>
              <input
                value={payKeyword}
                onChange={(e) => setPayKeyword(e.target.value)}
                placeholder="搜索流水号、租客名、账单号、物业地址..."
                className="h-[32px] w-64 rounded-[8px] border border-[#dce4ec] px-2.5"
              />
            </div>

            <div className="mw-card overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                  <tr>
                    <th className="px-3 py-2.5">流水号</th>
                    <th className="px-3 py-2.5">归属门店 / 方式</th>
                    <th className="px-3 py-2.5">租客 / 物业房源</th>
                    <th className="px-3 py-2.5">关联账单号</th>
                    <th className="px-3 py-2.5">实收金额</th>
                    <th className="px-3 py-2.5">审核进度</th>
                    <th className="px-3 py-2.5">到账时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f6fa]">
                  {paymentsData?.items.map((p) => {
                    const stBadge = FLOW_STAGE_BADGES[p.finalAuditStatus] || FLOW_STAGE_BADGES.PENDING;
                    return (
                      <tr key={p.id} className="hover:bg-[#f8fbff]">
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#245ce5]">{p.serialNumber}</td>
                        <td className="px-3 py-2.5 text-[#4f5368]">
                          <div>{p.storeName}</div>
                          <div className="text-[11px] text-[#216c54]">{PAYMENT_METHOD_LABELS[p.paymentMethodCode] || p.paymentMethodCode}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-[#191b2e]">{p.counterpartyName}</div>
                          <div className="text-[11px] text-[#8b8fa3]">{p.propertyAddress}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[#526077]">{p.billCodes.join(', ') || '-'}</td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#216c54]">¥{p.tradeAmount}</td>
                        <td className="px-3 py-2.5"><span className={stBadge.className}>{stBadge.label}</span></td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[#647189]">{p.transactionAt.slice(0, 16).replace('T', ' ')}</td>
                      </tr>
                    );
                  })}
                  {paymentsData && paymentsData.items.length === 0 && (
                    <tr><td colSpan={7} className="py-8 text-center text-[#8b8fa3]">暂无匹配的微信线上收款记录</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: LANDLORD FEEDBACK */}
        {tab === 'landlord_feedback' && (
          <div className="space-y-3">
            <div className="mw-card flex flex-wrap items-center gap-2.5 p-3 text-[12px]">
              <MwSelect size="sm" value={fbStatusFilter} onChange={(e) => setFbStatusFilter(e.target.value)}>
                <option value="">全部处理状态</option>
                <option value="PENDING">待回复</option>
                <option value="REPLIED">已回复</option>
                <option value="CLOSED">已完结</option>
              </MwSelect>
              <MwSelect size="sm" value={fbCategoryFilter} onChange={(e) => setFbCategoryFilter(e.target.value)}>
                <option value="">全部反馈分类</option>
                <option value="SETTLEMENT">租金结算咨询</option>
                <option value="MAINTENANCE">房源检修报修</option>
                <option value="CONTRACT">托管合同事宜</option>
                <option value="SERVICE">管家服务评价</option>
                <option value="OTHER">其他反馈</option>
              </MwSelect>
              <input
                value={fbKeyword}
                onChange={(e) => setFbKeyword(e.target.value)}
                placeholder="搜索业主姓名、房号、反馈正文..."
                className="h-[32px] w-60 rounded-[8px] border border-[#dce4ec] px-2.5"
              />
            </div>

            <div className="space-y-2.5">
              {feedbacks?.map((f) => {
                const badge = LANDLORD_FEEDBACK_STATUS_BADGES[f.status] || LANDLORD_FEEDBACK_STATUS_BADGES.PENDING;
                return (
                  <div key={f.id} className="mw-card flex flex-wrap items-start justify-between gap-4 p-4 text-[12.5px]">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#e4eeff] px-2 py-0.5 text-[11px] font-semibold text-[#185bb1]">
                          {LANDLORD_FEEDBACK_CATEGORY_LABELS[f.category] || f.category}
                        </span>
                        <span className="font-semibold text-[#191b2e]">{f.landlordName}</span>
                        <span className="font-mono text-[#647189]">({f.landlordPhoneMasked})</span>
                        {f.housingAddress && <span className="text-[#526077]">· {f.houseCode} · {f.housingAddress}</span>}
                        <span className={badge.className}>{badge.label}</span>
                      </div>
                      <p className="text-[#293746]">{f.content}</p>
                      {f.replyText && (
                        <div className="rounded-[8px] border border-[#bfe5d2] bg-[#edf8f2] px-3 py-1.5 text-[12px] text-[#216c54]">
                          官方回复（{f.handlerName || '管家团队'}）：{f.replyText}
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setFbReplyTarget(f);
                          setFbReplyForm({ replyText: f.replyText || '', status: 'REPLIED' });
                        }}
                        className="mw-btn-primary px-3 py-1.5 text-[12px]"
                      >
                        {f.replyText ? '更新回复' : '回复业主'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setDeleteTarget({ kind: 'feedback', id: f.id, label: `${f.landlordName} 的反馈` });
                        }}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-1.5 text-[12px] text-[#a43e42]"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> 删除
                      </button>
                    </div>
                  </div>
                );
              })}
              {feedbacks && feedbacks.length === 0 && (
                <div className="mw-card py-8 text-center text-[12px] text-[#8b8fa3]">暂无房东微信反馈记录</div>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: WECHAT LISTINGS */}
        {tab === 'listings' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">累计推广房源</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#191b2e]">{listingsData?.summary.total ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">上架推广中</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#216c54]">{listingsData?.summary.publishedCount ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">已下架暂停</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#647189]">{listingsData?.summary.unlistedCount ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">小程序累计曝光</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#245ce5]">{listingsData?.summary.totalViews ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">意向咨询转化</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#9a5b10]">{listingsData?.summary.totalInquiries ?? 0}</div>
              </div>
            </div>

            <div className="mw-card flex flex-wrap items-center gap-2.5 p-3 text-[12px]">
              <MwSelect size="sm" value={listStatusFilter} onChange={(e) => setListStatusFilter(e.target.value)}>
                <option value="">全部上架状态</option>
                <option value="PUBLISHED">上架推广中</option>
                <option value="UNLISTED">已下架</option>
              </MwSelect>
              <MwSelect size="sm" value={listChannelFilter} onChange={(e) => setListChannelFilter(e.target.value)}>
                <option value="">全部分发渠道</option>
                <option value="WECHAT">微信找房小程序</option>
                <option value="XIANYU">闲鱼租房</option>
                <option value="WUBA_58">58 同城/安居客</option>
              </MwSelect>
              <input
                value={listKeyword}
                onChange={(e) => setListKeyword(e.target.value)}
                placeholder="搜索推广标题、小区、房号..."
                className="h-[32px] w-60 rounded-[8px] border border-[#dce4ec] px-2.5"
              />
            </div>

            <div className="mw-card overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                  <tr>
                    <th className="px-3 py-2.5">房源编号与小区</th>
                    <th className="px-3 py-2.5">发房标题与亮点</th>
                    <th className="px-3 py-2.5">发房租金 / 房态定价</th>
                    <th className="px-3 py-2.5">分发渠道</th>
                    <th className="px-3 py-2.5">曝光 / 咨询</th>
                    <th className="px-3 py-2.5">状态</th>
                    <th className="px-3 py-2.5">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f6fa]">
                  {listingsData?.items.map((l) => {
                    const st = LISTING_STATUS_BADGES[l.publishStatus] || LISTING_STATUS_BADGES.PUBLISHED;
                    return (
                      <tr key={l.id} className="hover:bg-[#f8fbff]">
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-semibold text-[#245ce5]">{l.houseCode}-{l.roomNumber}</div>
                          <div className="text-[11px] text-[#647189]">{l.communityName} · {l.storeName}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-[#191b2e]">{l.title}</div>
                          {l.highlights && <div className="text-[11px] text-[#8b8fa3]">{l.highlights}</div>}
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-semibold text-[#216c54]">¥{l.listedPrice}/月</div>
                          <div className="text-[11px] text-[#8b8fa3]">定价 ¥{l.roomPricingAmount}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {l.channels.map((ch) => (
                              <span key={ch} className="rounded bg-[#e4eeff] px-1.5 py-0.5 text-[10.5px] font-medium text-[#185bb1]">
                                {LISTING_CHANNEL_LABELS[ch] || ch}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[#4f5368]">{l.viewCount} / {l.inquiryCount}</td>
                        <td className="px-3 py-2.5"><span className={st.className}>{st.label}</span></td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            <button type="button" onClick={() => openEditListing(l)} className="inline-flex items-center gap-0.5 rounded border border-[#dce4ec] px-2 py-1 text-[11px] text-[#245ce5]">
                              <Edit3 className="h-3 w-3" /> 编辑
                            </button>
                            <button type="button" onClick={() => void handleToggleListingStatus(l)} className="mw-btn-secondary px-2 py-1 text-[11px]">
                              {l.publishStatus === 'PUBLISHED' ? '下架' : '上架'}
                            </button>
                            <button type="button" onClick={() => setPromoLogTarget(l)} className="inline-flex items-center gap-0.5 rounded border border-[#dce4ec] px-2 py-1 text-[11px] text-[#526077]">
                              <History className="h-3 w-3" /> 日志({l.promoLogs.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setDeleteTarget({ kind: 'listing', id: l.id, label: `${l.houseCode}-${l.roomNumber} 发房推广` });
                              }}
                              className="rounded border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {listingsData && listingsData.items.length === 0 && (
                    <tr><td colSpan={7} className="py-8 text-center text-[#8b8fa3]">暂无微信发房记录</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'announcements' && <WechatAnnouncementsTab onNotify={(msg) => setStatusNotice(msg)} />}
        {tab === 'landlord_join' && <WechatLandlordJoinsTab onNotify={(msg) => setStatusNotice(msg)} />}
        {tab === 'reviews' && <WechatReviewsTab onNotify={(msg) => setStatusNotice(msg)} />}

        {/* Create Viewing Modal */}
        {viewingOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateViewing(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">新增预约看房排期</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <MwSelect
                size="md"
                value={vForm.roomId || allRooms?.find((r) => r.leaseState === 'VACANT')?.id || allRooms?.[0]?.id || ''}
                onChange={(e) => setVForm({ ...vForm, roomId: e.target.value })}
                className="w-full"
              >
                {(allRooms?.filter((r) => r.leaseState === 'VACANT') ?? []).map((r) => (
                  <option key={r.id} value={r.id}>{r.communityName} · {r.houseCode} · {r.roomNumber}</option>
                ))}
              </MwSelect>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="访客姓名（如 张先生）" value={vForm.visitorName} onChange={(e) => setVForm({ ...vForm, visitorName: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input required placeholder="访客手机（11位）" value={vForm.visitorPhone} onChange={(e) => setVForm({ ...vForm, visitorPhone: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="datetime-local" value={vForm.lookingTime} onChange={(e) => setVForm({ ...vForm, lookingTime: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input placeholder="预约时段" value={vForm.timeSlot} onChange={(e) => setVForm({ ...vForm, timeSlot: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#4f5368]">
                <input type="checkbox" checked={vForm.allowDirectEnter} onChange={(e) => setVForm({ ...vForm, allowDirectEnter: e.target.checked })} />
                授权下发看房临时门锁密码
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setViewingOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">提交预约</button>
              </div>
            </form>
          </div>
        )}

        {/* Create Feedback Modal */}
        {fbCreateOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateFeedback(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">登记房东反馈单</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <MwSelect size="md" value={fbForm.housingId} onChange={(e) => setFbForm({ ...fbForm, housingId: e.target.value })} className="w-full">
                <option value="">不限定具体房源</option>
                {housingsList?.map((h) => (
                  <option key={h.id} value={h.id}>{h.houseCode} · {h.communityName} {h.doorNumber}</option>
                ))}
              </MwSelect>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="业主姓名" value={fbForm.landlordName} onChange={(e) => setFbForm({ ...fbForm, landlordName: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2" />
                <input required placeholder="业主手机号" value={fbForm.landlordPhone} onChange={(e) => setFbForm({ ...fbForm, landlordPhone: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2" />
              </div>
              <MwSelect size="md" value={fbForm.category} onChange={(e) => setFbForm({ ...fbForm, category: e.target.value as typeof fbForm.category })} className="w-full">
                <option value="SETTLEMENT">租金结算咨询</option>
                <option value="MAINTENANCE">房源检修报修</option>
                <option value="CONTRACT">托管合同事宜</option>
                <option value="SERVICE">管家服务评价</option>
                <option value="OTHER">其他反馈</option>
              </MwSelect>
              <textarea required rows={3} placeholder="详细反馈内容..." value={fbForm.content} onChange={(e) => setFbForm({ ...fbForm, content: e.target.value })} className="w-full rounded border border-[#dce4ec] p-2" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFbCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">提交反馈</button>
              </div>
            </form>
          </div>
        )}

        {/* Reply Feedback Modal */}
        {fbReplyTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleReplyFeedback(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">回复业主 — {fbReplyTarget.landlordName}</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <textarea required rows={3} placeholder="请输入处理结果及官方答复..." value={fbReplyForm.replyText} onChange={(e) => setFbReplyForm({ ...fbReplyForm, replyText: e.target.value })} className="w-full rounded border border-[#dce4ec] p-2" />
              <MwSelect size="md" value={fbReplyForm.status} onChange={(e) => setFbReplyForm({ ...fbReplyForm, status: e.target.value as 'REPLIED' | 'CLOSED' })} className="w-full">
                <option value="REPLIED">标记为已回复</option>
                <option value="CLOSED">回复并直接结单</option>
              </MwSelect>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFbReplyTarget(null)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">确认回复</button>
              </div>
            </form>
          </div>
        )}

        {/* Create/Edit Wechat Listing Modal */}
        {listingModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSaveListing(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">{editingListing ? '编辑微信发房推广' : '新增微信发房上架'}</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              {!editingListing && (
                <MwSelect
                  size="md"
                  value={listingForm.roomId || allRooms?.[0]?.id || ''}
                  onChange={(e) => {
                    const rm = allRooms?.find((r) => r.id === e.target.value);
                    setListingForm((prev) => ({
                      ...prev,
                      roomId: e.target.value,
                      listedPrice: prev.listedPrice || rm?.pricingAmount || '',
                    }));
                  }}
                  className="w-full"
                >
                  {allRooms?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.communityName} · {r.houseCode}-{r.roomNumber} (定价 ¥{r.pricingAmount})
                    </option>
                  ))}
                </MwSelect>
              )}
              <input required placeholder="推广标题（如：近地铁精装南卧押一付一）" value={listingForm.title} onChange={(e) => setListingForm({ ...listingForm, title: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2" />
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="发房挂牌价 (元)" value={listingForm.listedPrice} onChange={(e) => setListingForm({ ...listingForm, listedPrice: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono" />
                <MwSelect size="md" value={listingForm.publishStatus} onChange={(e) => setListingForm({ ...listingForm, publishStatus: e.target.value as 'PUBLISHED' | 'UNLISTED' })}>
                  <option value="PUBLISHED">立即上架推广</option>
                  <option value="UNLISTED">保存为下架草稿</option>
                </MwSelect>
              </div>
              <input placeholder="房源卖点标签（逗号分隔，如 民水民电,独卫,近地铁）" value={listingForm.highlights} onChange={(e) => setListingForm({ ...listingForm, highlights: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2" />
              <div className="space-y-1 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                <div className="font-medium text-[#4f5368]">同步推广渠道：</div>
                <div className="flex flex-wrap gap-3 pt-1">
                  {(['WECHAT', 'XIANYU', 'WUBA_58'] as const).map((ch) => (
                    <label key={ch} className="flex items-center gap-1.5">
                      <input type="checkbox" checked={listingForm.channels.includes(ch)} onChange={() => toggleListingChannel(ch)} />
                      {LISTING_CHANNEL_LABELS[ch]}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setListingModalOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">保存发布</button>
              </div>
            </form>
          </div>
        )}

        {/* Promo Logs Modal */}
        {promoLogTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-lg space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                推广操作日志 — {promoLogTarget.houseCode}-{promoLogTarget.roomNumber}
              </h3>
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {promoLogTarget.promoLogs.map((log) => (
                  <div key={log.id} className="rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                    <div className="flex justify-between font-medium text-[#191b2e]">
                      <span>{log.action} · {log.actorName}</span>
                      <span className="font-mono text-[#245ce5]">¥{log.price}</span>
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-[#647189]">
                      <span>渠道：{log.channels.map((c) => LISTING_CHANNEL_LABELS[c] || c).join(' / ')}</span>
                      <span className="font-mono">{log.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end pt-2">
                <button type="button" onClick={() => setPromoLogTarget(null)} className="mw-btn-primary px-4 py-2">关闭</button>
              </div>
            </div>
          </div>
        )}

        <MwConfirmDialog
          open={Boolean(deleteTarget)}
          title="确认删除记录"
          description={`删除「${deleteTarget?.label ?? ''}」后不可直接恢复，确认继续吗？`}
          confirmText="确认删除"
          loading={deleting}
          error={modalError}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => {
            if (!deleting) {
              setModalError(null);
              setDeleteTarget(null);
            }
          }}
        />
      </div>
    </AppShell>
  );
}

export default function WeChatPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载微信管理中心...</div>}>
      <WeChatContent />
    </Suspense>
  );
}
