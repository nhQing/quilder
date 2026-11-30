import 'server-only';

/**
 * So bản nháp với bản đang chạy trên site.
 *
 * ## Vì sao thứ này tồn tại
 *
 * Quyết định của Đợt 2 là "Agent dựng, người soát và Publish". Người soát cần trả
 * lời được một câu trước khi bấm nút: **trang sắp lên khác trang đang chạy ở chỗ
 * nào**. Không có công cụ này thì cách duy nhất là mở hai tab và nhìn.
 *
 * Agent dùng CÙNG dữ liệu đó để tự kiểm trước khi báo xong — nó thay câu "tôi đã
 * sửa xong" bằng "tôi đã sửa 3 node, đây là chữ trước và sau".
 *
 * ## Vì sao chỉ so id node và chữ thuần — cộng hai danh sách đếm
 *
 * Diff style ở mức thuộc tính là một dự án riêng, và với người soát nó là nhiễu:
 * "n42.style.md.spacing.pt đổi từ 24 sang 32" không trả lời được câu hỏi trên.
 * Thứ trả lời được là: thêm gì, mất gì, chữ nào đổi.
 *
 * Nhưng KHÔNG nói gì về style thì sai theo kiểu khác: trước 30/11/2026 một trang chỉ
 * đổi style báo "khong-doi" trong khi publish nó đổi site thật, và bản dịch chưa lên
 * thì không được nhắc tới chút nào. Nên có thêm `styleChanged` (node đổi thứ không
 * phải chữ — chỉ id, không chi tiết), `translations` và `components` (số đơn vị lệch,
 * từ `pending-extra.ts`). Trạng thái lấy từ `publishImpact`, cùng nguồn với nhãn "cần
 * publish" của builder.
 *
 * ## Vì sao cả hai doc phải đi qua `migrateDoc` TRƯỚC khi so
 *
 * Bản live nằm trong một `PageVersion` có thể đã cũ vài tháng. Không migrate thì
 * một lần tăng `schemaVersion` sẽ hiện thành "mọi node đều đổi" — báo cáo đúng về
 * mặt byte và vô dụng về mặt ý nghĩa.
 */

import { diffDocs, type DocDiff } from './doc-diff';
import { describeDiff, liveHref, type DiffView } from './diff-view';
import { loadPageStates, type PageState } from './page-pending';
import { hasImpact, nonTextChangedNodes } from './unpublished';

// Phép so đã chuyển sang `./doc-diff` — nó thuần, còn file này khai `server-only`
// và import prisma. Re-export để mọi chỗ đang import từ đây vẫn chạy.
export { diffDocs, type DocDiff, type TextChange } from './doc-diff';

export interface PageDiff {
  pageId: string;
  slug: string;
  title: string;
  status: 'moi' | 'da-sua' | 'khong-doi';
  diff: DocDiff;
  /** Node có ở cả hai bản mà đổi style/props/effect/customCss (không phải chữ). */
  styleChanged: string[];
  /** Số đơn vị bản dịch lệch bản đang chạy — chỉ lên khi publish CHÍNH trang này. */
  translations: number;
  /** Số component trang dùng mà cây khác bản đã chụp — lên ở MỌI lần publish. */
  components: number;
}

function toPageDiff(state: PageState): PageDiff {
  const { page, live, draft, impact } = state;
  const diff = diffDocs(live?.doc ?? null, draft.doc);
  return {
    pageId: page.id,
    slug: page.slug,
    title: page.title,
    status: impact.isNew ? 'moi' : hasImpact(impact) ? 'da-sua' : 'khong-doi',
    diff,
    styleChanged: impact.treeChanged ? nonTextChangedNodes(live?.doc ?? null, draft.doc) : [],
    translations: impact.extra.translations,
    components: impact.extra.components,
  };
}

/**
 * So bản nháp của mọi trang (hoặc một trang) với release đang chạy.
 *
 * Trang có `draftVersionId` nhưng không có `ReleaseEntry` là trang MỚI — chưa từng
 * lên site. Đó là trạng thái riêng, không phải "đã sửa": người soát cần biết mình
 * sắp công bố một địa chỉ mới chứ không phải sửa một địa chỉ đang có.
 */
export async function draftDiff(pageId?: string): Promise<PageDiff[]> {
  return (await loadPageStates(pageId)).map(toPageDiff);
}

export interface PageDiffDetail extends PageDiff {
  /** Danh sách đã gom theo section, có tên và chữ — xem `diff-view.ts`. */
  view: DiffView;
  /** Địa chỉ bản đang chạy trên site; `null` = chưa lên site, hoặc trang mẫu. */
  liveHref: string | null;
}

/**
 * Chi tiết MỘT trang, cho hộp "Xem diff".
 *
 * Tách khỏi `draftDiff()` chứ không thêm trường vào nó: `draftDiff()` là thứ tool
 * MCP trả cho model, và nhãn/section cho người đọc chỉ phình payload đó ra. Nhãn phải
 * dựng ở server vì node BỊ XOÁ chỉ còn trong doc của bản đang chạy — client không có.
 */
export async function draftDiffDetail(pageId: string): Promise<PageDiffDetail | null> {
  const [state] = await loadPageStates(pageId);
  if (!state) return null;
  const base = toPageDiff(state);
  return {
    ...base,
    view: describeDiff(state.live?.doc ?? null, state.draft.doc, base.diff),
    liveHref: liveHref(base.slug, base.status),
  };
}

/** Một câu tiếng Việt để model thuật lại cho người dùng. */
export function summarize(diffs: PageDiff[]): string {
  const moi = diffs.filter((d) => d.status === 'moi');
  const sua = diffs.filter((d) => d.status === 'da-sua');

  if (!moi.length && !sua.length) {
    return 'Bản nháp giống hệt bản đang chạy — không có gì để publish.';
  }

  const parts: string[] = [];
  if (moi.length) parts.push(`${moi.length} trang MỚI (${moi.map((d) => `/${d.slug}`).join(', ')})`);
  for (const d of sua) {
    const bits: string[] = [];
    if (d.diff.added.length) bits.push(`thêm ${d.diff.added.length} node`);
    if (d.diff.removed.length) bits.push(`xoá ${d.diff.removed.length} node`);
    if (d.diff.textChanged.length) bits.push(`đổi chữ ở ${d.diff.textChanged.length} chỗ`);
    if (d.styleChanged.length) bits.push(`đổi style/thuộc tính ở ${d.styleChanged.length} node`);
    if (d.translations) bits.push(`${d.translations} bản dịch chưa lên site`);
    if (d.components) bits.push(`${d.components} component đã sửa (lên ở mọi lần publish)`);
    parts.push(`/${d.slug}: ${bits.join(', ')}`);
  }
  return parts.join('; ') + '. Site thật chưa đổi cho tới khi người dùng bấm Publish.';
}
