import { describe, expect, it } from 'vitest';
import {
  BatchRoomPricingRequestSchema,
  ContractRentStageInputSchema,
  CreateAssetSchema,
  CreateDecorateReportSchema,
  CreateGoodsWorkOrderSchema,
  IrregularFreeRentItemSchema,
  RegisterLandlordSchema,
  RegisterTenantSchema,
  UpdateDecorateReportSchema,
  UpdateHousingLandlordSchema,
  UpdateTenantSchema,
} from '@mengine/contracts';
import {
  alignLandlordEndDate,
  buildRoomDataScopeWhere,
  computeTotalVacancyDays,
  defaultcomputedRentFree,
  evaluateFieldPermissions,
  evaluateRoomAvailableActions,
  parseChineseIdCard,
  displayLandlordRentStageAmounts,
  grossRentFromLegacyNetPayable,
  LANDLORD_RENT_STAGE_AMOUNT_KIND_GROSS,
  landlordPayableStageAdjustments,
  previewLandlordPayableBills,
  previewTenantReceivableBills,
  projectRoomWithFieldMasking,
  recalculateEscalationSchedule,
  validatePaymentMethodAgainstLeaseTerm,
  validateTenantAgeLimit,
} from '../src';

describe('@mengine/domain-rules — M1 QFT Leasing Rules', () => {
  describe('parseChineseIdCard & validateTenantAgeLimit', () => {
    it('parses valid 18-digit male ID card and leap-year female ID card accurately', () => {
      const male = parseChineseIdCard('110101199001011237', { referenceDate: '2026-11-25' });
      expect(male).toEqual({
        valid: true,
        checksumValid: true,
        format: '18',
        birthDate: '1990-01-01',
        sex: 'MALE',
        age: 36,
      });

      const leapFemale = parseChineseIdCard('310115200002291227', { referenceDate: '2026-02-28' });
      expect(leapFemale).toEqual({
        valid: true,
        checksumValid: true,
        format: '18',
        birthDate: '2000-02-29',
        sex: 'FEMALE',
        age: 25,
      });

      const afterBirthday = parseChineseIdCard('310115200002291227', { referenceDate: '2026-03-01' });
      expect(afterBirthday.age).toBe(26);
    });

    it('rejects non-leap Feb 29 dates and invalid checksums unless strictChecksum=false', () => {
      const nonLeap = parseChineseIdCard('310115200102291227');
      expect(nonLeap.valid).toBe(false);
      expect(nonLeap.birthDate).toBeNull();

      const badChecksum = parseChineseIdCard('110101199001011234', { referenceDate: '2026-11-25' });
      expect(badChecksum.valid).toBe(false);
      expect(badChecksum.checksumValid).toBe(false);

      const lenient = parseChineseIdCard('110101199001011234', {
        referenceDate: '2026-11-25',
        strictChecksum: false,
      });
      expect(lenient.valid).toBe(true);
      expect(lenient.checksumValid).toBe(false);
      expect(lenient.age).toBe(36);
    });

    it('parses 15-digit legacy ID cards', () => {
      const legacy = parseChineseIdCard('110101850512124', { referenceDate: '2026-11-25' });
      expect(legacy.valid).toBe(true);
      expect(legacy.format).toBe('15');
      expect(legacy.birthDate).toBe('1985-05-12');
      expect(legacy.sex).toBe('FEMALE');
      expect(legacy.age).toBe(41);
    });

    it('enforces min/max tenant age limits and skips for passports or disabled policy', () => {
      expect(
        validateTenantAgeLimit({
          idCard: '310115200002291227',
          identityType: 'ID_CARD',
          tenantAgeLimitStatus: true,
          minAge: 18,
          maxAge: 60,
          referenceDate: '2026-11-25',
        }).valid,
      ).toBe(true);

      const tooYoung = validateTenantAgeLimit({
        idCard: '310115200002291227',
        identityType: 'ID_CARD',
        tenantAgeLimitStatus: true,
        minAge: 30,
        maxAge: 60,
        referenceDate: '2026-11-25',
      });
      expect(tooYoung.valid).toBe(false);
      expect(tooYoung.reason).toContain('低于最小限制');

      const tooOld = validateTenantAgeLimit({
        idCard: '110101199001011237',
        identityType: 'ID_CARD',
        tenantAgeLimitStatus: true,
        minAge: 18,
        maxAge: 35,
        referenceDate: '2026-11-25',
      });
      expect(tooOld.valid).toBe(false);
      expect(tooOld.reason).toContain('超过最大限制');

      expect(
        validateTenantAgeLimit({
          idCard: 'P12345678',
          identityType: 'PASSPORT',
          tenantAgeLimitStatus: true,
          minAge: 18,
          maxAge: 60,
        }).valid,
      ).toBe(true);

      expect(
        validateTenantAgeLimit({
          idCard: 'invalid-id',
          identityType: 'ID_CARD',
          tenantAgeLimitStatus: false,
        }).valid,
      ).toBe(true);
    });

    it('rejects future birth dates on 18-digit and 15-digit ID cards without returning negative age', () => {
      const future18 = parseChineseIdCard('110101203001011234', {
        referenceDate: '2026-11-25',
        strictChecksum: false,
      });
      expect(future18.valid).toBe(false);
      expect(future18.age).toBeNull();
      expect(future18.error).toBe('身份证出生日期不能晚于当前日期');

      const future18Strict = parseChineseIdCard('110101203001011234', {
        referenceDate: '2026-11-25',
        strictChecksum: true,
      });
      expect(future18Strict.valid).toBe(false);
      expect(future18Strict.age).toBeNull();

      const future15 = parseChineseIdCard('110101990101123', {
        referenceDate: '1998-01-01',
      });
      expect(future15.valid).toBe(false);
      expect(future15.age).toBeNull();
      expect(future15.error).toBe('身份证出生日期不能晚于当前日期');

      const disabledLimitFuture = validateTenantAgeLimit({
        idCard: '110101203001011234',
        identityType: 'ID_CARD',
        tenantAgeLimitStatus: false,
        referenceDate: '2026-11-25',
      });
      expect(disabledLimitFuture.valid).toBe(true);
      expect(disabledLimitFuture.age).toBeNull();
    });
  });

  describe('computeTotalVacancyDays & defaultcomputedRentFree', () => {
    it('splits annual rent-free days evenly with remainder placed on final year', () => {
      expect(computeTotalVacancyDays(1, 2, 5)).toBe(425);
      expect(
        defaultcomputedRentFree({
          freeRentType: 2,
          contractYear: 3,
          vacancyYear: 1,
          vacancyMonth: 2,
          vacancyDay: 5,
        }),
      ).toEqual([141, 141, 143]);

      expect(
        defaultcomputedRentFree({
          freeRentType: 2,
          contractYear: 3,
          vacancyYear: 0,
          vacancyMonth: 3,
          vacancyDay: 10,
        }),
      ).toEqual([33, 33, 34]);
    });

    it('returns empty array when freeRentType !== 2 or contractYear <= 0', () => {
      expect(
        defaultcomputedRentFree({
          freeRentType: 1,
          contractYear: 3,
          vacancyYear: 0,
          vacancyMonth: 1,
          vacancyDay: 0,
        }),
      ).toEqual([]);
      expect(
        defaultcomputedRentFree({
          freeRentType: 2,
          contractYear: 0,
          vacancyYear: 0,
          vacancyMonth: 1,
          vacancyDay: 0,
        }),
      ).toEqual([]);
    });
  });

  describe('recalculateEscalationSchedule', () => {
    it('handles flat, percentage compounding, fixed amount, irregular, and pre-free-rent date shift', () => {
      const pct = recalculateEscalationSchedule({
        baseRent: '3000.00',
        contractStart: '2026-01-01',
        contractYear: 3,
        addType: 1,
        escalationValues: [0, 5, 10],
      });
      expect(pct.map((r) => r.monthlyRent)).toEqual(['3000.00', '3150.00', '3465.00']);

      const pctShortArr = recalculateEscalationSchedule({
        baseRent: '2000.00',
        contractStart: '2026-01-01',
        contractYear: 3,
        addType: 1,
        escalationValues: [5, 5],
      });
      expect(pctShortArr.map((r) => r.monthlyRent)).toEqual(['2000.00', '2100.00', '2205.00']);

      const fixed = recalculateEscalationSchedule({
        baseRent: '3000.00',
        contractStart: '2026-01-01',
        contractYear: 3,
        addType: 2,
        escalationValues: [200, 300],
      });
      expect(fixed.map((r) => r.monthlyRent)).toEqual(['3000.00', '3200.00', '3500.00']);

      const shifted = recalculateEscalationSchedule({
        baseRent: '3000.00',
        contractStart: '2026-01-01',
        contractYear: 2,
        addType: 0,
        freeRentType: 4,
        externalPreFreeRentDays: 30,
      });
      expect(shifted[0].startDate).toBe('2026-01-31');
      expect(shifted[0].endDate).toBe('2027-01-30');

      const irregular = recalculateEscalationSchedule({
        baseRent: '3000.00',
        contractStart: '2026-01-01',
        contractYear: 2,
        addType: 3,
        irregularRows: [{ startDate: '2026-01-01', endDate: '2026-06-30', amount: 3100 }],
      });
      expect(irregular).toEqual([
        {
          yearIndex: 1,
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          monthlyRent: '3100.00',
          escalationValue: '0.00',
        },
      ]);
    });
  });

  describe('validatePaymentMethodAgainstLeaseTerm', () => {
    it('validates costMethod - 3 <= leaseMonths when costMoney > 0', () => {
      expect(
        validatePaymentMethodAgainstLeaseTerm({
          costMethod: 9, // 6 months
          costMoney: '0.00',
          limitYear: 0,
          limitMonth: 3,
          limitDay: 0,
        }).valid,
      ).toBe(true);

      expect(
        validatePaymentMethodAgainstLeaseTerm({
          costMethod: 3, // one-time / <= 3
          costMoney: '100.00',
          limitYear: 0,
          limitMonth: 1,
          limitDay: 0,
        }).valid,
      ).toBe(true);

      const fail = validatePaymentMethodAgainstLeaseTerm({
        costMethod: 9, // requires 6 months
        costMoney: '100.00',
        limitYear: 0,
        limitMonth: 3,
        limitDay: 0,
      });
      expect(fail.valid).toBe(false);
      expect(fail.message).toBe('其他费的缴费方式不能大于租赁期限！');

      expect(
        validatePaymentMethodAgainstLeaseTerm({
          costMethod: 9, // requires 6 months
          costMoney: '100.00',
          limitYear: 0,
          limitMonth: 5,
          limitDay: 30, // 6.0 months
        }).valid,
      ).toBe(true);
    });
  });

  describe('alignLandlordEndDate', () => {
    it('checks hostingEndTime constraint and clamps when alignToLandlord=true', () => {
      expect(
        alignLandlordEndDate({
          leaseStarttime: '2026-01-01',
          leaseEndtime: '2026-12-31',
          hostingEndTime: '2027-06-30',
        }),
      ).toEqual({ valid: true, alignedEndDate: '2026-12-31', wasAligned: false });

      const exceeded = alignLandlordEndDate({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-12-31',
        hostingEndTime: '2027-06-30',
        alignToLandlord: false,
      });
      expect(exceeded.valid).toBe(false);
      expect(exceeded.message).toContain('不能晚于房东托管到期时间');

      const clamped = alignLandlordEndDate({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-12-31',
        hostingEndTime: '2027-06-30',
        alignToLandlord: true,
      });
      expect(clamped).toEqual({ valid: true, alignedEndDate: '2027-06-30', wasAligned: true });

      const invalidStart = alignLandlordEndDate({
        leaseStarttime: '2027-07-01',
        leaseEndtime: '2027-12-31',
        hostingEndTime: '2027-06-30',
        alignToLandlord: true,
      });
      expect(invalidStart.valid).toBe(false);
    });
  });

  describe('previewLandlordPayableBills & previewTenantReceivableBills', () => {
    it('returns empty schedule for SELF_OWNED landlord registration', () => {
      const res = previewLandlordPayableBills({
        trustType: 'SELF_OWNED',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '0.00',
        paymentMethod: 3,
      });
      expect(res.stages).toEqual([]);
      expect(res.totalPayable).toBe('0.00');
    });

    it('calculates landlord payable stages with annual rent-free, repair deduction, and other fees', () => {
      const res = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2027-12-31',
        limitYear: 2,
        joePrice: '3000.00',
        depositMoney: '3000.00',
        paymentMethod: 12,
        beforePostpone: 'FIXED',
        fixedDay: 31,
        freeRentType: 2,
        freeRentYear: 0,
        freeRentMonth: 0,
        freeRentDay: 30, // 15 days per year
        extendType: 5,
        extendRepairAmount: '500.00',
        coverWithdraw: [{ costName: '宽带代付', costMethod: 1, costMoney: '200.00' }],
        withdraw: [{ costName: '物业扣款', costMethod: 1, costMoney: '100.00' }],
      });
      expect(res.stages).toHaveLength(2);
      expect(res.stages[0].freeRentDays).toBe(15);
      expect(res.stages[1].freeRentDays).toBe(15);
      expect(res.totalDeposit).toBe('3000.00');
      expect(res.totalRepairDeduction).toBe('1000.00');
      expect(res.totalOtherAdd).toBe('200.00');
      expect(res.totalOtherDeduct).toBe('100.00');
    });

    it('calculates tenant receivable stages with earnest+coupon cap, otherDeposits, otherFees, and FIXED Feb clamping', () => {
      const res = previewTenantReceivableBills({
        leaseStarttime: '2026-02-01',
        leaseEndtime: '2026-04-30',
        leasePrice: '2000.00',
        depositMoney: '2000.00',
        paymentMethod: 1,
        beforePostpone: 'FIXED',
        fixedDay: 30, // Feb 30 must clamp to 2026-02-28
        otherDeposits: [{ costName: '钥匙押金', costMethod: 1, costMoney: '100.00' }],
        otherFees: [{ costName: '服务费', costMethod: 1, costMoney: '150.00' }],
        earnestDeduction: '1500.00',
        couponAmount: '800.00', // total 2300 capped at stage 1 rent (2000) -> 1500 earnest + 500 coupon
      });
      expect(res.stages).toHaveLength(3);
      expect(res.stages[0].dueDate).toBe('2026-02-28');
      expect(res.stages[1].dueDate).toBe('2026-03-30');
      expect(res.stages[2].dueDate).toBe('2026-04-30');
      expect(res.appliedEarnestDeduction).toBe('1500.00');
      expect(res.appliedCouponAmount).toBe('500.00');
      expect(res.totalOtherDeposits).toBe('100.00');
      expect(res.totalOtherFees).toBe('150.00');
      // Stage 1: 2000 rent - 1500 earnest - 500 coupon + 2000 deposit + 100 otherDep + 150 otherFee = 2250.00
      expect(res.stages[0].netPayableOrReceivable).toBe('2250.00');
      expect(res.totalReceivable).toBe('6250.00');
    });

    it('anchors month-end splitPeriods to contractStart so 29th/30th/31st leases never drift to the 28th', () => {
      const fullYear31 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-31',
        leaseEndtime: '2027-01-30',
        leasePrice: '3000.00',
        depositMoney: '3000.00',
        paymentMethod: 1,
      });
      expect(fullYear31.stages).toHaveLength(12);
      expect(fullYear31.stages[1]).toMatchObject({ startDate: '2026-02-28', endDate: '2026-03-30', grossRent: '3000.00' });
      expect(fullYear31.stages[2]).toMatchObject({ startDate: '2026-03-31', endDate: '2026-04-29', grossRent: '3000.00' });
      expect(fullYear31.stages[11]).toMatchObject({ startDate: '2026-12-31', endDate: '2027-01-30', grossRent: '3000.00' });
      expect(fullYear31.totalRent).toBe('36000.00');

      const threeMonths31 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-31',
        leaseEndtime: '2026-04-29',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 1,
      });
      expect(threeMonths31.stages).toHaveLength(3);
      expect(threeMonths31.totalRent).toBe('9000.00');

      const threeMonths30 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-30',
        leaseEndtime: '2026-04-29',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 1,
      });
      expect(threeMonths30.stages).toHaveLength(3);
      expect(threeMonths30.totalRent).toBe('9000.00');

      const threeMonthsPlusOneDay = previewTenantReceivableBills({
        leaseStarttime: '2026-01-31',
        leaseEndtime: '2026-04-30',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 1,
      });
      expect(threeMonthsPlusOneDay.stages).toHaveLength(4);
      expect(threeMonthsPlusOneDay.stages[3]).toMatchObject({
        startDate: '2026-04-30',
        endDate: '2026-04-30',
        grossRent: '100.00',
      });
      expect(threeMonthsPlusOneDay.totalRent).toBe('9100.00');

      const lumpSum31 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-31',
        leaseEndtime: '2027-01-30',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 0,
      });
      expect(lumpSum31.stages).toHaveLength(1);
      expect(lumpSum31.totalRent).toBe('36000.00');
    });

    it('handles addType=3 empty irregularIncreaseList safely and matches sub-year irregular intervals accurately', () => {
      const emptyIrregularTenant = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2026-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 1,
        addType: 3,
        irregularIncreaseList: [],
      });
      expect(emptyIrregularTenant.stages).toHaveLength(12);
      expect(emptyIrregularTenant.totalRent).toBe('36000.00');

      const subYearIrregular = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2026-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 1,
        addType: 3,
        irregularIncreaseList: [
          { startDate: '2026-01-01', endDate: '2026-06-30', amount: '3000.00' },
          { startDate: '2026-07-01', endDate: '2026-12-31', amount: '3600.00' },
        ],
      });
      expect(subYearIrregular.stages[6].grossRent).toBe('3600.00');
      expect(subYearIrregular.stages[6].yearIndex).toBe(2);
      expect(subYearIrregular.totalRent).toBe('39600.00');
    });

    it('handles mid-month paymentMethod=49 straddling anniversary and paymentMethod=0 multi-year escalation', () => {
      const midMonth15 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-15',
        leaseEndtime: '2028-01-14',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 49,
        addType: 1,
        escalationValues: [0, 10],
      });
      const beforeAnniversary = midMonth15.stages.find((s) => s.startDate === '2026-12-26');
      const straddling = midMonth15.stages.find((s) => s.startDate === '2027-01-10');
      const afterAnniversary = midMonth15.stages.find((s) => s.startDate === '2027-01-25');
      expect(beforeAnniversary).toMatchObject({ endDate: '2027-01-09', yearIndex: 1, grossRent: '1500.00' });
      expect(straddling).toMatchObject({ endDate: '2027-01-24', yearIndex: 1, grossRent: '1600.00' });
      expect(afterAnniversary).toMatchObject({ endDate: '2027-02-08', yearIndex: 2, grossRent: '1650.00' });

      const lumpSumTenant = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 0,
        addType: 1,
        escalationValues: [0, 10],
      });
      expect(lumpSumTenant.stages).toHaveLength(1);
      expect(lumpSumTenant.totalRent).toBe('75600.00');

      const lumpSumLandlord = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '3000.00',
        paymentMethod: 0,
        addType: 1,
        escalationValues: [0, 10],
      });
      expect(lumpSumLandlord.stages).toHaveLength(1);
      expect(lumpSumLandlord.totalRent).toBe('75600.00');
    });

    it('handles freeRentType=3 day budget consumption, freeRentType=4 freeRentDay fallback, and freeRentType=5 post-contract metadata', () => {
      const freeType3Spanning = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-03-31',
        joePrice: '3000.00',
        paymentMethod: 1,
        freeRentType: 3,
        irregularFreeRentList: [{ startDate: '2026-01-01', endDate: '2026-03-31', freeRentDays: 10 }],
      });
      expect(freeType3Spanning.stages.map((s) => s.freeRentDays)).toEqual([10, 0, 0]);

      const freeType3Straddling = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-03-31',
        joePrice: '3000.00',
        paymentMethod: 1,
        freeRentType: 3,
        irregularFreeRentList: [{ startDate: '2026-01-25', endDate: '2026-02-10', freeRentDays: 12 }],
      });
      expect(freeType3Straddling.stages.map((s) => s.freeRentDays)).toEqual([7, 5, 0]);

      const freeType4Fallback = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-12-31',
        joePrice: '3000.00',
        paymentMethod: 1,
        freeRentType: 4,
        freeRentDay: 15,
      });
      expect(freeType4Fallback.stages[0].startDate).toBe('2026-01-16');

      const freeType5Post = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-12-31',
        joePrice: '3000.00',
        paymentMethod: 1,
        freeRentType: 5,
        freeRentMonth: 1,
        freeRentDay: 15,
      });
      expect(freeType5Post.stages[0].startDate).toBe('2026-01-01');
      expect(freeType5Post.totalFreeRentDeduction).toBe('0.00');
      expect(freeType5Post.totalRent).toBe('36000.00');
      expect(freeType5Post.postFreeRentDays).toBe(45);
      expect(freeType5Post.postFreeRentEndDate).toBe('2027-02-14');
    });

    it('supports PER_HALF_MONTH and PER_DAY (including escalated daily rates) and leap/partial-year derivedYears', () => {
      const landlordHalfMonth = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-03-31',
        joePrice: '1500.00',
        priceUnit: 'PER_HALF_MONTH',
        paymentMethod: 1,
      });
      expect(landlordHalfMonth.totalRent).toBe('9000.00');

      const landlordPerDay = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-01-31',
        joePrice: '100.00',
        priceUnit: 'PER_DAY',
        paymentMethod: 1,
      });
      expect(landlordPerDay.stages[0].grossRent).toBe('3100.00');

      const tenantEscalatedPerDay = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-01-31',
        leasePrice: '100.00',
        priceUnit: 'PER_DAY',
        depositMoney: '0.00',
        paymentMethod: 1,
        addType: 1,
        escalationValues: [0, 10],
      });
      expect(tenantEscalatedPerDay.stages[0].grossRent).toBe('3100.00');
      expect(tenantEscalatedPerDay.stages[12].grossRent).toBe('3410.00');

      const leapYearFreeRent = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2024-01-01',
        hostingEndTime: '2024-12-31',
        joePrice: '3000.00',
        paymentMethod: 12,
        freeRentType: 2,
        freeRentDay: 30,
      });
      expect(leapYearFreeRent.stages).toHaveLength(1);
      expect(leapYearFreeRent.stages[0].freeRentDays).toBe(30);

      const partialMultiYear = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-06-30',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 6,
        addType: 1,
        escalationValues: [0, 10],
      });
      expect(partialMultiYear.stages).toHaveLength(3);
      expect(partialMultiYear.stages[2].yearIndex).toBe(2);
      expect(partialMultiYear.stages[2].grossRent).toBe('19800.00');
    });

    it('allocates fees by costMethod (0=skip, 1=stage1, 2=stage2/fallback, 3=annual, >3=periodic)', () => {
      const landlordFees = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-03-31',
        joePrice: '3000.00',
        paymentMethod: 1,
        coverWithdraw: [
          { costName: '不付费项目', costMethod: 0, costMoney: '500.00' },
          { costName: '二次代付', costMethod: 2, costMoney: '500.00' },
        ],
        withdraw: [
          { costName: '不扣款项目', costMethod: 0, costMoney: '200.00' },
          { costName: '二次扣款', costMethod: 2, costMoney: '300.00' },
        ],
      });
      expect(landlordFees.stages.map((s) => s.otherFeeAdd)).toEqual(['0.00', '500.00', '0.00']);
      expect(landlordFees.stages.map((s) => s.otherFeeDeduct)).toEqual(['0.00', '300.00', '0.00']);
      expect(landlordFees.totalOtherAdd).toBe('500.00');
      expect(landlordFees.totalOtherDeduct).toBe('300.00');

      const singleStageCost2Fallback = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-03-31',
        joePrice: '3000.00',
        paymentMethod: 0,
        coverWithdraw: [{ costName: '二次代付', costMethod: 2, costMoney: '500.00' }],
      });
      expect(singleStageCost2Fallback.stages[0].otherFeeAdd).toBe('500.00');

      const annualCost3 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 3,
        otherDeposits: [{ costName: '不付押金', costMethod: 0, costMoney: '999.00' }],
        otherFees: [
          { costName: '不付费服务', costMethod: 0, costMoney: '888.00' },
          { costName: '年付服务费', costMethod: 3, costMoney: '400.00' },
        ],
      });
      expect(annualCost3.totalOtherDeposits).toBe('0.00');
      expect(annualCost3.stages.map((s) => s.otherFeeAdd)).toEqual([
        '400.00',
        '0.00',
        '0.00',
        '0.00',
        '400.00',
        '0.00',
        '0.00',
        '0.00',
      ]);
      expect(annualCost3.totalOtherFees).toBe('800.00');

      const monthlyCost4 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2026-03-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 1,
        otherFees: [{ costName: '月付保洁', costMethod: 4, costMoney: '100.00' }],
      });
      expect(monthlyCost4.stages.map((s) => s.otherFeeAdd)).toEqual(['100.00', '100.00', '100.00']);
      expect(monthlyCost4.totalOtherFees).toBe('300.00');

      const monthlyCost4InQuarterly = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2026-03-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 3,
        otherFees: [{ costName: '月付保洁', costMethod: 4, costMoney: '100.00' }],
      });
      expect(monthlyCost4InQuarterly.stages).toHaveLength(1);
      expect(monthlyCost4InQuarterly.stages[0].otherFeeAdd).toBe('300.00');

      const quarterlyCost6 = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2026-06-30',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 1,
        otherFees: [{ costName: '季付物业', costMethod: 6, costMoney: '100.00' }],
      });
      expect(quarterlyCost6.stages.map((s) => s.otherFeeAdd)).toEqual(['300.00', '0.00', '0.00', '300.00', '0.00', '0.00']);
      expect(quarterlyCost6.totalOtherFees).toBe('600.00');

      const lumpSumAnnualTenant = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 0,
        otherFees: [{ costName: '年付服务费', costMethod: 3, costMoney: '400.00' }],
      });
      expect(lumpSumAnnualTenant.stages).toHaveLength(1);
      expect(lumpSumAnnualTenant.stages[0].otherFeeAdd).toBe('800.00');
      expect(lumpSumAnnualTenant.totalOtherFees).toBe('800.00');

      const lumpSumAnnualLandlord = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '3000.00',
        paymentMethod: 0,
        extendType: 5,
        extendRepairAmount: '500.00',
        coverWithdraw: [{ costName: '年付代付', costMethod: 3, costMoney: '400.00' }],
        withdraw: [{ costName: '年付扣款', costMethod: 3, costMoney: '400.00' }],
      });
      expect(lumpSumAnnualLandlord.stages).toHaveLength(1);
      expect(lumpSumAnnualLandlord.stages[0].otherFeeAdd).toBe('800.00');
      expect(lumpSumAnnualLandlord.totalOtherAdd).toBe('800.00');
      expect(lumpSumAnnualLandlord.stages[0].otherFeeDeduct).toBe('800.00');
      expect(lumpSumAnnualLandlord.totalOtherDeduct).toBe('800.00');
      expect(lumpSumAnnualLandlord.stages[0].repairDeduction).toBe('1000.00');
      expect(lumpSumAnnualLandlord.totalRepairDeduction).toBe('1000.00');

      const irregularSingleAnnualLandlord = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '3000.00',
        paymentMethod: -1,
        extendType: 5,
        extendRepairAmount: '500.00',
        coverWithdraw: [{ costName: '年付代付', costMethod: 3, costMoney: '400.00' }],
        irregularPayList: [
          {
            payCount: 1,
            startDate: '2026-01-01',
            endDate: '2027-12-31',
            dueDate: '2026-01-01',
            stageAmount: '72000.00',
          },
        ],
      });
      expect(irregularSingleAnnualLandlord.totalOtherAdd).toBe('800.00');
      expect(irregularSingleAnnualLandlord.totalRepairDeduction).toBe('1000.00');

      const irregularMultiTwoYearStages = [
        {
          payCount: 1,
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          dueDate: '2026-01-01',
          stageAmount: '18000.00',
        },
        {
          payCount: 2,
          startDate: '2026-07-01',
          endDate: '2027-12-31',
          dueDate: '2026-07-01',
          stageAmount: '54000.00',
        },
      ];
      const irregularMulti2YrTenant = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2027-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: -1,
        otherFees: [{ costName: '年付服务费', costMethod: 3, costMoney: '400.00' }],
        irregularPayList: irregularMultiTwoYearStages,
      });
      expect(irregularMulti2YrTenant.stages.map((s) => s.otherFeeAdd)).toEqual(['400.00', '400.00']);
      expect(irregularMulti2YrTenant.totalOtherFees).toBe('800.00');

      const irregularMulti2YrLandlord = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '3000.00',
        paymentMethod: -1,
        extendType: 5,
        extendRepairAmount: '500.00',
        coverWithdraw: [{ costName: '年付代付', costMethod: 3, costMoney: '400.00' }],
        irregularPayList: irregularMultiTwoYearStages,
      });
      expect(irregularMulti2YrLandlord.stages.map((s) => s.otherFeeAdd)).toEqual(['400.00', '400.00']);
      expect(irregularMulti2YrLandlord.totalOtherAdd).toBe('800.00');
      expect(irregularMulti2YrLandlord.stages.map((s) => s.repairDeduction)).toEqual(['500.00', '500.00']);
      expect(irregularMulti2YrLandlord.totalRepairDeduction).toBe('1000.00');

      const irregularMultiThreeYearStages = [
        {
          payCount: 1,
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          dueDate: '2026-01-01',
          stageAmount: '36000.00',
        },
        {
          payCount: 2,
          startDate: '2027-01-01',
          endDate: '2028-12-31',
          dueDate: '2027-01-01',
          stageAmount: '72000.00',
        },
      ];
      const irregularMulti3YrTenant = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2028-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: -1,
        otherFees: [{ costName: '年付服务费', costMethod: 3, costMoney: '400.00' }],
        irregularPayList: irregularMultiThreeYearStages,
      });
      expect(irregularMulti3YrTenant.stages.map((s) => s.otherFeeAdd)).toEqual(['400.00', '800.00']);
      expect(irregularMulti3YrTenant.totalOtherFees).toBe('1200.00');

      const irregularMulti3YrLandlord = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2028-12-31',
        joePrice: '3000.00',
        paymentMethod: -1,
        extendType: 5,
        extendRepairAmount: '500.00',
        coverWithdraw: [{ costName: '年付代付', costMethod: 3, costMoney: '400.00' }],
        irregularPayList: irregularMultiThreeYearStages,
      });
      expect(irregularMulti3YrLandlord.stages.map((s) => s.otherFeeAdd)).toEqual(['400.00', '800.00']);
      expect(irregularMulti3YrLandlord.totalOtherAdd).toBe('1200.00');
      expect(irregularMulti3YrLandlord.stages.map((s) => s.repairDeduction)).toEqual(['500.00', '1000.00']);
      expect(irregularMulti3YrLandlord.totalRepairDeduction).toBe('1500.00');

      const pm24ThreeYrTenant = previewTenantReceivableBills({
        leaseStarttime: '2026-01-01',
        leaseEndtime: '2028-12-31',
        leasePrice: '3000.00',
        depositMoney: '0.00',
        paymentMethod: 24,
        otherFees: [{ costName: '年付服务费', costMethod: 3, costMoney: '400.00' }],
      });
      expect(pm24ThreeYrTenant.stages.map((s) => s.otherFeeAdd)).toEqual(['800.00', '400.00']);
      expect(pm24ThreeYrTenant.totalOtherFees).toBe('1200.00');

      const pm24ThreeYrLandlord = previewLandlordPayableBills({
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2028-12-31',
        joePrice: '3000.00',
        paymentMethod: 24,
        extendType: 5,
        extendRepairAmount: '500.00',
        coverWithdraw: [{ costName: '年付代付', costMethod: 3, costMoney: '400.00' }],
      });
      expect(pm24ThreeYrLandlord.stages.map((s) => s.otherFeeAdd)).toEqual(['800.00', '400.00']);
      expect(pm24ThreeYrLandlord.totalOtherAdd).toBe('1200.00');
      expect(pm24ThreeYrLandlord.stages.map((s) => s.repairDeduction)).toEqual(['1000.00', '500.00']);
      expect(pm24ThreeYrLandlord.totalRepairDeduction).toBe('1500.00');
    });
  });

  describe('M1 Data Scope & Field Masking Parity', () => {
    const basePolicy = {
      viewRefineDataMode: 2 as const,
      primaryScopeMode: 'SELF_RELATED' as const,
      canSeeStoreGroupIds: [],
      canSeeOtherDepositStatus: false,
      canSeeOtherTreatCheckOut: false,
      canSeeOtherTreatBarter: true,
      canSeeOtherTreatSublease: true,
      canSeeRoomIsFreeze: false,
      otherStoreGroupIds: [],
      otherStoreNotRented: false,
      otherStoreOneselfDepositStatus: false,
      otherStoreOneselfAlreadyRented: false,
      otherStoreOneselfAlreadyRecv: false,
      otherStoreOtherTreatCheckOut: false,
      otherStoreOtherTreatBarter: false,
      otherStoreOtherTreatSublease: false,
      otherStoreRoomIsFreeze: false,
    };

    it('excludes roomButlerMemberId from SELF direct room matchers but keeps it for STORE scope', () => {
      const selfWhere = buildRoomDataScopeWhere({
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        isSuperManager: false,
        dataRange: 'SELF',
        visibleRangePolicy: basePolicy,
        fieldMaskingConfig: {},
        authCodes: [],
      });
      expect(JSON.stringify(selfWhere)).not.toContain('roomButlerMemberId');
      const storeWhere = buildRoomDataScopeWhere({
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        isSuperManager: false,
        dataRange: 'STORE',
        visibleRangePolicy: basePolicy,
        fieldMaskingConfig: {},
        authCodes: [],
      });
      expect(JSON.stringify(storeWhere)).toContain('roomButlerMemberId');
    });

    it('includes helperMemberId & roomButlerMemberId in room data scope without leaking housing.* into top-level OR', () => {
      const storeWhere = buildRoomDataScopeWhere({
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        isSuperManager: false,
        dataRange: 'STORE',
        visibleRangePolicy: basePolicy,
        fieldMaskingConfig: {},
        authCodes: [],
      });
      const json = JSON.stringify(storeWhere);
      expect(json).toContain('helperMemberId');
      expect(json).toContain('roomButlerMemberId');
      // Top-level OR[0] must scope direct room member columns to primaryStoreFilter
      const topOr = (storeWhere.AND as Array<Record<string, unknown>>)[1].OR as Array<Record<string, unknown>>;
      expect(topOr[0]).toEqual({
        storeId: 's-1',
        OR: [
          { salesmanMemberId: 'm-1' },
          { helperMemberId: 'm-1' },
          { butlerMemberId: 'm-1' },
          { roomButlerMemberId: 'm-1' },
        ],
      });
    });

    it('enforces cross-store isolation, SELF + viewRefineDataMode=2 butler alignment, and CITY multi-store scope', () => {
      interface MockRoom {
        id: string;
        storeId: string;
        deletedAt: null;
        leaseState: 'VACANT' | 'RESERVED' | 'LEASED' | 'EXPIRED';
        isFrozen: boolean;
        treatCheckOut: boolean;
        treatBarter: boolean;
        treatSublease: boolean;
        salesmanMemberId: string | null;
        helperMemberId: string | null;
        butlerMemberId: string | null;
        roomButlerMemberId: string | null;
        housing: {
          salesmanMemberId: string | null;
          helperMemberId: string | null;
          butlerMemberId: string | null;
        };
      }

      const matchesWhere = (row: Record<string, unknown>, where: Record<string, unknown>): boolean => {
        for (const [key, cond] of Object.entries(where)) {
          if (key === 'AND') {
            if (!(cond as Array<Record<string, unknown>>).every((c) => matchesWhere(row, c))) return false;
          } else if (key === 'OR') {
            if (!(cond as Array<Record<string, unknown>>).some((c) => matchesWhere(row, c))) return false;
          } else if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
            const objCond = cond as Record<string, unknown>;
            if ('in' in objCond) {
              if (!(objCond.in as unknown[]).includes(row[key])) return false;
            } else if ('not' in objCond) {
              if (row[key] === objCond.not) return false;
            } else {
              const nested = row[key] as Record<string, unknown> | undefined;
              if (!nested || !matchesWhere(nested, objCond)) return false;
            }
          } else if (row[key] !== cond) {
            return false;
          }
        }
        return true;
      };

      const makeRoom = (overrides: Partial<MockRoom>): MockRoom => ({
        id: 'r',
        storeId: 's-1',
        deletedAt: null,
        leaseState: 'VACANT',
        isFrozen: false,
        treatCheckOut: false,
        treatBarter: false,
        treatSublease: false,
        salesmanMemberId: null,
        helperMemberId: null,
        butlerMemberId: null,
        roomButlerMemberId: null,
        housing: { salesmanMemberId: null, helperMemberId: null, butlerMemberId: null },
        ...overrides,
      });

      const rooms: MockRoom[] = [
        makeRoom({ id: 'storeB-salesman', storeId: 's-2', leaseState: 'LEASED', salesmanMemberId: 'm-1' }),
        makeRoom({ id: 'storeB-helper', storeId: 's-2', leaseState: 'LEASED', helperMemberId: 'm-1' }),
        makeRoom({ id: 'storeB-butler', storeId: 's-2', leaseState: 'VACANT', butlerMemberId: 'm-1' }),
        makeRoom({ id: 'storeB-roomButler', storeId: 's-2', leaseState: 'VACANT', roomButlerMemberId: 'm-1' }),
        makeRoom({
          id: 'storeB-housingButler',
          storeId: 's-2',
          leaseState: 'VACANT',
          housing: { salesmanMemberId: null, helperMemberId: null, butlerMemberId: 'm-1' },
        }),
        makeRoom({
          id: 'storeA-housingSalesman',
          storeId: 's-1',
          leaseState: 'VACANT',
          housing: { salesmanMemberId: 'm-1', helperMemberId: null, butlerMemberId: null },
        }),
        makeRoom({
          id: 'storeA-housingHelper',
          storeId: 's-1',
          leaseState: 'VACANT',
          housing: { salesmanMemberId: null, helperMemberId: 'm-1', butlerMemberId: null },
        }),
        makeRoom({
          id: 'storeA-housingButler',
          storeId: 's-1',
          leaseState: 'VACANT',
          housing: { salesmanMemberId: null, helperMemberId: null, butlerMemberId: 'm-1' },
        }),
        makeRoom({ id: 'storeA-roomButler', storeId: 's-1', leaseState: 'VACANT', roomButlerMemberId: 'm-1' }),
      ];

      // 1. STORE + all otherStore* = false excludes ALL Store B rooms even when assigned directly
      const storeClosedWhere = buildRoomDataScopeWhere({
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        isSuperManager: false,
        dataRange: 'STORE',
        visibleRangePolicy: basePolicy,
        fieldMaskingConfig: {},
        authCodes: [],
      });
      const matchedClosed = rooms.filter((r) => matchesWhere(r as unknown as Record<string, unknown>, storeClosedWhere)).map((r) => r.id);
      expect(matchedClosed.filter((id) => id.startsWith('storeB-'))).toEqual([]);

      // 2. STORE + otherStoreOneselfAlreadyRented = true includes Store B LEASED salesman/helper only
      const storeRentedWhere = buildRoomDataScopeWhere({
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        isSuperManager: false,
        dataRange: 'STORE',
        visibleRangePolicy: { ...basePolicy, otherStoreOneselfAlreadyRented: true },
        fieldMaskingConfig: {},
        authCodes: [],
      });
      const matchedRented = rooms.filter((r) => matchesWhere(r as unknown as Record<string, unknown>, storeRentedWhere)).map((r) => r.id);
      expect(matchedRented.filter((id) => id.startsWith('storeB-'))).toEqual(['storeB-salesman', 'storeB-helper']);

      // 3. SELF + viewRefineDataMode = 2 excludes same-store housing.salesman/helper & all Store B rooms
      const selfMode2Where = buildRoomDataScopeWhere({
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        isSuperManager: false,
        dataRange: 'SELF',
        visibleRangePolicy: { ...basePolicy, viewRefineDataMode: 2 },
        fieldMaskingConfig: {},
        authCodes: [],
      });
      const matchedSelfMode2 = rooms.filter((r) => matchesWhere(r as unknown as Record<string, unknown>, selfMode2Where)).map((r) => r.id);
      expect(matchedSelfMode2).toEqual(['storeA-housingButler']);

      // 4. CITY covering Store B includes Store B rooms
      const cityWhere = buildRoomDataScopeWhere({
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        cityStoreIds: ['s-1', 's-2'],
        isSuperManager: false,
        dataRange: 'CITY',
        visibleRangePolicy: basePolicy,
        fieldMaskingConfig: {},
        authCodes: [],
      });
      const matchedCity = rooms.filter((r) => matchesWhere(r as unknown as Record<string, unknown>, cityWhere)).map((r) => r.id);
      expect(matchedCity).toContain('storeB-butler');
      expect(matchedCity).toContain('storeB-salesman');
    });

    it('masks new QFT landlord/helper/salesman fields when unauthorized and exposes when allowed', () => {
      const ctxDenied = {
        memberId: 'm-1',
        storeId: 's-1',
        groupId: null,
        isSuperManager: false,
        dataRange: 'STORE' as const,
        visibleRangePolicy: basePolicy,
        fieldMaskingConfig: {},
        authCodes: ['whole_edit_housing_saleman', 'add_whole_burler', 'whole_tenant_update'],
      };
      const fpDenied = evaluateFieldPermissions(ctxDenied);
      expect(fpDenied.viewTenantsHelperName).toBe(false);
      expect(fpDenied.viewHousePhone).toBe(false);

      const projectedDenied = projectRoomWithFieldMasking(
        {
          id: 'r1',
          housingId: 'h1',
          storeId: 's1',
          businessType: 'WHOLE',
          houseCode: 'FY-001',
          roomNumber: '整套',
          leaseState: 'LEASED',
          isDirty: false,
          isConfiguring: false,
          isFrozen: false,
          treatCheckOut: false,
          treatSublease: false,
          treatBarter: false,
          pricingAmount: '3000.00',
          lowPriceAmount: null,
          ownerFloorPrice: '2200.00',
          vacantDays: 0,
          version: 1,
          salesmanMemberId: 'm-sales',
          helperMemberId: 'm-help',
          butlerMemberId: 'm-butler',
          roomButlerMemberId: 'm-rbutler',
          activeSalesmanName: '李业务',
          activeHelperName: '王协助',
          landlordName: '赵房东',
          landlordPhoneMasked: '13812345678',
          landlordBankAccountMasked: '6222021001112223334',
          landlordBankName: '招商银行',
        },
        ctxDenied,
      );
      expect(projectedDenied.activeHelperName).toBe('王**');
      expect(projectedDenied.landlordNameMasked).toBe('赵**');
      expect(projectedDenied.landlordBankName).toBeNull();
      expect(projectedDenied.availableActions).toContain('assign_butler');
      expect(projectedDenied.availableActions).toContain('batch_salesman');
      expect(projectedDenied.availableActions).toContain('edit_tenant');

      const actionsSuper = evaluateRoomAvailableActions({ leaseState: 'VACANT', isFrozen: false }, [], true);
      expect(actionsSuper).toContain('assign_butler');
      expect(actionsSuper).toContain('assign_room_butler');
    });
  });

  describe('M1 R2 Contract Schema Validation Parity', () => {
    const validUuid = '11111111-1111-4111-8111-111111111111';

    it('keeps BatchRoomPricingRequestSchema accepting signed deltas while rejecting negative monetary fields elsewhere', () => {
      expect(
        BatchRoomPricingRequestSchema.safeParse({
          roomIds: [validUuid],
          mode: 'DELTA_AMOUNT',
          value: '-100.00',
        }).success,
      ).toBe(true);

      expect(
        CreateAssetSchema.safeParse({
          assetName: '空调',
          categoryCode: 'APPLIANCE',
          unitPrice: '-10.00',
        }).success,
      ).toBe(false);

      expect(
        CreateGoodsWorkOrderSchema.safeParse({
          roomAddress: '101室',
          operationType: 'ADD_ITEM',
          channelSource: 'CENTRALIZED_PURCHASE',
          itemName: '床垫',
          unitPrice: '-50.00',
        }).success,
      ).toBe(false);

      expect(
        CreateDecorateReportSchema.safeParse({
          roomAddress: '101室',
          decorateTotalAmount: '-100.00',
        }).success,
      ).toBe(false);

      expect(
        ContractRentStageInputSchema.safeParse({
          payCount: 1,
          startDate: '2026-05-01',
          endDate: '2026-04-01',
          dueDate: '2026-05-01',
          stageAmount: '3000.00',
        }).success,
      ).toBe(false);
    });

    it('enforces CENTRALIZED LEASED_FROM_LANDLORD terms and date order across landlord, tenant, and decorate schemas', () => {
      expect(
        RegisterLandlordSchema.safeParse({
          storeId: validUuid,
          communityId: validUuid,
          businessType: 'CENTRALIZED',
          trustType: 'LEASED_FROM_LANDLORD',
          houseCode: 'JZ-001',
          landlordNature: 'PERSONAL',
        }).success,
      ).toBe(false);

      expect(
        RegisterLandlordSchema.safeParse({
          storeId: validUuid,
          communityId: validUuid,
          businessType: 'CENTRALIZED',
          trustType: 'SELF_OWNED',
          houseCode: 'JZ-002',
          landlordNature: 'PERSONAL',
        }).success,
      ).toBe(true);

      expect(
        RegisterLandlordSchema.safeParse({
          storeId: validUuid,
          communityId: validUuid,
          businessType: 'CENTRALIZED',
          trustType: 'LEASED_FROM_LANDLORD',
          houseCode: 'JZ-003',
          landlordNature: 'PERSONAL',
          landlordPhone: '13800001111',
          hostingStartTime: '2026-12-31',
          hostingEndTime: '2026-01-01',
          joePrice: '5000.00',
        }).success,
      ).toBe(false);

      expect(
        UpdateHousingLandlordSchema.safeParse({
          hostingStartTime: '2026-12-31',
          hostingEndTime: '2026-01-01',
          version: 1,
        }).success,
      ).toBe(false);

      expect(
        UpdateTenantSchema.safeParse({
          leaseStarttime: '2026-12-31',
          leaseEndtime: '2026-01-01',
          version: 1,
        }).success,
      ).toBe(false);

      expect(
        RegisterTenantSchema.safeParse({
          roomId: validUuid,
          housingId: validUuid,
          businessType: 'WHOLE',
          tenantNature: 'PERSONAL',
          name: '张三',
          phone: '13800001111',
          leaseStarttime: '2026-01-01',
          leaseEndtime: '2026-12-31',
          leasePrice: '-1.00',
          depositMoney: '3000.00',
        }).success,
      ).toBe(false);

      expect(
        CreateDecorateReportSchema.safeParse({
          roomAddress: '101室',
          startDate: '2026-10-20',
          endDate: '2026-10-01',
        }).success,
      ).toBe(false);

      expect(
        UpdateDecorateReportSchema.safeParse({
          startDate: '2026-10-20',
          endDate: '2026-10-01',
        }).success,
      ).toBe(false);
    });

    it('accepts freeRentType=3 irregularFreeRentList ({startDate, endDate, freeRentDays}) and rejects invalid items', () => {
      const validBase = {
        storeId: validUuid,
        communityId: validUuid,
        businessType: 'WHOLE' as const,
        trustType: 'LEASED_FROM_LANDLORD' as const,
        houseCode: 'FY-FREE3-001',
        doorNumber: '301室',
        landlordNature: 'PERSONAL' as const,
        landlordPhone: '13800001111',
        hostingStartTime: '2026-01-01',
        hostingEndTime: '2026-12-31',
        joePrice: '3000.00',
        freeRentType: 3 as const,
      };

      expect(
        RegisterLandlordSchema.safeParse({
          ...validBase,
          irregularFreeRentList: [{ startDate: '2026-01-01', endDate: '2026-03-31', freeRentDays: 10 }],
        }).success,
      ).toBe(true);

      expect(
        RegisterLandlordSchema.safeParse({
          ...validBase,
          irregularFreeRentList: [{ startDate: '2026-03-31', endDate: '2026-01-01', freeRentDays: 10 }],
        }).success,
      ).toBe(false);

      expect(
        RegisterLandlordSchema.safeParse({
          ...validBase,
          irregularFreeRentList: [{ startDate: '2026-01-01', endDate: '2026-03-31', freeRentDays: -1 }],
        }).success,
      ).toBe(false);

      expect(
        IrregularFreeRentItemSchema.safeParse({
          startDate: '2026-01-01',
          endDate: '2026-03-31',
          freeRentDays: 0,
        }).success,
      ).toBe(true);
    });
  });
});

describe('legacy net payable inverse', () => {
  const annualTerms = {
    hostingStartTime: '2026-01-01',
    hostingEndTime: '2028-06-30',
    depositMoney: '0.00',
    extendType: 5 as const,
    extendRepairAmount: '500.00',
    freeRentType: 4 as const,
    externalPreFreeRentDays: 200,
  };
  const annualStages = [
    { payCount: 1, startDate: '2026-01-01', endDate: '2027-06-30', dueDate: '2026-01-01', stageAmount: '9500.00' },
    { payCount: 2, startDate: '2027-07-01', endDate: '2028-06-30', dueDate: '2027-07-01', stageAmount: '9500.00' },
  ];

  it('round-trips irregular nets with pre-free annual repair back to the original gross rents', () => {
    const preview = previewLandlordPayableBills({
      trustType: 'LEASED_FROM_LANDLORD',
      joePrice: '3000.00',
      paymentMethod: -1,
      ...annualTerms,
      irregularPayList: annualStages,
    });
    expect(preview.stages.map((stage) => stage.netPayableOrReceivable)).toEqual(['9000.00', '8500.00']);
    const adjustments = landlordPayableStageAdjustments(annualStages, annualTerms);
    const recovered = preview.stages.map((stage, idx) =>
      grossRentFromLegacyNetPayable({
        netPayableOrReceivable: stage.netPayableOrReceivable,
        depositAmount: adjustments[idx]!.depositAmount,
        repairDeduction: adjustments[idx]!.repairDeduction,
        otherFeeAdd: adjustments[idx]!.otherFeeAdd,
        otherFeeDeduct: adjustments[idx]!.otherFeeDeduct,
      }),
    );
    expect(recovered).toEqual(['9500.00', '9500.00']);
    const replay = previewLandlordPayableBills({
      trustType: 'LEASED_FROM_LANDLORD',
      joePrice: '3000.00',
      paymentMethod: -1,
      ...annualTerms,
      irregularPayList: annualStages.map((stage, idx) => ({ ...stage, stageAmount: recovered[idx]! })),
    });
    expect(replay.stages.map((stage) => stage.netPayableOrReceivable)).toEqual(['9000.00', '8500.00']);
  });

  it('does not treat a gross stage equal to the bill as a legacy net when a deduction cancels the deposit', () => {
    const stages = [
      { payCount: 1, startDate: '2027-01-01', endDate: '2027-03-31', stageAmount: '9000.00' },
    ];
    const terms = {
      hostingStartTime: '2027-01-01',
      hostingEndTime: '2027-03-31',
      depositMoney: '3000.00',
      withdraw: [{ costName: '首期扣款', costMethod: 1, costMoney: '3000.00' }],
    };
    const displayed = displayLandlordRentStageAmounts({
      stages,
      billNetByPayCount: new Map([[1, '9000.00']]),
      terms,
    });
    expect(displayed).toEqual(['9000.00']);
    const legacyNet = displayLandlordRentStageAmounts({
      stages: [{ payCount: 1, startDate: '2027-01-01', endDate: '2027-06-30', stageAmount: '11500.00' }],
      billNetByPayCount: new Map([[1, '11500.00']]),
      terms: {
        hostingStartTime: '2027-01-01',
        hostingEndTime: '2027-06-30',
        depositMoney: '3000.00',
        extendType: 3,
        extendRepairAmount: '500.00',
      },
    });
    expect(legacyNet).toEqual(['9000.00']);
    const marked = displayLandlordRentStageAmounts({
      rentStageAmountKind: LANDLORD_RENT_STAGE_AMOUNT_KIND_GROSS,
      stages: [{ ...stages[0]!, stageAmount: '11500.00' }],
      billNetByPayCount: new Map([[1, '11500.00']]),
      terms: {
        hostingStartTime: '2027-01-01',
        hostingEndTime: '2027-03-31',
        depositMoney: '3000.00',
        extendType: 3,
        extendRepairAmount: '500.00',
      },
    });
    expect(marked).toEqual(['11500.00']);
  });

  it('parses numeric-string costMethod the same way as a number', () => {
    const base = {
      trustType: 'LEASED_FROM_LANDLORD' as const,
      hostingStartTime: '2027-01-01',
      hostingEndTime: '2027-12-31',
      joePrice: '3000.00',
      depositMoney: '3000.00',
      paymentMethod: -1 as const,
      irregularPayList: [
        { payCount: 1, startDate: '2027-01-01', endDate: '2027-06-30', dueDate: '2027-01-01', stageAmount: '9000.00' },
        { payCount: 2, startDate: '2027-07-01', endDate: '2027-12-31', dueDate: '2027-07-01', stageAmount: '9000.00' },
      ],
    };
    const numeric = previewLandlordPayableBills({
      ...base,
      withdraw: [{ costName: '首期扣款', costMethod: 1, costMoney: '200.00' }],
    });
    const textual = previewLandlordPayableBills({
      ...base,
      withdraw: [{ costName: '首期扣款', costMethod: '1' as unknown as number, costMoney: '200.00' }],
    });
    expect(numeric.stages[0]?.otherFeeDeduct).toBe('200.00');
    expect(textual.stages.map((stage) => stage.netPayableOrReceivable)).toEqual(
      numeric.stages.map((stage) => stage.netPayableOrReceivable),
    );
    expect(textual.stages[0]?.netPayableOrReceivable).toBe('11800.00');
  });
});
