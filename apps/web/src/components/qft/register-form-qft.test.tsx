import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  QFT_REGISTER_PROJECT_STEPS,
  RegisterProjectStepBar,
  RegisterUncollectedStepPlaceholder,
} from './register-form-qft';

describe('登记大表单 QFT 辅助组件', () => {
  it('登记项目步骤条包含规格三步原文', () => {
    expect(QFT_REGISTER_PROJECT_STEPS.map((s) => s.label)).toEqual([
      '录入项目基本信息',
      '房型配置',
      '分配房间',
    ]);
    const html = renderToStaticMarkup(<RegisterProjectStepBar current={1} />);
    for (const label of ['录入项目基本信息', '房型配置', '分配房间']) {
      expect(html).toContain(label);
    }
  });

  it('未采集步骤展示占位说明且不编造字段', () => {
    const html = renderToStaticMarkup(<RegisterUncollectedStepPlaceholder step={2} title="房型配置" />);
    expect(html).toContain('尚未采集完整字段');
    expect(html).toContain('房型配置');
    expect(html).not.toContain('房型名称');
  });
});