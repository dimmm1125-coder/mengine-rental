// @vitest-environment jsdom

import React, { useState } from 'react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArrearsTabPanel, ArrearsTabRoot, ArrearsTabSubTabs, ArrearsTabToolbar } from './arrears-tab';

const apiRequest = vi.hoisted(() => vi.fn());
const apiDownloadFile = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({
  apiRequest,
  apiDownloadFile,
}));

interface FixtureBill {
  id: string;
  billCode: string;
  storeName: string;
  houseCode: string;
  propertyAddressSnapshot: string;
  counterpartyName: string;
  counterpartyType: string;
  tradeDate: string;
  overdueDays: number;
  isOverdue: boolean;
  receivableAmount: string;
  realAmount: string;
  debtAmount: string;
  isBadDebt: boolean;
  billStatus: string;
  tradeDirection: 'RECEIVABLE' | 'PAYABLE';
}

const ZERO_SUMMARY = {
  totalCount: 0,
  arrearageMoney: '0.00',
  realPayMoney: '0.00',
  restTotalMoney: '0.00',
  overdueBuckets: { d1_3: 0, d4_7: 0, d8_15: 0, d15plus: 0 },
};

function bill(overrides: Partial<FixtureBill> & Pick<FixtureBill, 'id' | 'billCode' | 'tradeDirection'>): FixtureBill {
  return {
    storeName: '测试-勿用 门店A',
    houseCode: 'TEST-H-1',
    propertyAddressSnapshot: '测试-勿用 小区A 1幢',
    counterpartyName: '测试-勿用 张三',
    counterpartyType: 'TENANT',
    tradeDate: '2026-11-01',
    overdueDays: 0,
    isOverdue: false,
    receivableAmount: '100.00',
    realAmount: '40.00',
    debtAmount: '60.00',
    isBadDebt: false,
    billStatus: 'PENDING',
    ...overrides,
  };
}

let payload: { summary: typeof ZERO_SUMMARY; items: FixtureBill[] } = { summary: ZERO_SUMMARY, items: [] };

function arrearsPaths(): string[] {
  return apiRequest.mock.calls
    .map((call) => String(call[0]))
    .filter((path) => path.startsWith('/api/v1/finance/arrears'));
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

function Harness({
  active = true,
  profileReady = true,
  companyId = 'company-a',
}: {
  active?: boolean;
  profileReady?: boolean;
  companyId?: string;
}) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }));
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [viewedId, setViewedId] = useState('');
  const [settledCode, setSettledCode] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  return (
    <QueryClientProvider client={client}>
      <ArrearsTabRoot
        active={active}
        companyId={companyId}
        profileReady={profileReady}
        keyword={keyword}
        onKeywordChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onResetFilters={() => {
          setKeyword('');
          setPage(1);
        }}
        onViewBill={setViewedId}
        onSettleBill={(row) => setSettledCode(row.billCode)}
        onNotice={setNotice}
        onError={(message) => setError(message ?? '')}
      >
        <ArrearsTabSubTabs />
        <ArrearsTabToolbar />
        <ArrearsTabPanel />
        <output data-probe="viewed">{viewedId}</output>
        <output data-probe="settled">{settledCode}</output>
        <output data-probe="notice">{notice}</output>
        <output data-probe="error">{error}</output>
      </ArrearsTabRoot>
    </QueryClientProvider>
  );
}

describe('欠款统计标签（改前快照）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    payload = { summary: ZERO_SUMMARY, items: [] };
    apiRequest.mockReset();
    apiDownloadFile.mockReset();
    apiRequest.mockImplementation(async (path: string) => {
      if (String(path).startsWith('/api/v1/finance/arrears')) return { data: payload };
      return { data: [] };
    });
    apiDownloadFile.mockResolvedValue('欠款统计明细_2026-11-28.xlsx');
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

  it('空列表时子标签、筛选占位、导出按钮、汇总和表头与改前逐字相同', async () => {
    await mount(createElement(Harness));

    expect(buttonByText(host, '他人欠公司').className).toContain('font-semibold');
    expect(buttonByText(host, '他人欠公司').className).toContain('text-[#245ce5]');
    expect(buttonByText(host, '公司欠他人').className).not.toContain('font-semibold');
    expect(buttonByText(host, '分公司之间借款').className).not.toContain('font-semibold');
    expect(host.querySelector('input[placeholder="账单号 / 物业地址 / 欠款人"]')).not.toBeNull();
    expect(buttonByText(document.body, '全部欠款人身份')).toBeInstanceOf(HTMLButtonElement);
    expect(buttonByText(document.body, '全部欠款状态')).toBeInstanceOf(HTMLButtonElement);
    expect(host.textContent).toContain('重置');
    expect(host.textContent).toContain('导出欠款');
    expect(host.textContent).toContain('共 ');
    expect(host.textContent).toContain('笔未结 · 净欠款');
    expect(host.textContent).toContain('¥0.00');
    expect(host.textContent).toContain('1-3天: 0');
    expect(host.textContent).toContain('4-7天: 0');
    expect(host.textContent).toContain('8-15天: 0');
    expect(host.textContent).toContain('15天以上: 0');
    expect(Array.from(host.querySelectorAll('thead th')).map((th) => th.textContent?.trim())).toEqual([
      '账单编号',
      '店面',
      '房源编号',
      '物业地址',
      '收付款人',
      '收付身份',
      '应收付日',
      '逾期天数',
      '应收付金额',
      '已核销金额',
      '欠款总额',
      '坏账标记',
      '收付状态',
      '操作',
    ]);
    expect(host.textContent).toContain('暂无匹配的欠款账单记录');
    expect(arrearsPaths()).toEqual(['/api/v1/finance/arrears']);
  });

  it('子标签、身份和坏账筛选按改前规则过滤，且切走再回来仍记住子标签', async () => {
    payload = {
      summary: {
        totalCount: 3,
        arrearageMoney: '170.00',
        realPayMoney: '40.00',
        restTotalMoney: '130.00',
        overdueBuckets: { d1_3: 1, d4_7: 0, d8_15: 0, d15plus: 1 },
      },
      items: [
        bill({ id: 'recv', billCode: 'AR-RECV', tradeDirection: 'RECEIVABLE', counterpartyType: 'TENANT', counterpartyName: '测试-勿用 张三', isOverdue: true, overdueDays: 2 }),
        bill({ id: 'pay', billCode: 'AR-PAY', tradeDirection: 'PAYABLE', counterpartyType: 'LANDLORD', counterpartyName: '测试-勿用 李四', debtAmount: '10.00' }),
        bill({ id: 'other', billCode: 'AR-OTHER', tradeDirection: 'RECEIVABLE', counterpartyType: 'OTHER', counterpartyName: '测试-勿用 分公司', isBadDebt: true, debtAmount: '70.00', billStatus: 'BAD_DEBT' }),
      ],
    };
    await mount(createElement(Harness));

    expect(host.textContent).toContain('AR-RECV');
    expect(host.textContent).toContain('AR-OTHER');
    expect(host.textContent).not.toContain('AR-PAY');
    expect(host.textContent).toContain('¥130.00');
    expect(host.textContent).toContain('1-3天: 1');
    expect(host.textContent).toContain('15天以上: 1');
    expect(host.textContent).toContain('逾期 2 天');
    expect(host.textContent).toContain('未逾期');
    expect(host.textContent).toContain('坏账');
    expect(host.textContent).toContain('正常');

    await clickText(host, '公司欠他人');
    expect(host.textContent).toContain('AR-PAY');
    expect(host.textContent).not.toContain('AR-RECV');
    expect(buttonByText(host, '公司欠他人').className).toContain('font-semibold');

    await clickText(host, '分公司之间借款');
    expect(host.textContent).toContain('AR-OTHER');
    expect(host.textContent).not.toContain('AR-RECV');
    expect(host.textContent).not.toContain('AR-PAY');

    await clickText(host, '他人欠公司');
    await clickText(document.body, '全部欠款状态');
    await clickText(document.body, '坏账标记');
    expect(host.textContent).toContain('AR-OTHER');
    expect(host.textContent).not.toContain('AR-RECV');

    await clickText(host, '公司欠他人');
    await mount(createElement(Harness, { active: false }));
    expect(host.querySelector('thead')).toBeNull();
    await mount(createElement(Harness, { active: true }));
    expect(buttonByText(host, '公司欠他人').className).toContain('font-semibold');
    expect(buttonByText(document.body, '坏账标记')).toBeInstanceOf(HTMLButtonElement);
    expect(host.textContent).toContain('暂无匹配的欠款账单记录');
  });

  it('关键字只匹配账单号、收付款人和物业地址，重置清空关键字但不改子标签和身份', async () => {
    payload = {
      summary: { ...ZERO_SUMMARY, totalCount: 2, restTotalMoney: '20.00' },
      items: [
        bill({ id: 'a', billCode: 'AR-KEEP', tradeDirection: 'RECEIVABLE', counterpartyName: '测试-勿用 张三', propertyAddressSnapshot: '测试-勿用 小区A' }),
        bill({ id: 'b', billCode: 'AR-DROP', tradeDirection: 'RECEIVABLE', counterpartyName: '测试-勿用 王五', propertyAddressSnapshot: '测试-勿用 小区B' }),
      ],
    };
    await mount(createElement(Harness));
    const input = host.querySelector('input[placeholder="账单号 / 物业地址 / 欠款人"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '小区B');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.textContent).toContain('AR-DROP');
    expect(host.textContent).not.toContain('AR-KEEP');

    await clickText(host, '公司欠他人');
    await clickText(document.body, '全部欠款人身份');
    await clickText(document.body, '仅租客欠款');
    await settle();
    expect(arrearsPaths()).toContain('/api/v1/finance/arrears?counterpartyType=TENANT');

    await clickText(host, '重置');
    expect((host.querySelector('input[placeholder="账单号 / 物业地址 / 欠款人"]') as HTMLInputElement).value).toBe('');
    expect(buttonByText(host, '公司欠他人').className).toContain('font-semibold');
    expect(buttonByText(document.body, '仅租客欠款')).toBeInstanceOf(HTMLButtonElement);
  });

  it('接口返回星号时金额列和净欠款原样显示，不换成 0', async () => {
    payload = {
      summary: {
        totalCount: 1,
        arrearageMoney: '***',
        realPayMoney: '***',
        restTotalMoney: '***',
        overdueBuckets: { d1_3: 0, d4_7: 0, d8_15: 0, d15plus: 0 },
      },
      items: [
        bill({
          id: 'mask',
          billCode: 'AR-MASK',
          tradeDirection: 'RECEIVABLE',
          receivableAmount: '***',
          realAmount: '***',
          debtAmount: '***',
        }),
      ],
    };
    await mount(createElement(Harness));
    const text = host.textContent ?? '';
    expect(text).toContain('¥***');
    expect(text.split('¥***').length - 1).toBe(4);
    expect(text).not.toContain('¥0.00');
    expect(text).toContain('AR-MASK');
  });

  it('无档案或不在欠款标签时不请求欠款接口', async () => {
    await mount(createElement(Harness, { active: false }));
    expect(arrearsPaths()).toEqual([]);
    await mount(createElement(Harness, { profileReady: false }));
    expect(arrearsPaths()).toEqual([]);
  });

  it('公司变化会重发同一欠款请求，导出地址和成功文案与改前一致', async () => {
    await mount(createElement(Harness, { companyId: 'company-a' }));
    expect(arrearsPaths()).toEqual(['/api/v1/finance/arrears']);
    await mount(createElement(Harness, { companyId: 'company-b' }));
    expect(arrearsPaths()).toEqual(['/api/v1/finance/arrears', '/api/v1/finance/arrears']);

    const spy = vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-11-28T00:00:00.000Z');
    await clickText(host, '导出欠款');
    await settle();
    expect(apiDownloadFile).toHaveBeenCalledWith('/api/v1/finance/arrears/export', '欠款统计明细_2026-11-28.xlsx');
    expect(host.querySelector('[data-probe="notice"]')?.textContent).toBe('已导出欠款统计 Excel：欠款统计明细_2026-11-28.xlsx');
    spy.mockRestore();

    apiDownloadFile.mockRejectedValueOnce(new Error('导出被拒绝'));
    await clickText(host, '导出欠款');
    await settle();
    expect(host.querySelector('[data-probe="error"]')?.textContent).toBe('导出被拒绝');

    apiDownloadFile.mockRejectedValueOnce(new Error(''));
    await clickText(host, '导出欠款');
    await settle();
    expect(host.querySelector('[data-probe="error"]')?.textContent).toBe('导出 Excel 失败');
  });

  it('查看和立即补缴平账把当前行交回页面', async () => {
    payload = {
      summary: { ...ZERO_SUMMARY, totalCount: 1, restTotalMoney: '60.00' },
      items: [bill({ id: 'row-1', billCode: 'AR-ROW', tradeDirection: 'RECEIVABLE' })],
    };
    await mount(createElement(Harness));
    await clickText(host, '查看');
    expect(host.querySelector('[data-probe="viewed"]')?.textContent).toBe('row-1');
    await clickText(host, '立即补缴平账');
    expect(host.querySelector('[data-probe="settled"]')?.textContent).toBe('AR-ROW');
  });
});
