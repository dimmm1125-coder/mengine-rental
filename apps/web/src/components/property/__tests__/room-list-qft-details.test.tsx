// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mergeSavedColumnConfig,
  QFT_CENTRALIZED_COLUMNS,
  type QftRentColumnDef,
} from '@/components/qft/qft-rent-columns';
import { QftFrozenRegisterDialog } from '@/components/qft/qft-frozen-register-dialog';
import { RegisterTenantModal } from '../register-tenant-modal';

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: async () => undefined }),
  useQuery: (options: { queryKey?: unknown[] }) => {
    if (options.queryKey?.[0] === 'room-sign-precheck') {
      return { data: frozenPrecheckFixture(), refetch: async () => undefined };
    }
    if (options.queryKey?.[0] === 'leasing-default-sets') {
      return { data: {} };
    }
    return { data: undefined };
  },
}));

vi.mock('@/lib/api', () => ({
  apiRequest: vi.fn(async () => ({ data: {} })),
}));

function frozenPrecheckFixture() {
  return {
    roomId: 'room-frozen-1',
    housingId: 'housing-1',
    businessType: 'CENTRALIZED',
    houseCode: 'QFT45-FROZEN-1',
    roomNumber: '101',
    huxing: '一室一厅',
    insideAreaSqm: null,
    totalAreaSqm: null,
    storeName: '测试-勿用 门店A',
    recordedAt: '2026-11-01',
    communityName: '测试-勿用 小区A',
    doorNumber: '1-1',
    leaseState: 'VACANT',
    isFrozen: true,
    canSign: false,
    blockers: [{ code: 'ROOM_FROZEN', message: '房源已冻结，禁止签约' }],
    warnings: [],
    landlordEndTime: null,
    propertyVerify: { required: false, verified: true, verifyNo: null, verifyStatus: 'PASSED' },
    availableDeposits: [],
    pricingAmount: '3000.00',
  };
}

function readSource(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

describe('集中列表细节（第4批 4.5）', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value: vi.fn() },
      close: { configurable: true, value: vi.fn() },
    });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
    vi.unstubAllGlobals();
  });

  it('集中默认列顺序与全房通原图逐字一致（CE-03）', () => {
    const visible = QFT_CENTRALIZED_COLUMNS.filter((col) => col.visible).map((col) => col.label);
    expect(visible).toEqual([
      '店面',
      '物业地址',
      '门牌号',
      '户型',
      '租客姓名',
      '特色标签',
      '租赁期限',
      '定金',
      '空置期',
      '业务人员',
    ]);
    // 「操作」列由表格单独渲染，不进入列配置；默认可见列之后不能再插入可见列。
    expect(QFT_CENTRALIZED_COLUMNS.filter((col) => col.visible)).toHaveLength(10);
  });

  it('用户已保存的旧列设置仍按 key 合并，不重置也不报错', () => {
    // 旧版本由合租列过滤得到，顺序不同、且没有 huxing。
    const saved: QftRentColumnDef[] = [
      { key: 'storeName', label: '店面', visible: true },
      { key: 'doorNumber', label: '门牌号', visible: false },
      { key: 'activeTenantNameMasked', label: '租客姓名', visible: true },
      { key: 'pricingAmount', label: '自定义定价列', visible: true },
    ];
    const merged = mergeSavedColumnConfig(QFT_CENTRALIZED_COLUMNS, saved);
    // 已保存的可见性优先：门牌号被用户关掉，租客姓名保持开启。
    expect(merged.find((col) => col.key === 'doorNumber')?.visible).toBe(false);
    expect(merged.find((col) => col.key === 'activeTenantNameMasked')?.visible).toBe(true);
    // 旧存档里存在但新规格未声明的列追加在末尾，不能丢。
    const custom = merged.find((col) => col.key === 'pricingAmount');
    expect(custom?.label).toBe('自定义定价列');
    expect(custom?.visible).toBe(true);
    // 新默认列仍在，顺序不被旧存档打乱。
    expect(merged.slice(0, 10).map((col) => col.key)).toEqual(
      QFT_CENTRALIZED_COLUMNS.slice(0, 10).map((col) => col.key),
    );
  });

  it('冻结提示组件逐字渲染正文、【未配置】与按钮，且不再有长说明', () => {
    act(() => {
      root.render(
        <QftFrozenRegisterDialog
          open
          freezeReason={null}
          onCancel={() => undefined}
          onResolve={() => undefined}
        />,
      );
    });
    const dialog = container.querySelector<HTMLElement>('[data-testid="qft-frozen-register"]');
    if (!dialog) throw new Error('未渲染冻结提示组件');
    // 逐字比对原图，不用组件导出的常量当期望值，否则文案改错测试仍会绿。
    expect(dialog.querySelector('h2')?.textContent).toBe('不能租客签约，该房间已经被冻结！');
    // 原图「冻结原因【未配置】」中间没有空格，精确比对整行。
    expect(dialog.querySelector('[data-testid="qft-frozen-reason"]')?.textContent).toBe(
      '冻结原因【未配置】',
    );
    const buttons = Array.from(dialog.querySelectorAll('button')).map((btn) => btn.textContent?.trim());
    expect(buttons).toEqual(['取消', '去解冻']);
    expect(dialog.textContent).not.toContain('预检流程');
    expect(dialog.textContent).not.toContain('未记录');
    expect(dialog.textContent).not.toContain('去解决');
  });

  it('登记租客弹窗拦截冻结房时渲染同一个共用组件', () => {
    act(() => {
      root.render(
        <RegisterTenantModal
          open
          mode="create"
          roomId="room-frozen-1"
          onClose={() => undefined}
          onSuccess={() => undefined}
        />,
      );
    });
    const shared = container.querySelector<HTMLElement>('[data-testid="qft-frozen-register"]');
    if (!shared) throw new Error('登记弹窗未渲染共用冻结提示组件');
    expect(shared.getAttribute('data-variant')).toBe('inline');
    expect(shared.querySelector('h2')?.textContent).toBe('不能租客签约，该房间已经被冻结！');
    expect(shared.querySelector('[data-testid="qft-frozen-reason"]')?.textContent).toBe(
      '冻结原因【未配置】',
    );
    const buttons = Array.from(shared.querySelectorAll('button')).map((btn) => btn.textContent?.trim());
    expect(buttons).toEqual(['取消', '去解冻']);
  });

  it('列表「登记」入口与登记弹窗都引用同一个冻结提示组件', () => {
    const listSource = readSource('../../../app/property/property-rent-list-inner.tsx');
    const modalSource = readSource('../register-tenant-modal.tsx');
    const importLine = "from '@/components/qft/qft-frozen-register-dialog'";
    expect(listSource).toContain(importLine);
    expect(modalSource).toContain(importLine);
    // 两处都只允许使用共用组件，旧的半角文案与「去解决」不得再出现。
    expect(listSource).not.toContain('该房间已被冻结');
    expect(modalSource).not.toContain('该房间已经被冻结');
    expect(modalSource).not.toContain('去解决');
  });
});
