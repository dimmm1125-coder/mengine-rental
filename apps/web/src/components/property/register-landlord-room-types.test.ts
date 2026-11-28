import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CENTRALIZED_ROOM_TYPES,
  resolveCentralizedRoomTypesForWizardSession,
} from './register-landlord-room-types';

describe('centralized wizard room types across projects', () => {
  it('opening a second project replaces the previous project room types with that project draft', () => {
    const editedA = resolveCentralizedRoomTypesForWizardSession(
      { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false },
      {
        open: true,
        sessionKey: 'housing-a:continue',
        incomingDraft: [{ roomTypeName: 'A户型', pricingAmount: '1000.00', insideAreaSqm: '20.00', roomNumbers: ['101'] }],
      },
    );
    const userEditedA = {
      ...editedA,
      userEdited: true,
      roomTypes: [{ ...editedA.roomTypes[0]!, roomNumbersText: '101' }],
    };
    const openedB = resolveCentralizedRoomTypesForWizardSession(userEditedA, {
      open: true,
      sessionKey: 'housing-b:continue',
      incomingDraft: [{ roomTypeName: 'B户型', pricingAmount: '2200.00', insideAreaSqm: '30.00', roomNumbers: ['301', '302'] }],
    });
    expect(openedB.userEdited).toBe(false);
    expect(openedB.roomTypes).toEqual([
      { roomTypeName: 'B户型', pricingAmount: '2200.00', insideAreaSqm: '30.00', roomNumbersText: '301, 302' },
    ]);
    expect(openedB.roomTypes[0]?.roomNumbersText).not.toContain('101');
  });

  it('a late draft in the same session does not overwrite room numbers the user already cleared', () => {
    const opened = resolveCentralizedRoomTypesForWizardSession(
      { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false },
      { open: true, sessionKey: 'housing-a:continue', incomingDraft: null },
    );
    const cleared = {
      ...opened,
      userEdited: true,
      roomTypes: [{ ...opened.roomTypes[0]!, roomNumbersText: '' }],
    };
    const late = resolveCentralizedRoomTypesForWizardSession(cleared, {
      open: true,
      sessionKey: 'housing-a:continue',
      incomingDraft: [{ roomTypeName: '标准单间', roomNumbers: ['201', '202', '203'] }],
    });
    expect(late.roomTypes[0]?.roomNumbersText).toBe('');
  });

  it('closing the wizard clears the previous project so the next open does not keep its room numbers', () => {
    const openedA = resolveCentralizedRoomTypesForWizardSession(
      { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false },
      {
        open: true,
        sessionKey: 'housing-a:continue',
        incomingDraft: [{ roomTypeName: 'A户型', roomNumbers: ['101'] }],
      },
    );
    const closed = resolveCentralizedRoomTypesForWizardSession(
      { ...openedA, userEdited: true },
      { open: false, sessionKey: 'housing-a:continue', incomingDraft: null },
    );
    expect(closed.sessionKey).toBeNull();
    expect(closed.userEdited).toBe(false);
    expect(closed.roomTypes).toEqual(DEFAULT_CENTRALIZED_ROOM_TYPES);
  });
});

const DRAFT_ROOM = {
  roomTypeName: '草稿户型',
  pricingAmount: '1500.00',
  insideAreaSqm: '22.00',
  roomNumbers: ['301', '302'],
};
const MAPPED_DRAFT = {
  roomTypeName: '草稿户型',
  pricingAmount: '1500.00',
  insideAreaSqm: '22.00',
  roomNumbersText: '301, 302',
};

describe('续登房型会话不改变创建和编辑路径', () => {
  const paths = [
    { name: '创建', sessionKey: 'new:create', emptyClears: false },
    { name: '编辑', sessionKey: 'housing-1:edit', emptyClears: false },
    { name: '续登', sessionKey: 'housing-1:continue', emptyClears: true },
  ] as const;

  function resolvePath(
    path: (typeof paths)[number],
    state: { sessionKey: string | null; roomTypes: typeof DEFAULT_CENTRALIZED_ROOM_TYPES; userEdited: boolean },
    incomingDraft: typeof DRAFT_ROOM[] | [] | null,
  ) {
    return resolveCentralizedRoomTypesForWizardSession(state, {
      open: true,
      sessionKey: path.sessionKey,
      incomingDraft,
      ...(path.emptyClears ? { emptyDraftClearsExampleRooms: true } : {}),
    });
  }

  it('同一组输入下创建和编辑的返回值与改动前一致，续登只在空草稿时清空示例房号', () => {
    const closed = { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false as boolean };
    for (const path of paths) {
      const openedWithoutDraft = resolvePath(path, closed, null);
      expect(openedWithoutDraft).toEqual({
        sessionKey: path.sessionKey,
        roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES,
        userEdited: false,
      });

      const openedWithDraft = resolvePath(path, closed, [DRAFT_ROOM]);
      expect(openedWithDraft).toEqual({
        sessionKey: path.sessionKey,
        roomTypes: [MAPPED_DRAFT],
        userEdited: false,
      });

      const openedWithEmpty = resolvePath(path, closed, []);
      expect(openedWithEmpty).toEqual({
        sessionKey: path.sessionKey,
        roomTypes: path.emptyClears ? [] : DEFAULT_CENTRALIZED_ROOM_TYPES,
        userEdited: false,
      });

      const lateDraft = resolveCentralizedRoomTypesForWizardSession(openedWithoutDraft, {
        open: true,
        sessionKey: path.sessionKey,
        incomingDraft: [DRAFT_ROOM],
        ...(path.emptyClears ? { emptyDraftClearsExampleRooms: true } : {}),
      });
      expect(lateDraft).toEqual({
        sessionKey: path.sessionKey,
        roomTypes: [MAPPED_DRAFT],
        userEdited: false,
      });

      const edited = {
        ...openedWithoutDraft,
        userEdited: true,
        roomTypes: [{ ...openedWithoutDraft.roomTypes[0]!, roomNumbersText: '401', roomTypeName: '测试-勿用 已改房型' }],
      };
      const lateAfterEdit = resolveCentralizedRoomTypesForWizardSession(edited, {
        open: true,
        sessionKey: path.sessionKey,
        incomingDraft: [DRAFT_ROOM],
        ...(path.emptyClears ? { emptyDraftClearsExampleRooms: true } : {}),
      });
      expect(lateAfterEdit).toEqual(edited);

      const closedAgain = resolveCentralizedRoomTypesForWizardSession(edited, {
        open: false,
        sessionKey: path.sessionKey,
        incomingDraft: [DRAFT_ROOM],
        ...(path.emptyClears ? { emptyDraftClearsExampleRooms: true } : {}),
      });
      expect(closedAgain).toEqual({
        sessionKey: null,
        roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES,
        userEdited: false,
      });
    }
  });

  it('不传空草稿开关时创建路径仍回落到示例房号', () => {
    const opened = resolveCentralizedRoomTypesForWizardSession(
      { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false },
      { open: true, sessionKey: 'new:create', incomingDraft: [] },
    );
    expect(opened).toEqual({
      sessionKey: 'new:create',
      roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES,
      userEdited: false,
    });
  });

  it('续登详情晚到时未编辑的房型被草稿覆盖，已编辑的不被覆盖', () => {
    const opened = resolveCentralizedRoomTypesForWizardSession(
      { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false },
      { open: true, sessionKey: 'housing-late:continue', incomingDraft: null, emptyDraftClearsExampleRooms: true },
    );
    expect(opened.userEdited).toBe(false);
    expect(opened.roomTypes).toEqual(DEFAULT_CENTRALIZED_ROOM_TYPES);

    const overwritten = resolveCentralizedRoomTypesForWizardSession(opened, {
      open: true,
      sessionKey: 'housing-late:continue',
      incomingDraft: [DRAFT_ROOM],
      emptyDraftClearsExampleRooms: true,
    });
    expect(overwritten.userEdited).toBe(false);
    expect(overwritten.roomTypes).toEqual([MAPPED_DRAFT]);
    expect(overwritten.roomTypes[0]?.roomNumbersText).not.toContain('201');

    const edited = {
      ...opened,
      userEdited: true,
      roomTypes: [{ ...opened.roomTypes[0]!, roomTypeName: '测试-勿用 已改房型', roomNumbersText: '401' }],
    };
    const kept = resolveCentralizedRoomTypesForWizardSession(edited, {
      open: true,
      sessionKey: 'housing-late:continue',
      incomingDraft: [DRAFT_ROOM],
      emptyDraftClearsExampleRooms: true,
    });
    expect(kept).toEqual(edited);
  });

  it('续登空草稿不回落到示例房号 201, 202, 203', () => {
    const opened = resolveCentralizedRoomTypesForWizardSession(
      { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false },
      { open: true, sessionKey: 'housing-empty:continue', incomingDraft: [], emptyDraftClearsExampleRooms: true },
    );
    expect(opened.roomTypes).toEqual([]);
    expect(opened.userEdited).toBe(false);

    const stillDefault = resolveCentralizedRoomTypesForWizardSession(
      { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false },
      { open: true, sessionKey: 'housing-empty:continue', incomingDraft: null, emptyDraftClearsExampleRooms: true },
    );
    const cleared = resolveCentralizedRoomTypesForWizardSession(stillDefault, {
      open: true,
      sessionKey: 'housing-empty:continue',
      incomingDraft: [],
      emptyDraftClearsExampleRooms: true,
    });
    expect(cleared.roomTypes).toEqual([]);
    expect(JSON.stringify(cleared.roomTypes)).not.toContain('201');
  });
});