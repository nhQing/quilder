import 'server-only';

/**
 * Việc đang treo: trang nào publish thì site thật đổi, và đổi thế nào.
 *
 * ## Các con số, và vì sao không được gộp
 *
 * `editCount` đếm **lần sửa** — hiệu `seq` giữa bản nháp và bản đang chạy. `diff` đếm
 * **chỗ đổi**: node thêm, node mất, chữ đổi, và (từ 30/11/2026) số node đổi style/props
 * (`styleChanged`) — thứ `diffDocs` cố ý không so. `extra` đếm thay đổi NGOÀI cây node:
 * bản dịch và component (`pending-extra.ts`, từ 17/11/2026).
 *
 * `editCount` vẫn là con số ĐỨNG ĐẦU, cùng nguồn với số trên nút Publish.
 *
 * ## Trang nào được liệt kê
 *
 * Trang mà publish sẽ đổi site — `hasImpact` ở `unpublished.ts`. Một bản nháp khác MÃ
 * phiên bản nhưng giống hệt NỘI DUNG bản đang chạy (sửa rồi hoàn tác, lưu không đổi gì),
 * và không còn bản dịch/component lệch, KHÔNG còn bị liệt kê: publish nó không đổi một
 * byte nào khách thấy, và liệt kê nó là bảo người dùng publish lại cả site vô ích
 * (30/11/2026).
 *
 * Dữ liệu nạp gộp một lần cho mọi trang — `loadPageStates`.
 */

import { diffDocs } from './doc-diff';
import { loadPageStates } from './page-pending';
import { hasImpact, nonTextChangedNodes } from './unpublished';

export interface PendingPage {
  pageId: string;
  slug: string;
  title: string;
  /** `moi` = chưa từng lên site. `da-sua` = đã lên và publish sẽ đổi site. */
  status: 'moi' | 'da-sua';
  /**
   * Số lần sửa chưa publish — hiệu `seq`. `null` khi trang chưa từng publish (không có
   * mốc để trừ), và chỗ hiện phải nói "trang mới" thay vì một con số.
   */
  editCount: number | null;
  /** Chỗ đổi trên cây node — xem docblock đầu file. */
  diff: { added: number; removed: number; textChanged: number; styleChanged: number };
  /**
   * Thay đổi NGOÀI cây node (bản dịch, component) — cùng phép đếm với nhãn nút Publish
   * trong editor (`pendingExtras`). Thiếu nó thì trang chỉ mới dịch xong ở /builder là
   * "không có việc gì" dù bấm Publish sẽ đổi site thật.
   */
  extra: { translations: number; components: number };
}

export async function pendingWork(): Promise<PendingPage[]> {
  const states = await loadPageStates();
  const out: PendingPage[] = [];

  for (const s of states) {
    if (!hasImpact(s.impact)) continue;

    const liveDoc = s.live?.doc ?? null;
    const d = diffDocs(liveDoc, s.draft.doc);
    out.push({
      pageId: s.page.id,
      slug: s.page.slug,
      title: s.page.title,
      status: s.live ? 'da-sua' : 'moi',
      /*
       * `Math.max(0, …)` chứ không hiệu trần: `seq` của bản nháp có thể NHỎ HƠN bản
       * trên site sau một lần lùi release — lúc đó "âm 3 lần sửa" là một câu vô nghĩa,
       * còn 0 thì đúng ("không có lần sửa nào MỚI"). Cùng phép kẹp mà `publishLook`
       * dùng, và cùng lý do.
       *
       * Cây node giống hệt nội dung bản đang chạy thì không có lần sửa nào đáng đếm,
       * dù `seq` khác — trang chỉ còn trong danh sách vì bản dịch/component.
       */
      editCount: s.live ? (s.impact.treeChanged ? Math.max(0, s.draft.seq - s.live.seq) : 0) : null,
      diff: {
        added: d.added.length,
        removed: d.removed.length,
        textChanged: d.textChanged.length,
        styleChanged: s.impact.treeChanged ? nonTextChangedNodes(liveDoc, s.draft.doc).length : 0,
      },
      extra: s.impact.extra,
    });
  }

  return out;
}
