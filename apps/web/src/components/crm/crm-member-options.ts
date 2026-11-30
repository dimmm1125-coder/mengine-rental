import { flattenOrgTree, type OrgTreeNode } from '@/components/property/property-labels';

export interface CrmMemberOption {
  id: string;
  displayName: string;
  positionName?: string;
}

/**
 * 业务员下拉 / 录入候选只从 org/tree 的成员节点取数。
 * org/tree 不要求 SYSTEM_ORG_MANAGE，店长与业务员有客源权限也能读到；
 * 当前员工不在树里时补上其显示名，避免「请选择」或本人选项缺失。
 */
export function buildCrmMemberOptions(
  tree: OrgTreeNode[] | undefined,
  currentMember?: { id?: string | null; displayName?: string | null },
): CrmMemberOption[] {
  const options: CrmMemberOption[] = flattenOrgTree(tree).members.map((member) => ({
    id: member.id,
    displayName: member.displayName,
    positionName: member.roleName || undefined,
  }));
  if (
    currentMember?.id &&
    currentMember.displayName &&
    !options.some((member) => member.id === currentMember.id)
  ) {
    options.push({ id: currentMember.id, displayName: currentMember.displayName });
  }
  return options;
}