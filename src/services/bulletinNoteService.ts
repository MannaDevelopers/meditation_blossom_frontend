import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BULLETIN_NOTE_TITLE,
  JuboPost,
  MANNA_SITE_ORIGIN,
  buildBulletinPostUrl,
  normalizePostId,
  pickBulletinNotePost,
  pickBulletinNotePostForDate,
} from '../utils/bulletinNote';
import logger from '../utils/logger';

// 설교(source_id 또는 날짜) → 말씀노트 URL 매핑 캐시. 한 주에 한 번만 사이트를 조회하도록 최근 결과 하나만 보관한다.
export const BULLETIN_NOTE_CACHE_KEY = 'bulletin_note_url_cache';
const REQUEST_TIMEOUT_MS = 8000;
const JUBO_API = `${MANNA_SITE_ORIGIN}/wp-json/wp/v2/jubo`;

export interface BulletinNoteQuery {
  sourceId?: string | null;
  sermonDate?: string | null;
}

interface CacheEntry {
  key: string;
  url: string;
}

/** 캐시 키. source_id가 있으면 그것으로, 없으면 설교 날짜로 구분한다. 둘 다 없으면 조회하지 않는다. */
export function bulletinNoteCacheKey({ sourceId, sermonDate }: BulletinNoteQuery): string | null {
  const id = normalizePostId(sourceId);
  if (id) return `p:${id}`;
  return sermonDate ? `date:${sermonDate}` : null;
}

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function readCache(key: string): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(BULLETIN_NOTE_CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    return entry.key === key ? entry.url : null;
  } catch (e) {
    logger.warn('bulletinNote: cache read failed', e);
    return null;
  }
}

async function writeCache(entry: CacheEntry): Promise<void> {
  try {
    await AsyncStorage.setItem(BULLETIN_NOTE_CACHE_KEY, JSON.stringify(entry));
  } catch (e) {
    logger.warn('bulletinNote: cache write failed', e);
  }
}

/**
 * 설교의 같은 주 주보 "말씀노트" 글 URL을 찾는다([#348]).
 * 백엔드 변경 없이 manna.or.kr WordPress REST API(`jubo` 글 타입)를 직접 조회한다.
 * 1) source_id가 주보 "예배안내" 글이면 그 글의 게시 시각과 같은 주의 말씀노트
 * 2) 못 찾았거나 source_id가 없거나 주보 글이 아니면(예배시간 '전체'의 설교 글 ID, 업데이트 전 캐시 등)
 *    설교 날짜 기준으로 그 주 말씀노트
 * 찾지 못하거나 네트워크 오류면 null.
 */
export async function resolveBulletinNoteUrl(query: BulletinNoteQuery): Promise<string | null> {
  const key = bulletinNoteCacheKey(query);
  if (!key) return null;

  const cached = await readCache(key);
  if (cached) return cached;

  try {
    const candidates = await fetchJson<JuboPost[]>(
      `${JUBO_API}?search=${encodeURIComponent(BULLETIN_NOTE_TITLE)}&per_page=10&_fields=id,date,title`,
    );

    let note: JuboPost | null = null;
    const id = normalizePostId(query.sourceId);
    if (id) {
      // 예배시간 '전체'(레거시 sermons 컬렉션)의 source_id는 주보가 아니라 설교(`sermon` 글 타입)
      // 글 ID라서 jubo API가 404를 준다. 그때는 실패로 끝내지 않고 아래 날짜 기준으로 찾는다.
      try {
        const source = await fetchJson<JuboPost>(`${JUBO_API}/${id}?_fields=id,date`);
        note = pickBulletinNotePost(source, candidates);
      } catch (e) {
        logger.warn(`bulletinNote: source ${id} is not a jubo post, falling back to sermon date`, e);
      }
    }
    if (!note) note = pickBulletinNotePostForDate(query.sermonDate, candidates);

    const url = note ? buildBulletinPostUrl(note.id) : null;
    if (url) await writeCache({ key, url });
    else logger.warn(`bulletinNote: no 말씀노트 post found for ${key}`);
    return url;
  } catch (e) {
    // 사이트 장애·오프라인은 흔한 상황이라 error가 아닌 warn으로 남긴다.
    logger.warn('bulletinNote: lookup failed', e);
    return null;
  }
}
