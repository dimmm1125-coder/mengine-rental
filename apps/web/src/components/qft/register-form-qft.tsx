'use client';

import React, { type ReactNode, useCallback, useEffect, useState } from 'react';

/** 全房通登记项目向导步骤条（规格 3.4；第 2、3 步字段未采集，仅展示步骤） */
export const QFT_REGISTER_PROJECT_STEPS = [
  { step: 1 as const, label: '录入项目基本信息' },
  { step: 2 as const, label: '房型配置' },
  { step: 3 as const, label: '分配房间' },
] as const;

export type RegisterProjectWizardStep = (typeof QFT_REGISTER_PROJECT_STEPS)[number]['step'];

export function RegisterProjectStepBar(props: {
  current: RegisterProjectWizardStep;
  onStep?: (step: RegisterProjectWizardStep) => void;
}) {
  return (
    <nav aria-label="登记项目步骤" className="flex flex-wrap items-center gap-2 text-[12px]">
      {QFT_REGISTER_PROJECT_STEPS.map((item, index) => {
        const active = props.current === item.step;
        const canNavigate = item.step <= props.current;
        return (
          <React.Fragment key={item.step}>
            {index > 0 && <span className="text-[var(--mw-ink-3)]" aria-hidden>→</span>}
            <button
              type="button"
              disabled={!canNavigate || !props.onStep}
              onClick={() => props.onStep?.(item.step)}
              className={`rounded-full px-3 py-1 font-medium transition ${
                active
                  ? 'bg-[#e4eeff] text-[#245ce5]'
                  : canNavigate
                    ? 'bg-[var(--mw-canvas)] text-[var(--mw-ink-2)] hover:bg-white'
                    : 'cursor-not-allowed bg-[var(--mw-canvas)] text-[var(--mw-ink-3)]'
              }`}
            >
              {item.step}. {item.label}
            </button>
          </React.Fragment>
        );
      })}
    </nav>
  );
}

/** 规格未采集步骤占位，不编造字段 */
export function RegisterUncollectedStepPlaceholder(props: { step: 2 | 3; title: string }) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--mw-border)] bg-[var(--mw-canvas)] px-6 py-10 text-center">
      <p className="text-sm font-semibold text-[var(--mw-ink)]">{props.title}</p>
      <p className="max-w-md text-sm text-[var(--mw-ink-2)]">
        该步骤在全房通实机调研中尚未采集完整字段，本版本仅保留步骤条入口。规格补齐后再开放表单与保存。
      </p>
      <p className="text-xs text-[var(--mw-ink-3)]">当前：第 {props.step} 步占位（PR6）</p>
    </div>
  );
}

export function useRegisterFormUnsaved(open: boolean, enabled: boolean) {
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    if (open) setUnsaved(false);
  }, [open]);

  const markUnsaved = useCallback(() => {
    if (enabled) setUnsaved(true);
  }, [enabled]);

  return { unsaved: enabled && unsaved, markUnsaved, setUnsaved };
}

export function RegisterFormBasicReadonly(props: {
  title?: string;
  items: Array<{ label: string; value: ReactNode }>;
}) {
  return (
    <section className="rounded-lg border border-[var(--mw-border)] bg-white p-4">
      {props.title ? <h4 className="mb-3 text-sm font-semibold">{props.title}</h4> : null}
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {props.items.map((item) => (
          <div key={item.label}>
            <dt className="text-[11.5px] text-[var(--mw-ink-2)]">{item.label}</dt>
            <dd className="text-[12.5px] text-[var(--mw-ink)]">{item.value || '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}