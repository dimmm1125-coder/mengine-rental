import { contactNameUpdateError, phoneWriteError } from './masked-placeholder';
import {
  findForbiddenReserveCustomerStorageFields,
  normalizeReserveCustomerStorageCompareValue,
} from './reserve-customer-display';
import type { CreateReserveCustomerRequest, UpdateReserveCustomerRequest } from './schemas-reserve-customer';

/** 与 schema 必填校验同一口径：去零宽字符并 trim 后为空即视为纯空白。 */
function isBlankReserveCustomerRequiredValue(value: string | null | undefined): boolean {
  return typeof value === 'string' && normalizeReserveCustomerStorageCompareValue(value) === '';
}

export function reserveCustomerSurnameUpdateError(value: string): string | undefined {
  return contactNameUpdateError(value, '客户姓名');
}

/** 合约兼容历史电话的原串和空格分隔格式，服务层依据旧记录决定是否允许保留或迁移。 */
export function reserveCustomerPhoneUpdateError(value: string): string | undefined {
  const legacyValue = value.trim();
  const normalized = normalizeReserveCustomerStorageCompareValue(legacyValue);
  const validationValue = normalized !== legacyValue && !/\p{White_Space}/u.test(value.replaceAll(' ', ''))
    ? normalized
    : value;
  return phoneWriteError(value, validationValue.replace(/(?<=\S) +(?=\S)/gu, ''));
}

/** 与 crm.service 一致的录入字段占位校验（service 层单测入口，N21）。 */
export function reserveCustomerCreateHasForbiddenStorage(input: CreateReserveCustomerRequest): boolean {
  const qft = 'rentScope' in input || ('demandKind' in input && input.demandKind === 'BUY') ? input : null;
  const legacy = qft ? null : input;
  const qftBuy = qft && 'buyHouseType' in qft ? qft : null;
  /** 求购其他必填字段不得只有空白字符（schema 已拦截，服务层单元测试入口保持一致）。 */
  const blankBuyRequired =
    qftBuy != null &&
    [qftBuy.seekRentAddress, qftBuy.sourceChannelCode, qftBuy.buyHouseType].some(
      isBlankReserveCustomerRequiredValue,
    );
  return (
    isBlankReserveCustomerRequiredValue(input.clientSurname) ||
    phoneWriteError(input.phone) !== undefined ||
    blankBuyRequired ||
    findForbiddenReserveCustomerStorageFields([
      { path: 'purposeCode', value: input.purposeCode },
      { path: 'sourceChannelCode', value: input.sourceChannelCode },
      { path: 'seekRentAddress', value: input.seekRentAddress },
      { path: 'layoutRooms', value: qft?.layoutRooms },
      { path: 'buyHouseType', value: qft && 'buyHouseType' in qft ? qft.buyHouseType : undefined },
      { path: 'paymentMethod', value: qft && 'paymentMethod' in qft ? qft.paymentMethod : undefined },
      { path: 'decorationDemand', value: qft?.decorationDemand },
      { path: 'demandTypeCode', value: legacy && 'demandTypeCode' in legacy ? legacy.demandTypeCode : undefined },
      { path: 'dataSource', value: qft && 'dataSource' in qft ? qft.dataSource : undefined },
    ]).length > 0
  );
}

/** 与 crm.service 一致的编辑字段占位校验（service 层单测入口，N21）。 */
export function reserveCustomerUpdateHasForbiddenStorage(input: UpdateReserveCustomerRequest): boolean {
  return (
    (input.phone !== undefined && reserveCustomerPhoneUpdateError(input.phone) !== undefined) ||
    findForbiddenReserveCustomerStorageFields([
      { path: 'purposeCode', value: input.purposeCode },
      { path: 'sourceChannelCode', value: input.sourceChannelCode },
      { path: 'layoutRooms', value: input.layoutRooms ?? undefined },
      { path: 'buyHouseType', value: input.buyHouseType ?? undefined },
      { path: 'paymentMethod', value: input.paymentMethod ?? undefined },
      { path: 'decorationDemand', value: input.decorationDemand ?? undefined },
      { path: 'dataSource', value: input.dataSource },
      { path: 'seekRentAddress', value: input.seekRentAddress },
    ]).length > 0
  );
}

/** 与 crm.service 一致：非集中行不得改为集中（N21 / MF11）。 */
export function reserveCustomerUpdateForbidsCentralizedTransition(
  input: UpdateReserveCustomerRequest,
  existingBusinessType: string | null,
): boolean {
  const wantsCentralized =
    input.businessType === 'CENTRALIZED' || input.rentScope === 'CENTRALIZED';
  return wantsCentralized && existingBusinessType !== 'CENTRALIZED';
}
