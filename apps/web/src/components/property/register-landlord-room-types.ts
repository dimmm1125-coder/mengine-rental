export interface CentralizedRoomTypeDraft {
  roomTypeName: string;
  pricingAmount: string;
  insideAreaSqm: string;
  roomNumbersText: string;
}

export const DEFAULT_CENTRALIZED_ROOM_TYPES: CentralizedRoomTypeDraft[] = [
  { roomTypeName: '标准单间', pricingAmount: '2800.00', insideAreaSqm: '26.00', roomNumbersText: '201, 202, 203' },
];

export interface IncomingRoomTypeDraft {
  roomTypeName?: unknown;
  pricingAmount?: unknown;
  insideAreaSqm?: unknown;
  roomNumbers?: unknown;
}

export function mapIncomingRoomTypeDrafts(drafts: IncomingRoomTypeDraft[]): CentralizedRoomTypeDraft[] {
  return drafts.map((rt) => ({
    roomTypeName: String(rt.roomTypeName ?? '标准单间'),
    pricingAmount: String(rt.pricingAmount ?? '2800.00'),
    insideAreaSqm: String(rt.insideAreaSqm ?? '26.00'),
    roomNumbersText: Array.isArray(rt.roomNumbers) ? rt.roomNumbers.join(', ') : '',
  }));
}

function isDefaultRoomTypes(drafts: CentralizedRoomTypeDraft[]): boolean {
  if (drafts.length !== DEFAULT_CENTRALIZED_ROOM_TYPES.length) return false;
  return drafts.every((rt, idx) => {
    const defaults = DEFAULT_CENTRALIZED_ROOM_TYPES[idx]!;
    return (
      rt.roomTypeName === defaults.roomTypeName &&
      rt.pricingAmount === defaults.pricingAmount &&
      rt.insideAreaSqm === defaults.insideAreaSqm &&
      rt.roomNumbersText === defaults.roomNumbersText
    );
  });
}

/**
 * 向导在项目之间保持挂载。新会话不能带上一个项目的房型，晚到的草稿也不能覆盖本会话里用户已经改过的房型。
 * `emptyDraftClearsExampleRooms` 只给续登用：详情已经给出空草稿时不要回落到示例房号。
 * 创建 / 编辑不传该开关，返回值与原先一致。
 */
export function resolveCentralizedRoomTypesForWizardSession(
  state: {
    sessionKey: string | null;
    roomTypes: CentralizedRoomTypeDraft[];
    userEdited: boolean;
  },
  event: {
    open: boolean;
    sessionKey: string;
    incomingDraft?: IncomingRoomTypeDraft[] | null;
    emptyDraftClearsExampleRooms?: boolean;
  },
): { sessionKey: string | null; roomTypes: CentralizedRoomTypeDraft[]; userEdited: boolean } {
  if (!event.open) {
    return { sessionKey: null, roomTypes: DEFAULT_CENTRALIZED_ROOM_TYPES, userEdited: false };
  }
  const draft = event.incomingDraft && event.incomingDraft.length > 0 ? mapIncomingRoomTypeDrafts(event.incomingDraft) : null;
  const explicitEmptyDraft =
    event.emptyDraftClearsExampleRooms === true && Array.isArray(event.incomingDraft) && event.incomingDraft.length === 0;
  if (!event.emptyDraftClearsExampleRooms) {
    if (state.sessionKey !== event.sessionKey) {
      return {
        sessionKey: event.sessionKey,
        roomTypes: draft ?? DEFAULT_CENTRALIZED_ROOM_TYPES,
        userEdited: false,
      };
    }
    if (state.userEdited) {
      return state;
    }
    if (draft && isDefaultRoomTypes(state.roomTypes)) {
      return { sessionKey: event.sessionKey, roomTypes: draft, userEdited: false };
    }
    return { ...state, sessionKey: event.sessionKey };
  }
  if (state.sessionKey !== event.sessionKey) {
    return {
      sessionKey: event.sessionKey,
      roomTypes: explicitEmptyDraft ? [] : (draft ?? DEFAULT_CENTRALIZED_ROOM_TYPES),
      userEdited: false,
    };
  }
  if (state.userEdited) {
    return state;
  }
  if (explicitEmptyDraft) {
    return { sessionKey: event.sessionKey, roomTypes: [], userEdited: false };
  }
  if (draft) {
    return { sessionKey: event.sessionKey, roomTypes: draft, userEdited: false };
  }
  return { ...state, sessionKey: event.sessionKey };
}
