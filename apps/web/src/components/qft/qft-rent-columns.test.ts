import { describe, expect, it } from 'vitest';
import {
  QFT_SPEC_VISIBLE_LABELS,
  resolveQftRentColumns,
  sortQftRentColumnsForSettings,
} from './qft-rent-columns';

const EXPECTED_OPTION_LABELS = {
  WHOLE: [
    '房源编号', '店面', '区域', '物业地址', '门牌号', '户型', '建筑面积', '收房价格',
    '租客姓名', '联系电话', '特色标签', '出房价格', '押金', '开始时间', '到期时间',
    '租赁期限', '赠送天数', '累计租期', '缴费方式', '合同性质', '智能设备', '业务人员',
    '底价', '定价', '定金', '房源推广', '空置期', '审核', '核验状态',
  ],
  JOINT: [
    '房源编号', '区域', '店面', '物业地址', '门牌号', '房间号', '卫生间', '阳台', '空调',
    '房型', '套内面积', '租客姓名', '联系电话', '特色标签', '性别', '年龄', '出房价格',
    '押金', '开始时间', '结束时间', '赠送天数', '租赁期限', '累计租期', '缴费方式',
    '合同性质', '业务人员', '智能设备', '底价', '定价', '定金', '房源推广', '空置期',
    '审核', '核验状态',
  ],
  CENTRALIZED: [
    '店面', '区域', '物业地址', '门牌号', '建筑面积', '户型', '租客姓名', '特色标签',
    '出房价格', '押金', '开始时间', '到期时间', '赠送天数', '租赁期限', '累计租期',
    '缴费方式', '合同性质', '业务员', '智能设备', '底价', '定价', '定金', '房源推广',
    '朝向', '空置期', '装修状态', '宽带', '审核', '核验状态',
  ],
} as const;

describe('qft-rent-columns', () => {
  it.each([
    ['WHOLE', 'WHOLE'],
    ['JOINT', 'JOINT'],
    ['CENTRALIZED', 'CENTRALIZED'],
  ] as const)('默认可见列与规格一致：%s', (biz, key) => {
    const cols = resolveQftRentColumns(biz);
    const visibleLabels = cols.filter((c) => c.visible).map((c) => c.label).sort();
    expect(visibleLabels).toEqual([...QFT_SPEC_VISIBLE_LABELS[key]].sort());
  });

  it.each(['WHOLE', 'JOINT', 'CENTRALIZED'] as const)(
    '列设置可选列顺序逐项对齐 batch-A：%s',
    (biz) => {
      const sorted = sortQftRentColumnsForSettings(resolveQftRentColumns(biz), biz);
      expect(sorted.map((col) => col.label).slice(0, EXPECTED_OPTION_LABELS[biz].length)).toEqual([
        ...EXPECTED_OPTION_LABELS[biz],
      ]);
    },
  );

  it('集中列表保留委托模式为可选列', () => {
    const cols = resolveQftRentColumns('CENTRALIZED');
    const entrust = cols.find((c) => c.key === 'entrustMode');
    expect(entrust).toBeTruthy();
    expect(entrust?.visible).toBe(false);
  });
});