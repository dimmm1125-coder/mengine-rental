import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCrmMemberOptions } from './crm-member-options';
import type { OrgTreeNode } from '@/components/property/property-labels';

const STORE_ID = '11111111-0002-4000-8000-000000000001';
const MEMBER_A = '11111111-0004-4000-8000-000000000001';
const MEMBER_B = '11111111-0004-4000-8000-000000000002';

const ORG_TREE: OrgTreeNode[] = [
  {
    nodeType: 'CITY',
    id: '11111111-0001-4000-8000-000000000001',
    label: '测试-勿用 上海',
    children: [
      {
        nodeType: 'STORE',
        id: STORE_ID,
        label: '测试-勿用 示例门店A',
        children: [
          {
            nodeType: 'GROUP',
            id: '11111111-0003-4000-8000-000000000001',
            label: '测试-勿用 一组',
            children: [{ nodeType: 'MEMBER', id: MEMBER_A, label: '测试-勿用 张三 (店长)' }],
          },
          { nodeType: 'MEMBER', id: MEMBER_B, label: '测试-勿用 李四 (业务员)' },
        ],
      },
    ],
  },
];

describe('客源业务员候选项改走 org/tree（第 9 批复审 8）', () => {
  it('无 SYSTEM_ORG_MANAGE 的客源岗位也能从 org/tree 拿到成员与显示名', () => {
    expect(buildCrmMemberOptions(ORG_TREE)).toEqual([
      { id: MEMBER_A, displayName: '测试-勿用 张三', positionName: '店长', storeId: STORE_ID, storeName: '测试-勿用 示例门店A' },
      { id: MEMBER_B, displayName: '测试-勿用 李四', positionName: '业务员', storeId: STORE_ID, storeName: '测试-勿用 示例门店A' },
    ]);
  });

  it('当前员工不在树里时保留其显示名，已有成员不重复追加', () => {
    const current = { id: '11111111-0004-4000-8000-000000000099', displayName: '测试-勿用 当前员工' };
    expect(buildCrmMemberOptions(ORG_TREE, current)).toEqual([
      { id: MEMBER_A, displayName: '测试-勿用 张三', positionName: '店长', storeId: STORE_ID, storeName: '测试-勿用 示例门店A' },
      { id: MEMBER_B, displayName: '测试-勿用 李四', positionName: '业务员', storeId: STORE_ID, storeName: '测试-勿用 示例门店A' },
      { id: current.id, displayName: current.displayName },
    ]);
    expect(buildCrmMemberOptions(ORG_TREE, { id: MEMBER_A, displayName: '测试-勿用 张三' })).toHaveLength(2);
  });

  it('CRM 页面成员数据源固定 org/tree，不再请求 org/members', () => {
    const pageSource = readFileSync(path.join(__dirname, '../../app/crm/page.tsx'), 'utf8');
    expect(pageSource).toContain("'/api/v1/org/tree'");
    expect(pageSource).toContain('buildCrmMemberOptions');
    expect(pageSource.includes('/api/v1/org/members')).toBe(false);
  });
});