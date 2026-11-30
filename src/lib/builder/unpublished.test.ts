import { describe, expect, it } from 'vitest';

import type { Doc } from '@/lib/doc/types';
import { docsEqual, hasImpact, nonTextChangedNodes, publishImpact, stableStringify } from './unpublished';

const doc = (nodes: Record<string, unknown>): Doc =>
  ({ rootId: 'root', nodes: { root: { id: 'root', type: 'Section', children: [] }, ...nodes } }) as unknown as Doc;

const text = (id: string, v: string, style: Record<string, unknown> = {}) => ({
  id, type: 'Text', content: [{ t: 'text', v }], style: { base: style }, effects: [], children: [],
});

const none = { translations: 0, components: 0 };

describe('stableStringify / docsEqual', () => {
  it('bỏ qua thứ tự khoá', () => {
    expect(stableStringify({ a: 1, b: [1, { y: 2, x: 1 }] })).toBe(stableStringify({ b: [1, { x: 1, y: 2 }], a: 1 }));
  });

  it('hai doc cùng nội dung là bằng nhau dù khác object', () => {
    expect(docsEqual(doc({ t: text('t', 'A') }), doc({ t: text('t', 'A') }))).toBe(true);
    expect(docsEqual(doc({ t: text('t', 'A') }), doc({ t: text('t', 'B') }))).toBe(false);
  });
});

describe('nonTextChangedNodes', () => {
  it('đếm node đổi style, không đếm node chỉ đổi chữ', () => {
    const live = doc({ a: text('a', 'x', { gap: 1 }), b: text('b', 'y') });
    const draft = doc({ a: text('a', 'x', { gap: 2 }), b: text('b', 'đổi chữ') });
    expect(nonTextChangedNodes(live, draft)).toEqual(['a']);
  });

  it('trang mới không có gì để so', () => {
    expect(nonTextChangedNodes(null, doc({ a: text('a', 'x') }))).toEqual([]);
  });
});

describe('publishImpact', () => {
  const d = doc({ t: text('t', 'A') });

  it('phiên bản khác nhưng nội dung y hệt, không bản dịch/component lệch → KHÔNG cần publish', () => {
    const impact = publishImpact({
      live: { versionId: 'v1', doc: d }, draft: { versionId: 'v2', doc: doc({ t: text('t', 'A') }) }, extra: none,
    });
    expect(impact.treeChanged).toBe(false);
    expect(hasImpact(impact)).toBe(false);
  });

  it('nội dung đổi → cần publish', () => {
    const impact = publishImpact({
      live: { versionId: 'v1', doc: d }, draft: { versionId: 'v2', doc: doc({ t: text('t', 'B') }) }, extra: none,
    });
    expect(hasImpact(impact)).toBe(true);
  });

  it('cây node y hệt nhưng còn bản dịch hoặc component lệch → CẦN publish', () => {
    const same = { live: { versionId: 'v1', doc: d }, draft: { versionId: 'v1', doc: d } };
    expect(hasImpact(publishImpact({ ...same, extra: { translations: 3, components: 0 } }))).toBe(true);
    expect(hasImpact(publishImpact({ ...same, extra: { translations: 0, components: 1 } }))).toBe(true);
  });

  it('trang chưa từng publish luôn cần publish', () => {
    expect(hasImpact(publishImpact({ live: null, draft: { versionId: 'v1', doc: d }, extra: none }))).toBe(true);
  });
});
