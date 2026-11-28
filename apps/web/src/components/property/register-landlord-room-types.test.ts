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