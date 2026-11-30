import { describe, expect, it } from 'vitest';

import { NODE_TYPES } from '@/lib/doc/types';

import { STYLE_PARTS } from '@/lib/composites/registry';
import { SCHEMA_TOOLS } from './schema-tools';

/**
 * Tool `get_node_schema` là TÀI LIỆU, và tài liệu thì rữa.
 *
 * Ba phép kiểm dưới đây tồn tại để nó rữa ồn ào chứ không im lặng: thêm một node
 * type mà quên viết field bắt buộc, hay sửa allowlist CSS mà quên tool này, sẽ
 * làm test đỏ tại chỗ — thay vì để một Agent ở phiên nào đó phát hiện bằng cách
 * dựng ra một trang sai.
 */

const tool = SCHEMA_TOOLS.find((t) => t.name === 'get_node_schema')!;

async function output() {
  return (await tool.run({} as never, {} as never)) as {
    nodeTypes: { type: string; required: Record<string, string> }[];
    customCssRules: { note: string };
    aiCssAllowlist?: unknown;
    composites: { key: string; implemented: boolean }[];
    traps: string[];
  };
}

describe('get_node_schema', () => {
  it('phủ đúng mọi node type trong NODE_TYPES', async () => {
    const out = await output();
    const documented = out.nodeTypes.map((n) => n.type).sort();
    expect(documented).toEqual([...NODE_TYPES].sort());
  });

  it('mọi node type không phải hộp chứa đều khai ít nhất một field bắt buộc', async () => {
    const out = await output();
    // Section/Stack/Grid là hộp chứa thuần — chúng KHÔNG có field riêng, và đó
    // đúng là thông tin cần truyền đạt. Mọi type còn lại thì có.
    const containers = new Set(['Section', 'Stack', 'Grid']);
    for (const n of out.nodeTypes) {
      if (containers.has(n.type)) continue;
      expect(Object.keys(n.required).length, `${n.type} không khai field nào`).toBeGreaterThan(0);
    }
  });

  it('không còn phát allowlist CSS cho AI — chỉ phát luật customCss (30/11/2026)', async () => {
    const out = await output();
    expect(out.aiCssAllowlist).toBeUndefined();
    expect(out.customCssRules.note).toMatch(/mọi property/);
  });

  it('lọc được theo một type', async () => {
    const one = (await tool.run({ type: 'image' } as never, {} as never)) as {
      nodeTypes: { type: string }[];
    };
    expect(one.nodeTypes).toHaveLength(1);
    expect(one.nodeTypes[0]!.type).toBe('Image');
  });

  it('có nêu bẫy Grid.columns', async () => {
    const out = await output();
    expect(out.traps.some((t) => t.includes('gridTemplateColumns'))).toBe(true);
  });

  it('liệt kê style.parts sinh từ STYLE_PARTS (Form có submit)', async () => {
    const out = (await tool.run({} as never, {} as never)) as {
      nodeBase: { required: { style: string } };
      style: { parts: { composites: Record<string, Record<string, string>> } };
    };
    expect(out.nodeBase.required.style).toContain('parts');
    expect(Object.keys(out.style.parts.composites.Form!)).toEqual(Object.keys(STYLE_PARTS.Form!));
    expect(out.style.parts.composites.Form).toHaveProperty('submit');
  });
});
