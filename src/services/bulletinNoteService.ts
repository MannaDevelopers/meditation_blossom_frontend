import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BULLETIN_NOTE_TITLE,
  JuboPost,
  MANNA_SITE_ORIGIN,
  buildBulletinPostUrl,
  normalizePostId,
  pickBulletinNotePost,
} from '../utils/bulletinNote';
import logger from '../utils/logger';

// source_id → 말씀노트 URL 매핑 캐시. 한 주에 한 번만 사이트를 조회하도록 최근 결과 하나만 보관한다.
export const BULLETIN_NOTE_CACHE_KEY = 'bulletin_note_url_cache';
const REQUEST_TIMEOUT_MS = 8000;
const JUBO_API = `${MANNA_SITE_ORIGIN}/wp-json/wp/v2/jubo`;

interface CacheEntry {
  sourceId: string;
  url: string;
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

async function readCache(sourceId: string): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(BULLETIN_NOTE_CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    return entry.sourceId === sourceId ? entry.url : null;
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
 * 설교 source_id(주보 "예배안내" 글)로 같은 주 "말씀노트" 글 URL을 찾는다([#348]).
 * 백엔드 변경 없이 manna.or.kr WordPress REST API(`jubo` 글 타입)를 직접 조회한다.
 * 찾지 못하거나 네트워크 오류면 null — 호출부가 주보 글(source_id)로 대신 연다.
 */
export async function resolveBulletinNoteUrl(
  sourceId: string | null | undefined,
): Promise<string | null> {
  const id = normalizePostId(sourceId);
  if (!id) return null;

  const cached = await readCache(id);
  if (cached) return cached;

  try {
    const source = await fetchJson<JuboPost>(`${JUBO_API}/${id}?_fields=id,date`);
    const candidates = await fetchJson<JuboPost[]>(
      `${JUBO_API}?search=${encodeURIComponent(BULLETIN_NOTE_TITLE)}&per_page=10&_fields=id,date,title`,
    );
    const note = pickBulletinNotePost(source, candidates);
    const url = note ? buildBulletinPostUrl(note.id) : null;
    if (url) await writeCache({ sourceId: id, url });
    else logger.warn(`bulletinNote: no 말씀노트 post found near source ${id}`);
    return url;
  } catch (e) {
    // 사이트 장애·오프라인은 흔한 상황이라 error가 아닌 warn으로 남긴다.
    logger.warn('bulletinNote: lookup failed', e);
    return null;
  }
}
