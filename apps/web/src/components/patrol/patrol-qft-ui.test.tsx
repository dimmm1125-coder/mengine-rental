// @vitest-environment jsdom

import React, { useState } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PatrolPlanTab } from './patrol-plan-tab';
import { PatrolTaskTab } from './patrol-task-tab';
import { PATROL_PLAN_COLUMNS, PATROL_TASK_COLUMNS, type PatrolOverviewData } from './patrol-types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const apiRequest = vi.hoisted(() => vi.fn());
const apiDownloadFile = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({
  apiRequest,
  apiDownloadFile,
}));

vi.mock('@/components/auth-provider', () => ({
  useAuth: () => ({
    profile: { companyId: 'company-a', isSuperManager: true },
    hasPermission: () => true,
  }),
}));

function emptyOverview(): PatrolOverviewData {
  return {
    summary: {
      activeRulesCount: 0,
      totalTasks: 0,
      pendingCount: 0,
      issueFoundCount: 0,
      completedCount: 0,
      convertedRepairCount: 0,
      waitForTotal: 0,
      doneTotal: 0,
      cancelTotal: 0,
    },
    rules: [],
    tasks: [],
    candidateRooms: [],
    planRooms: [
      {
        id: 'room-1',
        housingId: 'housing-1',
        storeId: 'store-1',
        storeName: '示例门店A',
        businessType: 'CENTRALIZED',
        houseCode: 'H-1',
        doorNumber: '1-1',
        floorNumber: 1,
        roomNumber: '101',
        isFrozen: false,
        communityName: '示例小区A',
        label: '示例小区A 1-1 · 101',
      },
    ],
    candidateButlers: [{ id: 'member-1', displayName: '张三', storeId: 'store-1', storeName: '示例门店A' }],
    butlerRoomCounts: null,
    stores: [{ id: 'store-1', storeName: '示例门店A' }],
  };
}

function includesText(node: ParentNode | null | undefined, text: string): boolean {
  return (node?.textContent ?? '').indexOf(text) >= 0;
}

async function settle() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function Harness({ tab }: { tab: 'tasks' | 'plans' }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      {tab === 'tasks' ? <PatrolTaskTab /> : <PatrolPlanTab />}
    </QueryClientProvider>
  );
}

describe('巡房管理页对齐全房通', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    apiRequest.mockReset();
    apiDownloadFile.mockReset();
    apiRequest.mockImplementation(async (path: string) => {
      if (String(path).includes('butlerCountId=')) {
        return { data: { ...emptyOverview(), butlerRoomCounts: { CENTRALIZED: 2, JOINT: 1, WHOLE: 3, total: 6 } } };
      }
      return { data: emptyOverview() };
    });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('任务页展示原文 tab 内容、四个药丸、十二列和五个工具', async () => {
    await act(async () => {
      root.render(<Harness tab="tasks" />);
    });
    await settle();
    const headers = Array.from(host.querySelectorAll('th')).map((cell) => cell.textContent?.trim());
    expect(headers).toEqual([...PATROL_TASK_COLUMNS]);
    expect(host.querySelector('[data-testid="patrol-pill-all"]')?.textContent?.trim()).toBe('全部 0');
    expect(host.querySelector('[data-testid="patrol-pill-pending"]')?.textContent?.trim()).toBe('待巡房 0');
    expect(host.querySelector('[data-testid="patrol-pill-done"]')?.textContent?.trim()).toBe('已巡房 0');
    expect(host.querySelector('[data-testid="patrol-pill-cancelled"]')?.textContent?.trim()).toBe('已取消 0');
    expect(includesText(host, '暂无数据')).toBe(true);
    for (const label of ['默认视图', '批量', '创建计划', '巡房事项', '导出']) {
      const found = Array.from(host.querySelectorAll('button')).some((button) => button.textContent?.trim() === label);
      expect(found, label).toBe(true);
    }
    expect(includesText(host, '更多筛选')).toBe(true);
    expect(includesText(host, '重置')).toBe(true);
    expect(includesText(host, '巡房结果选项待采集')).toBe(true);
  });

  it('创建计划按房源字段带必填星号，按管家没有巡房人，提醒标未接入', async () => {
    await act(async () => {
      root.render(<Harness tab="tasks" />);
    });
    await settle();
    const open = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === '创建计划');
    await act(async () => {
      open?.click();
    });
    const dialog = host.querySelector('[data-testid="patrol-create-plan-dialog"]');
    expect(includesText(dialog, '按房源创建计划')).toBe(true);
    expect(includesText(dialog, '按管家创建计划')).toBe(true);
    for (const label of ['*业务类型', '*巡房类型', '*包含冻结房源', '*事项配置', '*计划巡房日期', '*计划巡房时间', '*巡房人']) {
      expect(includesText(dialog, label), label).toBe(true);
    }
    expect(includesText(dialog, '集中')).toBe(true);
    expect(includesText(dialog, '日常巡房')).toBe(true);
    expect(includesText(dialog, '过滤节假日')).toBe(true);
    expect(includesText(dialog, '待复核')).toBe(true);
    expect(includesText(dialog, '未接入')).toBe(true);
    expect(includesText(dialog, '取消')).toBe(true);
    expect(includesText(dialog, '确认')).toBe(true);
    const butlerTab = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === '按管家创建计划');
    await act(async () => {
      butlerTab?.click();
    });
    await settle();
    const butlerDialog = host.querySelector('[data-testid="patrol-create-plan-dialog"]');
    expect(includesText(butlerDialog, '*巡房管家')).toBe(true);
    expect(includesText(butlerDialog, '全部房源')).toBe(true);
    expect(includesText(butlerDialog, '巡房人')).toBe(false);
    expect(includesText(butlerDialog, '未接入')).toBe(true);
    const butler = butlerDialog?.querySelector('[data-testid="patrol-butler"]') as HTMLSelectElement | null;
    await act(async () => {
      if (butler) {
        butler.value = 'member-1';
        butler.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await settle();
    expect(includesText(host.querySelector('[data-testid="patrol-create-plan-dialog"]'), '集中 2 套、合租 1 套、整租 3 套')).toBe(true);
  });

  it('巡房事项弹窗标明待采集，计划页沿用旧列并标明待采集', async () => {
    await act(async () => {
      root.render(<Harness tab="tasks" />);
    });
    await settle();
    const items = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === '巡房事项');
    await act(async () => {
      items?.click();
    });
    expect(includesText(host.querySelector('[data-testid="patrol-items-dialog"]'), '配置页内容待采集')).toBe(true);
    act(() => root.unmount());
    root = createRoot(host);
    await act(async () => {
      root.render(<Harness tab="plans" />);
    });
    await settle();
    const headers = Array.from(host.querySelectorAll('th')).map((cell) => cell.textContent?.trim());
    expect(headers).toEqual([...PATROL_PLAN_COLUMNS]);
    expect(includesText(host.querySelector('[data-testid="patrol-plan-pending"]'), '待采集')).toBe(true);
    expect(includesText(host, '暂无巡房计划')).toBe(true);
  });
});
