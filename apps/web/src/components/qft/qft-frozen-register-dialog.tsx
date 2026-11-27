'use client';

import React from 'react';

/** 全房通规格：冻结房点击「登记」时的系统提示（§3.1） */
export function QftFrozenRegisterDialog({
  open,
  freezeReason,
  onCancel,
  onResolve,
}: {
  open: boolean;
  freezeReason?: string | null;
  onCancel: () => void;
  onResolve: () => void;
}) {
  if (!open) return null;

  const reason = freezeReason?.trim() || '未起租';

  return (
    <div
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
        <h2 id="qft-frozen-register-title" className="text-[15px] font-semibold text-[#a43e42]">
          不能租客签约,该房间已被冻结!
        </h2>
        <p className="mt-3 text-[13px] text-[#526077]">
          冻结原因 <span className="font-medium text-[#191b2e]">【{reason}】</span>
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="mw-btn-secondary h-8 px-4 text-[12px]">
            取消
          </button>
          <button type="button" onClick={onResolve} className="mw-btn-primary h-8 px-4 text-[12px]">
            去解决
          </button>
        </div>
      </div>
    </div>
  );
}