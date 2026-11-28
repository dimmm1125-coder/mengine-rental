// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegisterLandlordModal } from './register-landlord-modal';

const detailState = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: async () => undefined }),
  useQuery: (options: { queryKey?: unknown[] }) => {
    if (options.queryKey?.[0] === 'housing-landlord-detail') {
      return { data: detailState.current };
    }
    return { data: undefined, refetch: async () => undefined };
  },
}));

vi.mock('@/components/auth-provider', () => ({
  useAuth: () => ({ profile: null }),
}));

vi.mock('@/lib/work-stores', () => ({
  useWorkStores: () => ({ data: [] }),
}));

vi.mock('@/lib/api', () => ({
  apiRequest: vi.fn(),
}));

function lateDetail(roomNumbers: string[], housingId: string) {
  return {
    id: housingId,
    storeId: 'store-1',
    groupId: null,
    communityId: 'community-1',
    communityName: '测试小区',
    businessType: 'CENTRALIZED',
    trustType: 'LEASED_FROM_LANDLORD',
    houseCode: 'JZ-1001',
    building: '1',
    unitName: '1',
    doorNumber: '项目',
    huxing: null,
    floorNumber: 1,
    totalFloors: 8,
    hasElevator: true,
    ownerFloorPrice: null,
    joePrice: null,
    extendType: null,
    extendLeaseDay: 0,
    extendRepairAmount: '0.00',
    salesmanMemberId: null,
    helperMemberId: null,
    butlerMemberId: null,
    landlordNature: 'PERSONAL',
    landlordName: '迟到草稿',
    landlordPhoneMasked: null,
    landlordIdCardMasked: null,
    enterpriseName: null,
    payeeAccount: null,
    propertyOwnershipMeta: null,
    utilityCardNumbers: null,
    deliveryItems: [],
    landlordContract: null,
    incompleteCentralizedProject: true,
    centralizedRoomTypesDraft: [
      {
        roomTypeName: '真实户型',
        pricingAmount: '2600.00',
        insideAreaSqm: '28.00',
        roomNumbers,
      },
    ],
    version: 1,
  };
}

function roomNumberInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('input[placeholder="如 201, 202, 203"]');
  if (!input) throw new Error('未找到房间号输入框');
  return input;
}

describe('centralized wizard room types when landlord detail arrives late', () => {
  let container: HTMLDivElement;
  let root: Root;

  function renderModal(housingId: string) {
    act(() => {
      root.render(
        <RegisterLandlordModal
          open
          mode="create"
          defaultBusinessType="CENTRALIZED"
          continueCentralizedProject
          housingId={housingId}
          onClose={() => undefined}
          onSuccess={() => undefined}
        />,
      );
    });
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value: vi.fn() },
      close: { configurable: true, value: vi.fn() },
    });
    detailState.current = null;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    detailState.current = null;
    vi.unstubAllGlobals();
  });

  it('fills the real draft when landlord detail arrives after the form is already open', () => {
    renderModal('housing-late');
    expect(roomNumberInput(container).value).toBe('201, 202, 203');

    detailState.current = lateDetail(['301', '302'], 'housing-late');
    renderModal('housing-late');

    expect(roomNumberInput(container).value).toBe('301, 302');
    expect(container.textContent).toContain('第 2 步：集中式项目房型配置');
  });

  it('does not overwrite room numbers the user already edited when a late draft arrives', () => {
    renderModal('housing-edited');
    const input = roomNumberInput(container);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(input, '401');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(roomNumberInput(container).value).toBe('401');

    detailState.current = lateDetail(['501', '502'], 'housing-edited');
    renderModal('housing-edited');

    expect(roomNumberInput(container).value).toBe('401');
  });

  it('keeps the current wizard step when a late draft arrives after the user moved to step 3', () => {
    renderModal('housing-step');
    const next = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('下一步：分配房间'),
    );
    if (!next) throw new Error('未找到下一步按钮');
    act(() => next.click());
    expect(container.textContent).toContain('第 3 步：集中式项目房间分配预览');
    expect(container.textContent).toContain('201');

    detailState.current = lateDetail(['301', '302'], 'housing-step');
    renderModal('housing-step');

    expect(container.textContent).toContain('第 3 步：集中式项目房间分配预览');
    expect(container.textContent).not.toContain('第 2 步：集中式项目房型配置');
    expect(container.textContent).toContain('301');
    expect(container.textContent).not.toContain('201');
  });

  it('opening a second project replaces the previous project room numbers', () => {
    detailState.current = lateDetail(['101'], 'housing-a');
    renderModal('housing-a');
    expect(roomNumberInput(container).value).toBe('101');

    detailState.current = null;
    renderModal('housing-b');
    detailState.current = lateDetail(['301', '302'], 'housing-b');
    renderModal('housing-b');

    expect(roomNumberInput(container).value).toBe('301, 302');
    expect(roomNumberInput(container).value).not.toContain('101');
  });
});
