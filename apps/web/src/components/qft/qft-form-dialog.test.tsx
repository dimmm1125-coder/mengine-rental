import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QftFormDialog } from './qft-form-dialog';

describe('QftFormDialog overlays', () => {
  it('在 dialog 标记内输出 overlays 插槽内容', () => {
    const html = renderToStaticMarkup(
      <QftFormDialog
        open
        title="测试表单"
        dirty={false}
        onClose={() => {}}
        overlays={<div data-testid="nested">产权子层占位</div>}
      >
        <p>主表单</p>
      </QftFormDialog>,
    );

    expect(html).toContain('<dialog');
    expect(html).toContain('产权子层占位');
    expect(html.indexOf('产权子层占位')).toBeGreaterThan(html.indexOf('<dialog'));
  });
});