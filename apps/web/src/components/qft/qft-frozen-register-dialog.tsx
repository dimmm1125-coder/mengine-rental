'use client';

import React from 'react';

/**
 * 冻结房点击「登记」时的共用系统提示（CE-05 / G-CE03）。
 *
 * 列表「登记」入口与登记租客弹窗内的拦截提示都必须渲染这一个组件，
 * 文案与按钮逐字对齐全房通原图：
 * - 正文：不能租客签约，该房间已经被冻结！（全角逗号、含「经」、全角叹号）
 * - 冻结原因：有真实原因字段才显示，没有时一律【未配置】
 * - 按钮：取消 / 去解冻
 *
 * 后端目前没有「冻结原因」字段（见 `docs/qft-replica/acceptance/batch3-room-list-details.md`
 * 的待采集项），所以两处调用都传 `null`；不新增 schema、不自造原因字段。
 */
export const QFT_FROZEN_REGISTER_TITLE = '不能租客签约，该房间已经被冻结！';
export const QFT_FROZEN_REASON_UNCONFIGURED = '【未配置】';

export function QftFrozenRegisterDialog({
  open,
  freezeReason,
  onCancel,
  onResolve,
  resolving,
  variant = 'dialog',
}: {
  open: boolean;
  freezeReason?: string | null;
  onCancel: () => void;
  onResolve: () => void;
  resolving?: boolean;
  /** dialog：独立遮罩弹窗（列表入口）；inline：嵌在登记弹窗内的提示块。 */
  variant?: 'dialog' | 'inline';
}) {
  if (!open) return null;

  const reason = freezeReason?.trim();
  const reasonText = reason ? `【${reason}】` : QFT_FROZEN_REASON_UNCONFIGURED;

  const content = (
    <>
      <h2 id="qft-frozen-register-title" className="text-[15px] font-semibold text-[#a43e42]">
        {QFT_FROZEN_REGISTER_TITLE}
      </h2>
      <p data-testid="qft-frozen-reason" className="mt-3 text-[13px] text-[#526077]">
        冻结原因<span className="font-medium text-[#191b2e]">{reasonText}</span>
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="mw-btn-secondary h-8 px-4 text-[12px]">
          取消
        </button>
        <button
          type="button"
          disabled={resolving}
          onClick={onResolve}
          className="mw-btn-primary h-8 px-4 text-[12px]"
        >
          {resolving ? '解冻中…' : '去解冻'}
        </button>
      </div>
    </>
  );

  if (variant === 'inline') {
    return (
      <section
        data-testid="qft-frozen-register"
        data-variant="inline"
        role="alert"
        className="rounded-[12px] border border-[#f3c9cb] bg-[#fff6f5] p-4"
      >
        {content}
      </section>
    );
  }

  return (
    <div
      data-testid="qft-frozen-register"
      data-variant="dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="qft-frozen-register-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#191b2e]/35 p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-[12px] bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {content}
      </div>
    </div>
  );
}
