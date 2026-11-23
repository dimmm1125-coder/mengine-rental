'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';

export interface OrgTreeNode {
  nodeType: 'CITY' | 'STORE' | 'GROUP' | 'MEMBER' | string;
  id: string;
  label: string;
  children: OrgTreeNode[];
}

export type SelectedOrgNode = {
  id: string;
  nodeType: string;
  label: string;
} | null;

export type StoreMetaMap = Record<
  string,
  {
    isHeadquarters?: boolean;
    totalRooms?: number;
    vacantRooms?: number;
  }
>;

interface OrgArchitectureTreeProps {
  nodes?: OrgTreeNode[];
  selectedNode: SelectedOrgNode;
  onSelect: (node: SelectedOrgNode) => void;
  storeMetaById?: StoreMetaMap;
  loading?: boolean;
}

interface TreeMetrics {
  cities: number;
  stores: number;
  groups: number;
  members: number;
}

function countTreeMetrics(nodes: OrgTreeNode[]): TreeMetrics {
  const acc: TreeMetrics = { cities: 0, stores: 0, groups: 0, members: 0 };
  const visit = (list: OrgTreeNode[]) => {
    for (const n of list) {
      if (n.nodeType === 'CITY') acc.cities += 1;
      else if (n.nodeType === 'STORE') acc.stores += 1;
      else if (n.nodeType === 'GROUP') acc.groups += 1;
      else if (n.nodeType === 'MEMBER') acc.members += 1;
      if (n.children?.length) visit(n.children);
    }
  };
  visit(nodes);
  return acc;
}

function collectCollapsibleIds(nodes: OrgTreeNode[]): string[] {
  const ids: string[] = [];
  const visit = (list: OrgTreeNode[]) => {
    for (const n of list) {
      if (n.nodeType !== 'MEMBER' && n.children?.length > 0) {
        ids.push(n.id);
        visit(n.children);
      }
    }
  };
  visit(nodes);
  return ids;
}

function filterTreeNodes(nodes: OrgTreeNode[], keyword: string): OrgTreeNode[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return nodes;
  const result: OrgTreeNode[] = [];
  for (const n of nodes) {
    const selfMatched = n.label.toLowerCase().includes(q);
    if (selfMatched) {
      result.push(n);
      continue;
    }
    const filteredChildren = n.children?.length ? filterTreeNodes(n.children, q) : [];
    if (filteredChildren.length > 0) {
      result.push({ ...n, children: filteredChildren });
    }
  }
  return result;
}

function parseMemberLabel(raw: string): { name: string; role: string } {
  const match = raw.match(/^(.+?)\s*\((.+)\)$/);
  if (!match) return { name: raw, role: '' };
  return { name: match[1].trim(), role: match[2].trim() };
}

export function OrgArchitectureTree({
  nodes,
  selectedNode,
  onSelect,
  storeMetaById,
  loading,
}: OrgArchitectureTreeProps) {
  const [keyword, setKeyword] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const safeNodes = useMemo(() => nodes ?? [], [nodes]);
  const metrics = useMemo(() => countTreeMetrics(safeNodes), [safeNodes]);
  const collapsibleIds = useMemo(() => collectCollapsibleIds(safeNodes), [safeNodes]);
  const filteredNodes = useMemo(() => filterTreeNodes(safeNodes, keyword), [safeNodes, keyword]);

  const hasKeyword = keyword.trim().length > 0;
  const allCollapsed =
    collapsibleIds.length > 0 && collapsibleIds.every((id) => collapsedIds.has(id));

  const toggleExpandAll = () => {
    if (allCollapsed) {
      setCollapsedIds(new Set());
    } else {
      setCollapsedIds(new Set(collapsibleIds));
    }
  };

  const toggleNodeCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (node: OrgTreeNode, depth: number): React.ReactNode => {
    const children = node.children ?? [];
    const hasChildren = children.length > 0 && node.nodeType !== 'MEMBER';
    const isExpanded = hasKeyword || !collapsedIds.has(node.id);
    const isSelected = selectedNode?.id === node.id && selectedNode?.nodeType === node.nodeType;
    const subMetrics = countTreeMetrics(children);
    const storeMeta = node.nodeType === 'STORE' ? storeMetaById?.[node.id] : undefined;
    const memberInfo = node.nodeType === 'MEMBER' ? parseMemberLabel(node.label) : null;
    const isAdminRole = Boolean(memberInfo?.role.includes('超级管理员'));

    return (
      <div key={`${node.nodeType}:${node.id}`} className={depth > 0 ? 'relative' : undefined}>
        {depth > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-3 top-[17px] h-px w-3 bg-[#e3eaf3]"
          />
        )}

        <div
          role="button"
          tabIndex={0}
          onClick={() =>
            onSelect(
              isSelected
                ? null
                : { id: node.id, nodeType: node.nodeType, label: node.label },
            )
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(
                isSelected
                  ? null
                  : { id: node.id, nodeType: node.nodeType, label: node.label },
              );
            }
          }}
          className={`group flex min-h-[34px] cursor-pointer items-center justify-between gap-2 rounded-[9px] px-2 py-1.5 transition ${
            isSelected
              ? 'bg-[#edf3ff] ring-1 ring-[#245ce5]/30'
              : 'hover:bg-[#f5f8fc]'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {hasChildren ? (
              <button
                type="button"
                aria-label={isExpanded ? `收起 ${node.label}` : `展开 ${node.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleNodeCollapse(node.id);
                }}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-[#7a8699] hover:bg-white hover:text-[#191b2e]"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
                {node.nodeType !== 'MEMBER' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#cbd5e1]" />
                )}
              </span>
            )}

            {node.nodeType === 'CITY' && (
              <>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] bg-[#eef4ff] text-[#3b66d4]">
                  <MapPin className="h-3.5 w-3.5" />
                </span>
                <span className="truncate text-[13px] font-semibold text-[#191b2e]">
                  {node.label}
                </span>
              </>
            )}

            {node.nodeType === 'STORE' && (
              <>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] bg-[#e8f0ff] text-[#245ce5]">
                  <Building2 className="h-3.5 w-3.5" />
                </span>
                <span className="truncate text-[13px] font-medium text-[#191b2e]">
                  {node.label}
                </span>
                {storeMeta?.isHeadquarters && (
                  <span className="shrink-0 rounded border border-[#bfd3ff] bg-[#eef4ff] px-1.5 py-0.5 text-[10px] font-medium text-[#185bb1]">
                    总部
                  </span>
                )}
              </>
            )}

            {node.nodeType === 'GROUP' && (
              <>
                <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-[6px] bg-[#eaf7f2] text-[#1d7a5f]">
                  <Users className="h-3.5 w-3.5" />
                </span>
                <span className="truncate text-[12.5px] font-medium text-[#27314a]">
                  {node.label}
                </span>
              </>
            )}

            {node.nodeType === 'MEMBER' && memberInfo && (
              <>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#eef2fb] text-[11px] font-semibold text-[#245ce5]">
                  {memberInfo.name.slice(0, 1)}
                </span>
                <span className="truncate text-[12.5px] font-medium text-[#191b2e]">
                  {memberInfo.name}
                </span>
              </>
            )}
          </div>

          <div className="shrink-0">
            {node.nodeType === 'CITY' && (
              <span
                className={`text-[11px] tabular-nums ${
                  subMetrics.stores === 0 ? 'text-[#9aa5b5]' : 'text-[#647189]'
                }`}
              >
                {subMetrics.stores === 0
                  ? '暂无门店'
                  : `${subMetrics.stores} 门店 · ${subMetrics.members} 人`}
              </span>
            )}

            {node.nodeType === 'STORE' && (
              <span className="text-[11px] text-[#647189] tabular-nums">
                {subMetrics.groups} 分组 · {subMetrics.members} 人
              </span>
            )}

            {node.nodeType === 'GROUP' && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] tabular-nums ${
                  subMetrics.members === 0
                    ? 'bg-[#f4f6f9] text-[#9aa5b5]'
                    : 'bg-[#f0f5fc] font-medium text-[#4a5d79]'
                }`}
              >
                {subMetrics.members} 人
              </span>
            )}

            {node.nodeType === 'MEMBER' && memberInfo?.role && (
              <span
                title={memberInfo.role}
                className={`inline-block max-w-[170px] truncate rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                  isAdminRole
                    ? 'border-[#c8daff] bg-[#f2f6ff] text-[#1d4ed8]'
                    : 'border-[#e2e8f0] bg-[#f8fafc] text-[#526077]'
                }`}
              >
                {memberInfo.role}
              </span>
            )}
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="ml-4 mt-0.5 space-y-0.5 border-l border-[#e3eaf3] pl-3">
            {children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mw-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#eef2f7] pb-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#191b2e]">组织架构</h3>
          <p className="mt-0.5 text-[11px] text-[#7a8699]">
            点击城市、门店或分组可联动筛选右侧员工列表
          </p>
        </div>
        {nodes && (
          <span className="rounded-full border border-[#e3eaf3] bg-[#f4f7fb] px-2.5 py-1 text-[11px] font-medium text-[#526077] tabular-nums">
            {metrics.cities} 城市 · {metrics.stores} 门店 · {metrics.groups} 分组 ·{' '}
            {metrics.members} 人
          </span>
        )}
      </div>

      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b8fa3]" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索城市 / 门店 / 分组 / 员工"
            className="h-[32px] w-full rounded-[8px] border border-[#dce4ec] bg-[#fafcff] pl-8 pr-7 text-[12px] text-[#191b2e] placeholder:text-[#9aa5b5] focus:border-[#245ce5] focus:bg-white focus:outline-none"
          />
          {hasKeyword && (
            <button
              type="button"
              aria-label="清空组织搜索"
              onClick={() => setKeyword('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8b8fa3] hover:text-[#191b2e]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={toggleExpandAll}
          disabled={hasKeyword || collapsibleIds.length === 0}
          className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-[8px] border border-[#dce4ec] bg-white px-2.5 text-[11.5px] font-medium text-[#526077] transition hover:border-[#c7d3e3] hover:text-[#191b2e] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {allCollapsed ? (
            <>
              <ChevronsUpDown className="h-3.5 w-3.5" />
              全部展开
            </>
          ) : (
            <>
              <ChevronsDownUp className="h-3.5 w-3.5" />
              全部收起
            </>
          )}
        </button>
      </div>

      {loading || !nodes ? (
        <div className="rounded-[10px] border border-dashed border-[#e3eaf3] py-8 text-center text-[12px] text-[#8b8fa3]">
          正在加载组织架构...
        </div>
      ) : filteredNodes.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-[#e3eaf3] py-8 text-center text-[12px] text-[#8b8fa3]">
          未找到匹配的组织节点或员工
        </div>
      ) : (
        <div className="space-y-1">{filteredNodes.map((n) => renderNode(n, 0))}</div>
      )}
    </div>
  );
}
