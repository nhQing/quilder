import 'server-only';

/**
 * Việc đang treo: trang nào publish thì site thật đổi, và đổi thế nào.
 *
 * ## Các con số, và vì sao không được gộp
 *
 * `editCount` đếm **lần sửa** — hiệu `seq` giữa bản nháp và bản đang chạy. `diff` đếm
 * **chỗ đổi**: node thêm, node mất, chữ đổi, node đổi style/props (`styleChanged`), và
 * bản dịch chưa lên (`translations`).
 *
 * Trước 30/11/2026 `diff` không tính style lẫn bản dịch, nên một trang chỉ đổi màu hiện
 * `0 · 0 · 0`, còn một trang chỉ đổi bản dịch thì không hiện gì — dù publish nó sẽ đổi
 * site thật. Hai trường mới lấp đúng hai lỗ đó.
 *
 * ## Trang nào được liệt kê
 *
 * Trang mà `publishImpact` nói có gì để publish — xem `unpublished.ts`. Một bản nháp
 * khác MÃ phiên bản nhưng giống hệt NỘI DUNG bản đang chạy (sửa rồi hoàn tác, lưu không
 * đổi gì) không còn bị liệt kê: publish nó không đổi một byte nào khách thấy, và liệt kê
 * nó là bảo người dùng publish lại cả site vô ích.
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
  /** Chỗ đổi — xem docblock đầu file. */
  diff: { added: number; removed: number; textChanged: number; styleChanged: number; translations: number };
}

export async function pendingWork(): Promise<PendingPage[]> {
  const states = await loadPageStates();
  const out: PendingPage[] = [];

  for (const s of states) {
    if (!hasImpact(s.impact)) continue;

    const d = diffDocs(s.live?.doc ?? null, s.draft.doc);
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
       */
      editCount: s.live ? Math.max(0, s.draft.seq - s.live.seq) : null,
      diff: {
        added: d.added.length,
        removed: d.removed.length,
        textChanged: d.textChanged.length,
        styleChanged: s.impact.treeChanged ? nonTextChangedNodes(s.live?.doc ?? null, s.draft.doc).length : 0,
        translations: s.impact.translationKeys.length,
      },
    });
  }

  return out;
}
