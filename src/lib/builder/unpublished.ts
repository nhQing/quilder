/**
 * "Publish trang này có đổi gì trên site không?" — phép tính thuần, không DB.
 *
 * ## Vì sao không so `draftVersionId` với bản đang chạy nữa
 *
 * Trước 30/11/2026 nhãn "cần publish" (danh sách Trang, chấm ở panel trái, banner việc
 * treo) chỉ hỏi `draftVersionId !== versionId của bản live`. Nó sai theo HAI chiều, và
 * cả hai đã xảy ra thật trong cùng một buổi:
 *
 *  1. **Báo thừa.** Một lần lưu không đổi gì (hoặc đổi rồi đổi lại) sinh phiên bản mới,
 *     nên trang bị gắn "cần publish" trong khi publish nó không đổi một byte nào trên
 *     site. Người dùng publish trang chủ, thấy mười trang khác vẫn "cần publish", và kết
 *     luận phải publish lại cả site.
 *  2. **Báo thiếu.** Bản dịch nằm ở bảng `Translation`, không tạo phiên bản trang. Sửa
 *     chữ tiếng Anh của footer trên `/blogs` không làm nhãn bật, nhưng bản dịch đó KHÔNG
 *     lên site cho tới khi chính trang `/blogs` được publish (`/api/publish` chỉ chụp bản
 *     dịch của trang được chọn).
 *
 * Nên câu hỏi phải là câu publish thật sẽ trả lời: cây node có KHÁC về nội dung không, và
 * ảnh chụp bản dịch có đổi không. Phần bản dịch dùng CHÍNH `mergeTranslationSnapshot` mà
 * route publish dùng, nên hai bên không thể trôi khỏi nhau.
 */

import type { Doc } from '@/lib/doc/types';
import { mergeTranslationSnapshot, nodeIdsOf } from '@/lib/publish/plan';
import { snapshotKey } from '@/lib/render/translations';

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

export interface TranslationRowLite {
  locale: string;
  nodeId: string;
  field: string;
  value: unknown;
}

/**
 * Khoá `locale:nodeId:field` của ảnh chụp bản dịch sẽ ĐỔI nếu publish riêng trang này.
 *
 * Mô phỏng đúng nhánh "publish từng trang" của `/api/publish`: nền là ảnh chụp của
 * release đang chạy, xoá khoá thuộc nodeId của trang, rồi phủ bản dịch hiện tại của
 * trang. Khoá nào khác giá trị trước/sau là khoá đang chờ publish — gồm cả bản dịch vừa
 * thêm/sửa lẫn bản dịch đã xoá ở nháp mà site còn hiện.
 *
 * `rows` phải đã lọc như route publish lọc: của trang này, và chỉ ngôn ngữ đang bật.
 */
export function pendingTranslationKeys(
  snapshot: unknown,
  rows: TranslationRowLite[],
  draft: Doc,
): string[] {
  const previous =
    snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
      ? (snapshot as Record<string, unknown>)
      : {};
  const fresh = Object.fromEntries(rows.map((r) => [snapshotKey(r.locale, r.nodeId, r.field), r.value]));
  const next = mergeTranslationSnapshot(previous, fresh, nodeIdsOf([draft]));

  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...keys].filter((k) => stableStringify(previous[k]) !== stableStringify(next[k])).sort();
}

export interface PublishImpact {
  /** Trang chưa từng lên site. */
  isNew: boolean;
  /** Cây node khác bản đang chạy về nội dung (không chỉ khác mã phiên bản). */
  treeChanged: boolean;
  /** Khoá bản dịch sẽ đổi trên site. */
  translationKeys: string[];
}

/** Publish trang này có đổi gì trên site không — gộp hai câu hỏi trên. */
export function publishImpact(input: {
  live: { versionId: string; doc: Doc } | null;
  draft: { versionId: string; doc: Doc };
  snapshot: unknown;
  rows: TranslationRowLite[];
}): PublishImpact {
  const { live, draft } = input;
  if (!live) return { isNew: true, treeChanged: true, translationKeys: [] };
  const treeChanged = live.versionId !== draft.versionId && !docsEqual(live.doc, draft.doc);
  return {
    isNew: false,
    treeChanged,
    translationKeys: pendingTranslationKeys(input.snapshot, input.rows, draft.doc),
  };
}

/** Có gì để publish không. */
export function hasImpact(i: PublishImpact): boolean {
  return i.isNew || i.treeChanged || i.translationKeys.length > 0;
}
