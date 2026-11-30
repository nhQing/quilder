/**
 * "Publish trang này có đổi gì trên site không?" — phép tính thuần, không DB.
 *
 * ## Vì sao không so `draftVersionId` với bản đang chạy nữa
 *
 * Trước 30/11/2026 nhãn "cần publish" (danh sách Trang, chấm ở panel trái, banner việc
 * treo) hỏi `draftVersionId !== versionId của bản live`. Một lần lưu không đổi gì (hoặc
 * đổi rồi đổi lại) sinh phiên bản mới, nên trang bị gắn "cần publish" trong khi publish nó
 * không đổi một byte nào khách thấy. Người dùng publish trang chủ, thấy mười trang khác
 * vẫn "cần publish", và kết luận phải publish lại cả site.
 *
 * Nên cây node được so theo NỘI DUNG. Phần ngoài cây node — bản dịch và component — đã có
 * phép đếm riêng từ 17/11/2026 (`lib/publish/pending-extra.ts`); file này nhận kết quả đó
 * chứ không đếm lại, để chỉ có MỘT nguồn sự thật.
 */

import type { Doc } from '@/lib/doc/types';
import type { PendingExtra } from '@/lib/publish/pending-extra';

/** JSON với khoá đã sắp xếp — hai object cùng nội dung khác thứ tự khoá vẫn bằng nhau. */
export function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/** Hai doc có cùng nội dung không (bỏ qua thứ tự khoá). */
export function docsEqual(a: Doc | null, b: Doc | null): boolean {
  if (!a || !b) return a === b;
  return stableStringify(a) === stableStringify(b);
}

/**
 * Node có mặt ở cả hai bản mà khác nhau ở thứ KHÔNG phải chữ: style, customCss, effect,
 * props (ảnh, link, alt…), thứ tự con.
 *
 * `diffDocs` cố ý chỉ đếm thêm/xoá/đổi chữ; danh sách này lấp đúng phần nó bỏ ra, để
 * "trang có thay đổi" luôn đi kèm một con số đọc được thay vì `0 · 0 · 0`.
 */
export function nonTextChangedNodes(live: Doc | null, draft: Doc): string[] {
  if (!live) return [];
  const strip = (n: unknown) => {
    if (!n || typeof n !== 'object') return n;
    const { content: _c, label: _l, ...rest } = n as Record<string, unknown>;
    return rest;
  };
  const out: string[] = [];
  for (const id of Object.keys(draft.nodes).sort()) {
    const before = live.nodes[id];
    if (!before) continue;
    if (stableStringify(strip(before)) !== stableStringify(strip(draft.nodes[id]))) out.push(id);
  }
  return out;
}

export interface PublishImpact {
  /** Trang chưa từng lên site. */
  isNew: boolean;
  /** Cây node khác bản đang chạy về nội dung (không chỉ khác mã phiên bản). */
  treeChanged: boolean;
  /** Bản dịch / component lệch bản đang chạy — từ `pending-extra.ts`. */
  extra: PendingExtra;
}

/** Publish trang này có đổi gì trên site không. */
export function publishImpact(input: {
  live: { versionId: string; doc: Doc } | null;
  draft: { versionId: string; doc: Doc };
  extra: PendingExtra;
}): PublishImpact {
  const { live, draft, extra } = input;
  if (!live) return { isNew: true, treeChanged: true, extra };
  const treeChanged = live.versionId !== draft.versionId && !docsEqual(live.doc, draft.doc);
  return { isNew: false, treeChanged, extra };
}

/** Có gì để publish không. */
export function hasImpact(i: PublishImpact): boolean {
  return i.isNew || i.treeChanged || i.extra.translations > 0 || i.extra.components > 0;
}
