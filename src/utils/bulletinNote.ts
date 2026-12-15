// 주보 말씀노트 바로가기([#348]).
// 만나교회 주보는 WordPress 커스텀 글 타입 `jubo`로, 한 주 주보가 항목별 글(예배안내·말씀노트·
// 교회소식 …)로 나뉘어 같은 시각에 한꺼번에 올라온다. 설교 문서의 source_id는 그중 "예배안내"
// 글이고, 말씀노트는 같은 주의 별도 글이다(예: 예배안내 236634 ↔ 말씀노트 236637).
// 그래서 source_id 글의 게시 시각을 기준으로 같은 주의 "말씀노트" 글을 찾는다.
// 앱 안의 "묵상 노트"(사용자가 직접 쓰는 노트)와 헷갈리지 않도록 이름에 "주보"를 붙인다.

export const MANNA_SITE_ORIGIN = 'https://manna.or.kr';
export const BULLETIN_NOTE_TITLE = '말씀노트';
/** 같은 주 주보 글은 몇 초 차이로 올라온다. 주보 간격(7일)보다 충분히 작은 여유 범위. */
const SAME_BULLETIN_MAX_GAP_MS = 24 * 60 * 60 * 1000;

/** WordPress REST `jubo` 응답 중 앱이 쓰는 필드 */
export interface JuboPost {
  id: number;
  date: string; // 사이트 현지 시각, 예: "2026-12-11T14:02:51"
  title?: { rendered?: string };
  link?: string;
}

/** 숫자 게시글 ID인지 확인 후 정규화. 아니면(없음, QA용 mock-* 값 등) null. */
export function normalizePostId(sourceId: string | null | undefined): string | null {
  const id = sourceId?.trim();
  if (!id || !/^\d+$/.test(id)) return null;
  return id;
}

/** 게시글 ID → manna.or.kr 글 URL. 숫자 ID가 아니면 null. */
export function buildBulletinPostUrl(postId: string | number | null | undefined): string | null {
  const id = normalizePostId(postId == null ? null : String(postId));
  return id ? `${MANNA_SITE_ORIGIN}/?p=${id}` : null;
}

function parseWpDate(date: string): number {
  // 시간대 표기가 없는 현지 시각이지만, 두 글을 같은 방식으로 파싱해 차이만 비교하므로 무방하다.
  return Date.parse(date);
}

/**
 * source 글(예배안내)과 같은 주에 올라온 "말씀노트" 글을 고른다.
 * - 제목이 정확히 "말씀노트"
 * - 게시 시각 차이가 하루 이내
 * - 여러 개면 source 글 ID와 가장 가까운 것
 * 없으면 null.
 */
export function pickBulletinNotePost(source: JuboPost, candidates: JuboPost[]): JuboPost | null {
  const sourceTime = parseWpDate(source.date);
  if (Number.isNaN(sourceTime)) return null;

  let best: JuboPost | null = null;
  for (const c of candidates) {
    if (c.title?.rendered?.trim() !== BULLETIN_NOTE_TITLE) continue;
    const t = parseWpDate(c.date);
    if (Number.isNaN(t) || Math.abs(t - sourceTime) > SAME_BULLETIN_MAX_GAP_MS) continue;
    if (!best || Math.abs(c.id - source.id) < Math.abs(best.id - source.id)) best = c;
  }
  return best;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** 주보는 예배 1~2일 전(목·금·토)에 올라온다. 지난주 주보(7일 전)와 겹치지 않을 만큼만 넓게 본다. */
const NOTE_BEFORE_SERMON_MAX_MS = 4 * DAY_MS;
const NOTE_AFTER_SERMON_MAX_MS = 1 * DAY_MS;

/**
 * source_id를 모를 때(업데이트 전에 받아둔 캐시 등) 설교 날짜(YYYY-MM-DD)로 그 주 "말씀노트" 글을 고른다.
 * 설교일 4일 전 ~ 1일 후 사이에 올라온 글 중 설교일에 가장 가까운 것. 없으면 null.
 */
export function pickBulletinNotePostForDate(
  sermonDate: string | null | undefined,
  candidates: JuboPost[],
): JuboPost | null {
  if (!sermonDate || !/^\d{4}-\d{2}-\d{2}$/.test(sermonDate)) return null;
  const sermonTime = parseWpDate(`${sermonDate}T00:00:00`);
  if (Number.isNaN(sermonTime)) return null;

  let best: JuboPost | null = null;
  let bestGap = Infinity;
  for (const c of candidates) {
    if (c.title?.rendered?.trim() !== BULLETIN_NOTE_TITLE) continue;
    const t = parseWpDate(c.date);
    if (Number.isNaN(t)) continue;
    const diff = t - sermonTime;
    if (diff < -NOTE_BEFORE_SERMON_MAX_MS || diff > NOTE_AFTER_SERMON_MAX_MS) continue;
    if (Math.abs(diff) < bestGap) {
      best = c;
      bestGap = Math.abs(diff);
    }
  }
  return best;
}
