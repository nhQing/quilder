import { describe, expect, it } from 'vitest';

import type { Doc } from '@/lib/doc/types';
import {
  docsEqual, hasImpact, nonTextChangedNodes, pendingTranslationKeys, publishImpact, stableStringify,
} from './unpublished';

const doc = (nodes: Record<string, unknown>): Doc =>
  ({ rootId: 'root', nodes: { root: { id: 'root', type: 'Section', children: [] }, ...nodes } }) as unknown as Doc;

const text = (id: string, v: string, style: Record<string, unknown> = {}) => ({
  id, type: 'Text', content: [{ t: 'text', v }], style: { base: style }, effects: [], children: [],
});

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

describe('pendingTranslationKeys — mô phỏng publish từng trang', () => {
  const draft = doc({ t: text('t', 'Xin chào'), 'i-footer': { id: 'i-footer', type: 'Instance', overrides: {}, style: { base: {} }, effects: [], children: [] } });

  it('bản dịch đã có y hệt trên site → không có gì chờ', () => {
    const snapshot = { 'en:t:content': [{ t: 'text', v: 'Hello' }] };
    const rows = [{ locale: 'en', nodeId: 't', field: 'content', value: [{ t: 'text', v: 'Hello' }] }];
    expect(pendingTranslationKeys(snapshot, rows, draft)).toEqual([]);
  });

  it('bản dịch sửa ở nháp (kể cả của node trong instance) → chờ publish', () => {
    const snapshot = { 'en:i-footer/n1:content': [{ t: 'text', v: 'Old' }] };
    const rows = [{ locale: 'en', nodeId: 'i-footer/n1', field: 'content', value: [{ t: 'text', v: 'New' }] }];
    expect(pendingTranslationKeys(snapshot, rows, draft)).toEqual(['en:i-footer/n1:content']);
  });

  it('bản dịch đã xoá ở nháp mà site còn hiện → chờ publish', () => {
    const snapshot = { 'en:t:content': [{ t: 'text', v: 'Hello' }] };
    expect(pendingTranslationKeys(snapshot, [], draft)).toEqual(['en:t:content']);
  });

  it('bản dịch của trang KHÁC trong ảnh chụp không bị tính cho trang này', () => {
    const snapshot = { 'en:other-node:content': [{ t: 'text', v: 'Other page' }] };
    expect(pendingTranslationKeys(snapshot, [], draft)).toEqual([]);
  });
});

describe('publishImpact', () => {
  const d = doc({ t: text('t', 'A') });

  it('phiên bản khác nhưng nội dung y hệt → KHÔNG cần publish', () => {
    const impact = publishImpact({
      live: { versionId: 'v1', doc: d }, draft: { versionId: 'v2', doc: doc({ t: text('t', 'A') }) },
      snapshot: {}, rows: [],
    });
    expect(impact.treeChanged).toBe(false);
    expect(hasImpact(impact)).toBe(false);
  });

  it('cây node y hệt nhưng có bản dịch chưa lên → CẦN publish', () => {
    const impact = publishImpact({
      live: { versionId: 'v1', doc: d }, draft: { versionId: 'v1', doc: d },
      snapshot: {}, rows: [{ locale: 'en', nodeId: 't', field: 'content', value: [{ t: 'text', v: 'Hi' }] }],
    });
    expect(impact.translationKeys).toEqual(['en:t:content']);
    expect(hasImpact(impact)).toBe(true);
  });

  it('trang chưa từng publish luôn cần publish', () => {
    expect(hasImpact(publishImpact({ live: null, draft: { versionId: 'v1', doc: d }, snapshot: {}, rows: [] }))).toBe(true);
  });
});
