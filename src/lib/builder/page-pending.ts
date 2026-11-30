import 'server-only';

/**
 * Đọc DB một lần cho câu hỏi "trang nào publish thì site đổi" — nguồn chung của danh sách
 * Trang (`listPages`), banner việc treo (`pendingWork`) và tool MCP `get_draft_diff`
 * (`draftDiff`). Phép tính nằm ở `unpublished.ts` (thuần, có test); file này chỉ nạp dữ
 * liệu đúng như `/api/publish` sẽ nạp lúc publish.
 *
 * Ba chỗ trước đây tự hỏi DB theo ba cách và trả lời ba kiểu khác nhau — xem docblock
 * của `unpublished.ts` cho hai lỗi đã xảy ra vì vậy.
 */

import { prisma } from '@/lib/db';
import { migrateDoc } from '@/lib/doc/migrate';
import type { Doc } from '@/lib/doc/types';
import { publishImpact, type PublishImpact, type TranslationRowLite } from './unpublished';

export interface PageState {
  page: { id: string; slug: string; title: string; draftVersionId: string };
  /** Bản đang chạy của trang; `null` = chưa từng lên site. */
  live: { versionId: string; doc: Doc; seq: number } | null;
  draft: { versionId: string; doc: Doc; seq: number };
  impact: PublishImpact;
}

/** Trạng thái publish của mọi trang có bản nháp, hoặc của một trang. */
export async function loadPageStates(pageId?: string): Promise<PageState[]> {
  const site = await prisma.site.findFirst({ select: { id: true, activeReleaseId: true } });
  if (!site) return [];

  const pages = await prisma.page.findMany({
    where: {
      siteId: site.id,
      archivedAt: null,
      draftVersionId: { not: null },
      ...(pageId ? { id: pageId } : {}),
    },
    orderBy: { slug: 'asc' },
    select: {
      id: true, slug: true, title: true, draftVersionId: true,
      draftVersion: { select: { doc: true, seq: true } },
    },
  });
  if (!pages.length) return [];

  const live = new Map<string, { versionId: string; doc: unknown; seq: number }>();
  let snapshot: unknown = null;
  if (site.activeReleaseId) {
    const [entries, release] = await Promise.all([
      prisma.releaseEntry.findMany({
        where: { releaseId: site.activeReleaseId, pageId: { in: pages.map((p) => p.id) } },
        select: { pageId: true, versionId: true, version: { select: { doc: true, seq: true } } },
      }),
      prisma.release.findUnique({ where: { id: site.activeReleaseId }, select: { translations: true } }),
    ]);
    for (const e of entries) live.set(e.pageId, { versionId: e.versionId, doc: e.version.doc, seq: e.version.seq });
    snapshot = release?.translations ?? null;
  }

  // Cùng bộ lọc với `/api/publish`: chỉ ngôn ngữ đang bật mới vào ảnh chụp.
  const rows = await prisma.translation.findMany({
    where: { pageId: { in: pages.map((p) => p.id) }, loc: { enabled: true } },
    select: { pageId: true, locale: true, nodeId: true, field: true, value: true },
  });
  const rowsByPage = new Map<string, TranslationRowLite[]>();
  for (const r of rows) {
    const list = rowsByPage.get(r.pageId) ?? [];
    list.push({ locale: r.locale, nodeId: r.nodeId, field: r.field, value: r.value });
    rowsByPage.set(r.pageId, list);
  }

  return pages.map((p) => {
    const draft = { versionId: p.draftVersionId!, doc: migrateDoc(p.draftVersion!.doc), seq: p.draftVersion!.seq };
    const onSite = live.get(p.id);
    const liveState = onSite ? { versionId: onSite.versionId, doc: migrateDoc(onSite.doc), seq: onSite.seq } : null;
    return {
      page: { id: p.id, slug: p.slug, title: p.title, draftVersionId: p.draftVersionId! },
      live: liveState,
      draft,
      impact: publishImpact({ live: liveState, draft, snapshot, rows: rowsByPage.get(p.id) ?? [] }),
    };
  });
}
