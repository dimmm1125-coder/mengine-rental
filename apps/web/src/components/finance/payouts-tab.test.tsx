// @vitest-environment jsdom

import React, { useRef, useState } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PayoutsTabPanel, PayoutsTabRoot, PayoutsTabSubTabs, PayoutsTabToolbar } from './payouts-tab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const apiRequest = vi.hoisted(() => vi.fn());
const apiDownloadFile = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({
  apiRequest,
  apiDownloadFile,
}));

interface PayoutFixture {
  id: string;
  orderNo: string;
  batchNo: string | null;
  financeFlowId: string;
  storeName: string;
  publicTag?: string;
  merchantNo: string | null;
  shouldAmount: string;
  platformFee: string;
  channelFee: string;
  finalNetAmount: string;
  payeeName: string;
  bankAccountMasked: string;
  bankName: string;
  orderStatus: string;
  actualPaidAt?: string | null;
  createdAt?: string;
}

interface SummaryFixture {
  totalCount: number;
  totalShouldAmount: string;
  totalPlatformFee: string;
  totalChannelFee: string;
  totalFinalNetAmount: string;
}

const ZERO_SUMMARY: SummaryFixture = {
  totalCount: 0,
  totalShouldAmount: '0.00',
  totalPlatformFee: '0.00',
  totalChannelFee: '0.00',
  totalFinalNetAmount: '0.00',
};

let rows: PayoutFixture[] = [];
let summary: SummaryFixture | null = ZERO_SUMMARY;

function payoutPaths(): string[] {
  return apiRequest.mock.calls
    .map((call) => String(call[0]))
    .filter((path) => path.startsWith('/api/v1/finance/payouts'));
}

async function settle() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function buttonByText(scope: ParentNode, name: string): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll('button')).find((el) => el.textContent?.trim() === name);
  if (!found) throw new Error(`找不到按钮：${name}`);
  return found as HTMLButtonElement;
}

async function clickText(scope: ParentNode, name: string) {
  await act(async () => {
    buttonByText(scope, name).click();
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function Harness({
  active = true,
  profileReady = true,
  companyId = 'company-a',
  canManagePayout = true,
  onOpenImport = () => undefined,
  onOpenPayout = () => undefined,
}: {
  active?: boolean;
  profileReady?: boolean;
  companyId?: string;
  canManagePayout?: boolean;
  onOpenImport?: () => void;
  onOpenPayout?: () => void;
}) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const resetRef = useRef<() => void>(() => undefined);
  return (
    <QueryClientProvider client={client}>
      <PayoutsTabRoot
        active={active}
        companyId={companyId}
        profileReady={profileReady}
        canManagePayout={canManagePayout}
        stores={[{ id: 'store-a', storeName: '测试-勿用 门店A' }]}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onResetFilters={() => {
          resetRef.current();
          setPage(1);
        }}
        onRegisterReset={(reset) => {
          resetRef.current = reset;
        }}
        onOpenImport={onOpenImport}
        onOpenPayout={onOpenPayout}
        onNotice={setNotice}
        onError={(message) => setError(message ?? '')}
      >
        <div data-probe="payout-subtabs">
          <PayoutsTabSubTabs />
        </div>
        <PayoutsTabToolbar />
        <PayoutsTabPanel />
        <output data-probe="notice">{notice}</output>
        <output data-probe="error">{error}</output>
      </PayoutsTabRoot>
    </QueryClientProvider>
  );
}

describe('代付管理标签（改前快照）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    rows = [];
    summary = ZERO_SUMMARY;
    apiRequest.mockReset();
    apiDownloadFile.mockReset();
    apiRequest.mockImplementation(async (path: string) => {
      const url = String(path);
      if (url.startsWith('/api/v1/finance/payouts/summary')) return { data: summary };
      if (url.startsWith('/api/v1/finance/payouts')) return { data: rows };
      return { data: [] };
    });
    apiDownloadFile.mockResolvedValue('代付清分报表_2026-11-28.xlsx');
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  async function mount(node: React.ReactElement) {
    await act(async () => {
      root.render(node);
    });
    await settle();
  }

  it('有代付权限时子标签、筛选、空态、表头、按钮和零汇总与改前逐字相同', async () => {
    await mount(<Harness />);
    const subTabGroup = host.querySelector('[data-probe="payout-subtabs"]');
    expect(Array.from(subTabGroup?.querySelectorAll('button') ?? []).map((el) => el.textContent?.trim())).toEqual([
      '账单批量代付',
      '文件批量代付',
    ]);
    expect(buttonByText(host, '账单批量代付').className).toContain('font-semibold');
    expect(buttonByText(host, '文件批量代付').className).not.toContain('font-semibold');
    expect(host.textContent).not.toContain('导入文件批次');
    expect(host.textContent).not.toContain('委托付款授权');
    expect(host.textContent).toContain('店面：');
    expect(buttonByText(document.body, '全部店面')).toBeInstanceOf(HTMLButtonElement);
    expect(host.querySelector('input[placeholder="收款人姓名"]')).not.toBeNull();
    expect(host.querySelector('input[placeholder="收款银行名称"]')).not.toBeNull();
    expect(host.textContent).toContain('批量代付导入');
    expect(host.textContent).toContain('导出报表');
    expect(host.textContent).toContain('发起代付出款单');
    expect(Array.from(host.querySelectorAll('thead th')).map((th) => th.textContent?.trim())).toEqual([
      '代付单号',
      '批次号',
      '店面',
      '收款人',
      '公私标识',
      '收款银行',
      '银行账号',
      '商户号',
      '应代付金额',
      '平台服务费',
      '通道手续费',
      '实际到账净额',
      '出款状态',
      '出款/创建时间',
    ]);
    expect(host.textContent).toContain('暂无匹配的代付流水记录');
    expect(host.textContent).toContain('应代付：');
    expect(host.textContent).toContain('¥0.00');
    expect(host.textContent).toContain('平台费：');
    expect(host.textContent).toContain('-¥0.00');
    expect(host.textContent).toContain('通道费：');
    expect(host.textContent).toContain('实到净额：');
    expect(payoutPaths()).toEqual([
      '/api/v1/finance/payouts?pageSize=100',
      '/api/v1/finance/payouts/summary',
    ]);
  });

  it('无代付权限时不渲染操作按钮，也不请求列表和汇总', async () => {
    await mount(<Harness canManagePayout={false} />);
    expect(host.textContent).toContain('账单批量代付');
    expect(host.textContent).toContain('暂无匹配的代付流水记录');
    expect(host.textContent).not.toContain('批量代付导入');
    expect(host.textContent).not.toContain('导出报表');
    expect(host.textContent).not.toContain('发起代付出款单');
    expect(host.textContent).not.toContain('应代付：');
    expect(payoutPaths()).toEqual([]);
  });

  it('子标签只改角标文案，筛选在本地，重置清三个筛选但留下子标签', async () => {
    rows = [
      {
        id: 'p1',
        orderNo: 'PO-ZHANG',
        batchNo: null,
        financeFlowId: 'flow-1',
        storeName: '测试-勿用 门店A',
        publicTag: 'PRIVATE_PERSON',
        merchantNo: 'MCH-1',
        shouldAmount: '10.00',
        platformFee: '1.00',
        channelFee: '1.00',
        finalNetAmount: '8.00',
        payeeName: '测试-勿用 Zhang',
        bankAccountMasked: '6222****1111',
        bankName: 'ICBC',
        orderStatus: 'SUCCESS',
        createdAt: '2026-11-02T01:02:03.000Z',
      },
      {
        id: 'p2',
        orderNo: 'PO-LI',
        batchNo: 'B-9',
        financeFlowId: 'flow-2',
        storeName: '测试-勿用 门店A',
        publicTag: 'CORPORATE_PUBLIC',
        merchantNo: null,
        shouldAmount: '20.00',
        platformFee: '0.00',
        channelFee: '0.00',
        finalNetAmount: '20.00',
        payeeName: '测试-勿用 李四',
        bankAccountMasked: '6222****2222',
        bankName: '中国农业银行',
        orderStatus: 'QUEUED',
        actualPaidAt: '2026-11-28T09:15:00.000Z',
      },
    ];
    await mount(<Harness />);
    expect(host.textContent).toContain('PO-ZHANG');
    expect(host.textContent).toContain('PO-LI');
    expect(host.textContent).toContain('对私');
    expect(host.textContent).toContain('对公');
    expect(host.textContent).toContain('代付成功');
    expect(host.textContent).toContain('2026-11-02 01:02');
    expect(host.textContent).toContain('2026-11-28 09:15');
    expect(host.textContent).toContain('—');

    await clickText(host, '文件批量代付');
    expect(host.textContent).toContain('导入文件批次');
    expect(host.textContent).toContain('PO-ZHANG');
    expect(host.textContent).toContain('PO-LI');
    expect(payoutPaths()).toEqual([
      '/api/v1/finance/payouts?pageSize=100',
      '/api/v1/finance/payouts/summary',
    ]);

    const payee = host.querySelector('input[placeholder="收款人姓名"]') as HTMLInputElement;
    const bank = host.querySelector('input[placeholder="收款银行名称"]') as HTMLInputElement;
    await act(async () => {
      setInputValue(payee, 'zhang');
    });
    expect(host.textContent).toContain('PO-ZHANG');
    expect(host.textContent).not.toContain('PO-LI');
    await act(async () => {
      setInputValue(payee, '');
      setInputValue(bank, 'icbc');
    });
    expect(host.textContent).toContain('PO-ZHANG');
    expect(host.textContent).not.toContain('PO-LI');

    await clickText(document.body, '全部店面');
    await clickText(document.body, '测试-勿用 门店A');
    await settle();
    expect(payoutPaths()).toContain('/api/v1/finance/payouts?pageSize=100&storeId=store-a');
    expect(payoutPaths()).toContain('/api/v1/finance/payouts/summary?storeId=store-a');

    await clickText(host, '重置');
    expect((host.querySelector('input[placeholder="收款人姓名"]') as HTMLInputElement).value).toBe('');
    expect((host.querySelector('input[placeholder="收款银行名称"]') as HTMLInputElement).value).toBe('');
    expect(buttonByText(document.body, '全部店面')).toBeInstanceOf(HTMLButtonElement);
    expect(buttonByText(host, '文件批量代付').className).toContain('font-semibold');
    expect(host.textContent).toContain('导入文件批次');

    const subTabGroup = host.querySelector('[data-probe="payout-subtabs"]');
    expect(Array.from(subTabGroup?.querySelectorAll('button') ?? []).map((el) => el.textContent?.trim())).toEqual([
      '账单批量代付',
      '文件批量代付',
    ]);
    expect(host.textContent).not.toContain('轻托管代付');
    expect(host.textContent).not.toContain('委托付款授权');

    await mount(<Harness active={false} />);
    expect(host.querySelector('thead')).toBeNull();
    await mount(<Harness active />);
    expect(buttonByText(host, '文件批量代付').className).toContain('font-semibold');
    expect(host.textContent).toContain('导入文件批次');
  });

  it('金额列和底栏按接口字符串原样拼接，星号不显示成 0', async () => {
    rows = [
      {
        id: 'cash',
        orderNo: 'PO-CASH',
        batchNo: 'B-1',
        financeFlowId: 'flow-cash',
        storeName: '测试-勿用 门店A',
        publicTag: 'PRIVATE_PERSON',
        merchantNo: 'MCH-A',
        shouldAmount: '1000.00',
        platformFee: '5.00',
        channelFee: '3.00',
        finalNetAmount: '992.00',
        payeeName: '测试-勿用 张三',
        bankAccountMasked: '6222****8888',
        bankName: '中国工商银行',
        orderStatus: 'SUCCESS',
        actualPaidAt: '2026-11-28T09:15:00.000Z',
      },
    ];
    summary = {
      totalCount: 1,
      totalShouldAmount: '1000.00',
      totalPlatformFee: '5.00',
      totalChannelFee: '3.00',
      totalFinalNetAmount: '992.00',
    };
    await mount(<Harness />);
    const text = host.textContent ?? '';
    expect(text).toContain('¥1000.00');
    expect(text).toContain('-¥5.00');
    expect(text).toContain('-¥3.00');
    expect(text).toContain('¥992.00');
    expect(text).toContain('6222****8888');
    expect(text).not.toContain('6222021001112228888');
    expect(text).toContain('应代付：');
    expect(text).toContain('实到净额：');

    rows = [
      {
        ...rows[0],
        id: 'mask',
        orderNo: 'PO-MASK',
        shouldAmount: '***',
        platformFee: '***',
        channelFee: '***',
        finalNetAmount: '***',
      },
    ];
    summary = {
      totalCount: 1,
      totalShouldAmount: '***',
      totalPlatformFee: '***',
      totalChannelFee: '***',
      totalFinalNetAmount: '***',
    };
    await mount(<Harness companyId="company-b" />);
    const masked = host.textContent ?? '';
    expect(masked).toContain('PO-MASK');
    expect(masked).toContain('¥***');
    expect(masked).toContain('-¥***');
    expect(masked).not.toContain('¥0.00');
    expect(masked).not.toContain('¥992.00');
    expect(masked).not.toContain('¥1000.00');
  });

  it('不在代付标签或没有档案时不请求；公司变化会重发列表和汇总', async () => {
    await mount(<Harness active={false} />);
    expect(payoutPaths()).toEqual([]);
    await mount(<Harness profileReady={false} />);
    expect(payoutPaths()).toEqual([]);
    await mount(<Harness companyId="company-a" />);
    await mount(<Harness companyId="company-b" />);
    expect(payoutPaths()).toEqual([
      '/api/v1/finance/payouts?pageSize=100',
      '/api/v1/finance/payouts/summary',
      '/api/v1/finance/payouts?pageSize=100',
      '/api/v1/finance/payouts/summary',
    ]);
  });

  it('导入、发起代付和导出沿用改前入口', async () => {
    const openImport = vi.fn();
    const openPayout = vi.fn();
    await mount(<Harness onOpenImport={openImport} onOpenPayout={openPayout} />);
    await clickText(host, '批量代付导入');
    await clickText(host, '发起代付出款单');
    expect(openImport).toHaveBeenCalledTimes(1);
    expect(openPayout).toHaveBeenCalledTimes(1);

    await clickText(document.body, '全部店面');
    await clickText(document.body, '测试-勿用 门店A');
    const spy = vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-11-28T00:00:00.000Z');
    await clickText(host, '导出报表');
    await settle();
    expect(apiDownloadFile).toHaveBeenCalledWith(
      '/api/v1/finance/payouts/export?storeId=store-a',
      '代付清分报表_2026-11-28.xlsx',
    );
    expect(host.querySelector('[data-probe="notice"]')?.textContent).toBe('已导出代付报表 Excel：代付清分报表_2026-11-28.xlsx');
    spy.mockRestore();

    apiDownloadFile.mockRejectedValueOnce(new Error(''));
    await clickText(host, '导出报表');
    await settle();
    expect(host.querySelector('[data-probe="error"]')?.textContent).toBe('导出 Excel 失败');
  });
});
