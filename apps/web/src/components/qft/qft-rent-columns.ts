export type QftRentColumnKey = string;

export interface QftRentColumnDef {
  key: QftRentColumnKey;
  label: string;
  visible: boolean;
}

/** 整租列表列（规格 §1） */
export const QFT_WHOLE_COLUMNS: QftRentColumnDef[] = [
  { key: 'storeName', label: '店面', visible: true },
  { key: 'propertyAddress', label: '物业地址', visible: true },
  { key: 'doorNumber', label: '门牌号', visible: true },
  { key: 'huxing', label: '户型', visible: true },
  { key: 'totalAreaSqm', label: '建筑面积', visible: true },
  { key: 'activeTenantNameMasked', label: '租客姓名', visible: true },
  { key: 'houseTags', label: '特色标签', visible: true },
  { key: 'leaseTerm', label: '租赁期限', visible: true },
  { key: 'salesmanName', label: '业务人员', visible: true },
  { key: 'earnestAmount', label: '定金', visible: true },
  { key: 'vacantDays', label: '空置期', visible: true },
  { key: 'entrustMode', label: '委托模式', visible: false },
  { key: 'helperName', label: '协助人员', visible: false },
  { key: 'roomButlerName', label: '出房管家', visible: false },
  { key: 'butlerName', label: '房源管家', visible: false },
  { key: 'houseCode', label: '房源编号', visible: false },
  { key: 'areaName', label: '区域', visible: false },
  { key: 'ownerFloorPrice', label: '收房价格', visible: false },
  { key: 'activeTenantPhoneMasked', label: '联系电话', visible: false },
  { key: 'activeLeasePrice', label: '出房价格', visible: false },
  { key: 'activeContractDeposit', label: '押金', visible: false },
  { key: 'activeContractStart', label: '开始时间', visible: false },
  { key: 'activeContractEnd', label: '到期时间', visible: false },
  { key: 'activeGiveDays', label: '赠送天数', visible: false },
  { key: 'totalRentDays', label: '累计租期', visible: false },
  { key: 'activePaymentMethod', label: '缴费方式', visible: false },
  { key: 'activeContractNature', label: '合同性质', visible: false },
  { key: 'smartDevices', label: '智能设备', visible: false },
  { key: 'lowPriceAmount', label: '底价', visible: false },
  { key: 'pricingAmount', label: '定价', visible: false },
  { key: 'wegArrearsDays', label: '水电欠费', visible: false },
  { key: 'auditStatus', label: '审核', visible: false },
  { key: 'verifyStatus', label: '核验状态', visible: false },
];

/** 合租列表列（规格 §2） */
export const QFT_JOINT_COLUMNS: QftRentColumnDef[] = [
  { key: 'storeName', label: '店面', visible: true },
  { key: 'doorNumber', label: '门牌号', visible: true },
  { key: 'roomNumber', label: '房间号', visible: true },
  { key: 'hasPrivateBath', label: '卫生间', visible: true },
  { key: 'hasBalcony', label: '阳台', visible: true },
  { key: 'roomTypeName', label: '房型', visible: true },
  { key: 'insideAreaSqm', label: '套内面积', visible: true },
  { key: 'activeTenantNameMasked', label: '租客姓名', visible: true },
  { key: 'houseTags', label: '特色标签', visible: true },
  { key: 'leaseTerm', label: '租赁期限', visible: true },
  { key: 'salesmanName', label: '业务人员', visible: true },
  { key: 'earnestAmount', label: '定金', visible: true },
  { key: 'vacantDays', label: '空置期', visible: true },
  { key: 'entrustMode', label: '委托模式', visible: false },
  { key: 'publicImages', label: '公区图片', visible: false },
  { key: 'helperName', label: '协助人员', visible: false },
  { key: 'roomButlerName', label: '出房管家', visible: false },
  { key: 'butlerName', label: '房源管家', visible: false },
  { key: 'houseCode', label: '房源编号', visible: false },
  { key: 'areaName', label: '区域', visible: false },
  { key: 'propertyAddress', label: '物业地址', visible: false },
  { key: 'hasAirConditioner', label: '空调', visible: false },
  { key: 'activeTenantPhoneMasked', label: '联系电话', visible: false },
  { key: 'activeLeasePrice', label: '出房价格', visible: false },
  { key: 'activeContractDeposit', label: '押金', visible: false },
  { key: 'activeContractStart', label: '开始时间', visible: false },
  { key: 'activeContractEnd', label: '结束时间', visible: false },
  { key: 'activeGiveDays', label: '赠送天数', visible: false },
  { key: 'totalRentDays', label: '累计租期', visible: false },
  { key: 'activePaymentMethod', label: '缴费方式', visible: false },
  { key: 'activeContractNature', label: '合同性质', visible: false },
  { key: 'smartDevices', label: '智能设备', visible: false },
  { key: 'lowPriceAmount', label: '底价', visible: false },
  { key: 'pricingAmount', label: '定价', visible: false },
  { key: 'ownerFloorPrice', label: '收房底价', visible: false },
  { key: 'wegArrearsDays', label: '水电欠费', visible: false },
  { key: 'auditStatus', label: '审核', visible: false },
  { key: 'verifyStatus', label: '核验状态', visible: false },
  { key: 'flags', label: '房态标记', visible: false },
];

/** 集中列表列（规格 §3.1） */
export const QFT_CENTRALIZED_COLUMNS: QftRentColumnDef[] = [
  { key: 'storeName', label: '店面', visible: true },
  { key: 'propertyAddress', label: '物业地址', visible: true },
  { key: 'doorNumber', label: '门牌号', visible: true },
  { key: 'huxing', label: '户型', visible: true },
  { key: 'activeTenantNameMasked', label: '租客姓名', visible: true },
  { key: 'houseTags', label: '特色标签', visible: true },
  { key: 'leaseTerm', label: '租赁期限', visible: true },
  { key: 'earnestAmount', label: '定金', visible: true },
  { key: 'vacantDays', label: '空置期', visible: true },
  { key: 'salesmanName', label: '业务人员', visible: true },
  { key: 'helperName', label: '协助人员', visible: false },
  { key: 'roomButlerName', label: '出房管家', visible: false },
  { key: 'butlerName', label: '房源管家', visible: false },
  { key: 'houseCode', label: '房源编号', visible: false },
  { key: 'areaName', label: '区域', visible: false },
  { key: 'totalAreaSqm', label: '建筑面积', visible: false },
  { key: 'activeTenantPhoneMasked', label: '联系电话', visible: false },
  { key: 'activeLeasePrice', label: '出房价格', visible: false },
  { key: 'activeContractDeposit', label: '押金', visible: false },
  { key: 'activeContractStart', label: '开始时间', visible: false },
  { key: 'activeContractEnd', label: '到期时间', visible: false },
  { key: 'pricingAmount', label: '定价', visible: false },
  { key: 'verifyStatus', label: '核验状态', visible: false },
  { key: 'flags', label: '房态标记', visible: false },
];

export function resolveQftRentColumns(businessType: 'WHOLE' | 'JOINT' | 'CENTRALIZED'): QftRentColumnDef[] {
  if (businessType === 'WHOLE') return QFT_WHOLE_COLUMNS;
  if (businessType === 'CENTRALIZED') return QFT_CENTRALIZED_COLUMNS;
  return QFT_JOINT_COLUMNS;
}

/** 规格要求的默认可见列标签（用于单测与文档对照） */
export const QFT_SPEC_VISIBLE_LABELS: Record<'WHOLE' | 'JOINT' | 'CENTRALIZED', string[]> = {
  WHOLE: ['店面', '物业地址', '门牌号', '户型', '建筑面积', '租客姓名', '特色标签', '租赁期限', '业务人员', '定金', '空置期'],
  JOINT: ['店面', '门牌号', '房间号', '卫生间', '阳台', '房型', '套内面积', '租客姓名', '特色标签', '租赁期限', '业务人员', '定金', '空置期'],
  CENTRALIZED: ['店面', '物业地址', '门牌号', '户型', '租客姓名', '特色标签', '租赁期限', '定金', '空置期', '业务人员'],
};