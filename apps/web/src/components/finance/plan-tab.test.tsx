// @vitest-environment jsdom

import React, { useState } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanTabPanel, PlanTabRoot, PlanTabSubTabs, PlanTabToolbar } from './plan-tab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const apiRequest = vi.hoisted(() => vi.fn());
const apiDownloadFile = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({
  apiRequest,
  apiDownloadFile,
}));

interface PlanMonth {
  month: string;
  receivableTotal: string;
  payableTotal: string;
  settledReceivable: string;
  settledPayable: string;
  openReceivable: string;
  openPayable: string;
  netPlanned: string;
  billCount: number;
}

let rows: PlanMonth[] = [];

function planPaths(): string[] {
  return apiRequest.mock.calls
    .map((call) => String(call[0]))
    .filter((path) => path.startsWith('/api/v1/finance/plan'));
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
  canCreateBill = true,
  onAddPlan = () => undefined,
}: {
  active?: boolean;
  profileReady?: boolean;
  companyId?: string;
  canCreateBill?: boolean;
  onAddPlan?: () => void;
}) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  return (
    <QueryClientProvider client={client}>
      <PlanTabRoot
        active={active}
        companyId={companyId}
        profileReady={profileReady}
        canCreateBill={canCreateBill}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onAddPlan={onAddPlan}
        onNotice={setNotice}
        onError={(message) => setError(message ?? '')}
      >
        <PlanTabSubTabs />
        <PlanTabToolbar />
        <PlanTabPanel />
        <output data-probe="notice">{notice}</output>
        <output data-probe="error">{error}</output>
      </PlanTabRoot>
    </QueryClientProvider>
  );
}

describe('收支计划标签（改前快照）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    rows = [];
    apiRequest.mockReset();
    apiDownloadFile.mockReset();
    apiRequest.mockImplementation(async (path: string) => {
      if (String(path).startsWith('/api/v1/finance/plan')) return { data: rows };
      return { data: [] };
    });
    apiDownloadFile.mockResolvedValue('收支计划汇总_2026-11-28.xlsx');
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

  it('默认子标签、空态、表头和两个工具按钮与改前逐字相同', async () => {
    await mount(<Harness />);
    expect(buttonByText(host, '与房源有关收支计划').className).toContain('font-semibold');
    expect(buttonByText(host, '与房源有关收支计划').className).toContain('text-[#245ce5]');
    expect(buttonByText(host, '与房源无关收支计划').className).not.toContain('font-semibold');
    expect(buttonByText(host, '全部计划').className).not.toContain('font-semibold');
    expect(host.textContent).toContain('添加计划');
    expect(host.textContent).toContain('导出计划');
    expect(Array.from(host.querySelectorAll('thead th')).map((th) => th.textContent?.trim())).toEqual([
      '账期月份',
      '关联账单数',
      '计划应收总额',
      '已收金额',
      '未收金额',
      '计划应付总额',
      '已付金额',
      '未付金额',
      '当期净现金流预算',
    ]);
    expect(host.textContent).toContain('暂无收支计划数据');
    expect(planPaths()).toEqual(['/api/v1/finance/plan?hasHousing=true']);
  });

  it('无制单权限时不显示添加计划，计划查询仍然发出', async () => {
    await mount(<Harness canCreateBill={false} />);
    expect(host.textContent).not.toContain('添加计划');
    expect(host.textContent).toContain('导出计划');
    expect(planPaths()).toEqual(['/api/v1/finance/plan?hasHousing=true']);
  });

  it('子标签切换改请求地址，切走再回来仍停在全部计划', async () => {
    await mount(<Harness />);
    await clickText(host, '与房源无关收支计划');
    await settle();
    expect(planPaths()).toContain('/api/v1/finance/plan?hasHousing=false');
    expect(buttonByText(host, '与房源无关收支计划').className).toContain('font-semibold');

    await clickText(host, '全部计划');
    await settle();
    expect(planPaths()).toContain('/api/v1/finance/plan');
    expect(planPaths().filter((path) => path === '/api/v1/finance/plan?hasHousing=true').length).toBe(1);

    await mount(<Harness active={false} />);
    expect(host.querySelector('thead')).toBeNull();
    await mount(<Harness active />);
    expect(buttonByText(host, '全部计划').className).toContain('font-semibold');
    expect(buttonByText(host, '与房源有关收支计划').className).not.toContain('font-semibold');
  });

  it('金额按接口字符串原样加人民币符号，正负净额颜色与改前一致', async () => {
    rows = [
      {
        month: '2026-11',
        receivableTotal: '120.50',
        payableTotal: '80.25',
        settledReceivable: '20.50',
        settledPayable: '30.25',
        openReceivable: '100.00',
        openPayable: '50.00',
        netPlanned: '40.25',
        billCount: 2,
      },
      {
        month: '2026-12',
        receivableTotal: '***',
        payableTotal: '***',
        settledReceivable: '***',
        settledPayable: '***',
        openReceivable: '***',
        openPayable: '***',
        netPlanned: '***',
        billCount: 1,
      },
      {
        month: '2027-01',
        receivableTotal: '10.00',
        payableTotal: '25.00',
        settledReceivable: '0.00',
        settledPayable: '0.00',
        openReceivable: '10.00',
        openPayable: '25.00',
        netPlanned: '-15.00',
        billCount: 1,
      },
    ];
    await mount(<Harness />);
    const text = host.textContent ?? '';
    expect(text).toContain('2026-11');
    expect(text).toContain('2 笔');
    expect(text).toContain('¥120.50');
    expect(text).toContain('¥20.50');
    expect(text).toContain('¥100.00');
    expect(text).toContain('¥80.25');
    expect(text).toContain('¥30.25');
    expect(text).toContain('¥50.00');
    expect(text).toContain('¥40.25');
    expect(text).toContain('¥***');
    expect(text.split('¥***').length - 1).toBe(7);
    expect(text).toContain('¥-15.00');

    const cellsOf = (month: string) => {
      const monthCell = Array.from(host.querySelectorAll('td')).find((td) => td.textContent?.trim() === month);
      const row = monthCell?.parentElement;
      if (!row) throw new Error(`找不到月份行：${month}`);
      return Array.from(row.querySelectorAll('td'));
    };
    const november = cellsOf('2026-11');
    const december = cellsOf('2026-12');
    const january = cellsOf('2027-01');
    expect(november[8]?.textContent?.trim()).toBe('¥40.25');
    expect(november[8]?.className).toContain('text-[#245ce5]');
    expect(december[2]?.textContent?.trim()).toBe('¥***');
    expect(december[8]?.textContent?.trim()).toBe('¥***');
    expect(december[8]?.className).toContain('text-[#a43e42]');
    expect(january[8]?.textContent?.trim()).toBe('¥-15.00');
    expect(january[8]?.className).toContain('text-[#a43e42]');
  });

  it('不在计划标签或没有档案时不请求，公司变化会重发', async () => {
    await mount(<Harness active={false} />);
    expect(planPaths()).toEqual([]);
    await mount(<Harness profileReady={false} />);
    expect(planPaths()).toEqual([]);
    await mount(<Harness companyId="company-a" />);
    await mount(<Harness companyId="company-b" />);
    expect(planPaths()).toEqual([
      '/api/v1/finance/plan?hasHousing=true',
      '/api/v1/finance/plan?hasHousing=true',
    ]);
  });

  it('导出地址、文件名和成功失败文案与改前一致', async () => {
    const added = vi.fn();
    await mount(<Harness onAddPlan={added} />);
    await clickText(host, '添加计划');
    expect(added).toHaveBeenCalledTimes(1);

    await clickText(host, '与房源无关收支计划');
    const spy = vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-11-28T00:00:00.000Z');
    await clickText(host, '导出计划');
    await settle();
    expect(apiDownloadFile).toHaveBeenCalledWith(
      '/api/v1/finance/plan/export?hasHousing=false',
      '收支计划汇总_2026-11-28.xlsx',
    );
    expect(host.querySelector('[data-probe="notice"]')?.textContent).toBe('已导出收支计划 Excel：收支计划汇总_2026-11-28.xlsx');
    spy.mockRestore();

    await clickText(host, '全部计划');
    const allSpy = vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-11-28T00:00:00.000Z');
    await clickText(host, '导出计划');
    await settle();
    expect(apiDownloadFile).toHaveBeenCalledWith('/api/v1/finance/plan/export', '收支计划汇总_2026-11-28.xlsx');
    allSpy.mockRestore();

    apiDownloadFile.mockRejectedValueOnce(new Error(''));
    await clickText(host, '导出计划');
    await settle();
    expect(host.querySelector('[data-probe="error"]')?.textContent).toBe('导出 Excel 失败');
  });
});
