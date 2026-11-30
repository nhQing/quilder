import 'server-only';

/**
 * Đọc DB một lần cho câu hỏi "trang nào publish thì site đổi" — nguồn chung của danh sách
 * Trang (`listPages`), banner việc treo (`pendingWork`) và tool MCP `get_draft_diff`
 * (`draftDiff`).
 *
 * Hai phép tính: cây node so theo NỘI DUNG (`unpublished.ts`), bản dịch và component đếm
 * bằng `lib/publish/pending-extra.ts` — cùng phép đếm với nút Publish trong editor
 * (`pendingExtras` ở `queries.ts`). Nạp gộp cho mọi trang thay vì từng trang: N trang =
 * 3N lượt đọc ở mỗi lần mở trang chủ builder.
 */

import { prisma } from '@/lib/db';
import { migrateDoc } from '@/lib/doc/migrate';
import type { Doc } from '@/lib/doc/types';
import { getLocales } from '@/lib/i18n/queries';
import { countComponentDrift, countTranslationDrift, type DraftTranslationRow } from '@/lib/publish/pending-extra';
import { componentIdsIn } from '@/lib/render/components';
import { publishImpact, type PublishImpact } from './unpublished';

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

  const docs = new Map(pages.map((p) => [p.id, migrateDoc(p.draftVersion!.doc)]));
  const live = new Map<string, { versionId: string; doc: Doc; seq: number }>();
  const extras = new Map<string, { translations: number; components: number }>();

  // Chưa có release nào thì không có mốc để so — giống `pendingExtras`, bản dịch/component = 0.
  if (site.activeReleaseId) {
    const localeCodes = (await getLocales()).filter((l) => !l.isDefault).map((l) => l.code);
    const compIds = [...new Set([...docs.values()].flatMap((d) => componentIdsIn(d)))];
    const [entries, release, rows, presets] = await Promise.all([
      prisma.releaseEntry.findMany({
        where: { releaseId: site.activeReleaseId, pageId: { in: pages.map((p) => p.id) } },
        select: { pageId: true, versionId: true, version: { select: { doc: true, seq: true } } },
      }),
      prisma.release.findUnique({
        where: { id: site.activeReleaseId },
        select: { translations: true, components: true },
      }),
      localeCodes.length
        ? prisma.translation.findMany({
            where: { pageId: { in: pages.map((p) => p.id) }, locale: { in: localeCodes } },
            select: { pageId: true, locale: true, nodeId: true, field: true, value: true },
          })
        : Promise.resolve([]),
      compIds.length
        ? prisma.preset.findMany({ where: { id: { in: compIds } }, select: { id: true, tree: true } })
        : Promise.resolve([]),
    ]);

    for (const e of entries) {
      live.set(e.pageId, { versionId: e.versionId, doc: migrateDoc(e.version.doc), seq: e.version.seq });
    }
    const byPage = new Map<string, DraftTranslationRow[]>();
    for (const r of rows) {
      const list = byPage.get(r.pageId) ?? [];
      list.push(r);
      byPage.set(r.pageId, list);
    }
    const presetById = new Map(presets.map((x) => [x.id, x]));
    for (const p of pages) {
      const doc = docs.get(p.id)!;
      extras.set(p.id, {
        translations: countTranslationDrift(
          byPage.get(p.id) ?? [], release?.translations, p.id, localeCodes, new Set(Object.keys(doc.nodes)),
        ),
        components: countComponentDrift(
          componentIdsIn(doc).flatMap((id) => presetById.get(id) ?? []),
          release?.components,
        ),
      });
    }
  }

  return pages.map((p) => {
    const draft = { versionId: p.draftVersionId!, doc: docs.get(p.id)!, seq: p.draftVersion!.seq };
    const liveState = live.get(p.id) ?? null;
    return {
      page: { id: p.id, slug: p.slug, title: p.title, draftVersionId: p.draftVersionId! },
      live: liveState,
      draft,
      impact: publishImpact({
        live: liveState,
        draft,
        extra: extras.get(p.id) ?? { translations: 0, components: 0 },
      }),
    };
  });
}
