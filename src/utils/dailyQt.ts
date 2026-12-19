// 매일 만나 "오늘 QT" 바로가기([#352]).
// manna.or.kr의 매일 QT 글은 WordPress 커스텀 글 타입 `tree`(REST `/wp-json/wp/v2/tree`, 링크는 /QT/…)로,
// 하루 한 편이 그날 05:30(KST)에 게시된다(예: 2026-12-20 "Week 51 은혜가 있어서 삽니다" = 236062).
// 그래서 QT 날짜(YYYY-MM-DD)로 그날 게시된 `tree` 글을 찾고, 없으면 전체 QT 페이지로 보낸다.

import { MANNA_SITE_ORIGIN } from './bulletinNote';

export const QT_API = `${MANNA_SITE_ORIGIN}/wp-json/wp/v2/tree`;
/** 그날 QT 글이 없을 때 여는 전체 QT 목록 페이지 */
export const QT_ARCHIVE_URL = `${MANNA_SITE_ORIGIN}/?p=79`;

/** WordPress REST `tree` 응답 중 앱이 쓰는 필드 */
export interface QtPost {
  id: number;
  date: string; // 사이트 현지(KST) 시각, 예: "2026-12-20T05:30:00"
}

function isQtDate(date: string | null | undefined): date is string {
  return Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date));
}

/**
 * 그날(사이트 현지 날짜) 게시된 QT 글을 찾는 REST URL. 날짜 형식이 아니면 null.
 * WordPress의 after/before는 사이트 시간대 기준으로 비교하므로 QT 날짜를 그대로 쓴다.
 */
export function buildQtDayQueryUrl(date: string | null | undefined): string | null {
  if (!isQtDate(date)) return null;
  return `${QT_API}?after=${date}T00:00:00&before=${date}T23:59:59&per_page=5&_fields=id,date`;
}

/** 게시 날짜가 QT 날짜와 같은 글을 고른다(여러 개면 가장 이른 글). 없으면 null. */
export function pickQtPostForDate(date: string | null | undefined, posts: QtPost[]): QtPost | null {
  if (!isQtDate(date)) return null;
  let best: QtPost | null = null;
  for (const p of posts) {
    if (typeof p?.id !== 'number' || typeof p.date !== 'string') continue;
    if (!p.date.startsWith(date)) continue;
    if (!best || p.date < best.date) best = p;
  }
  return best;
}
