import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildBulletinPostUrl } from '../utils/bulletinNote';
import { QtPost, buildQtDayQueryUrl, pickQtPostForDate } from '../utils/dailyQt';
import logger from '../utils/logger';

// QT 날짜 → 그날 QT 글 URL 캐시. 하루에 한 번만 사이트를 조회하도록 최근 결과 하나만 보관한다.
export const DAILY_QT_CACHE_KEY = 'daily_qt_url_cache';
const REQUEST_TIMEOUT_MS = 8000;

interface CacheEntry {
  date: string;
  url: string;
}

async function readCache(date: string): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_QT_CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    return entry.date === date ? entry.url : null;
  } catch (e) {
    logger.warn('dailyQt: cache read failed', e);
    return null;
  }
}

async function writeCache(entry: CacheEntry): Promise<void> {
  try {
    await AsyncStorage.setItem(DAILY_QT_CACHE_KEY, JSON.stringify(entry));
  } catch (e) {
    logger.warn('dailyQt: cache write failed', e);
  }
}

/**
 * QT 날짜(YYYY-MM-DD)에 게시된 manna.or.kr QT 글 URL을 찾는다([#352]).
 * 백엔드 변경 없이 WordPress REST API(`tree` 글 타입)를 직접 조회한다.
 * 그날 글이 아직 없거나(05:30 게시 전 등) 네트워크 오류면 null — 호출부가 전체 QT 페이지로 대신 연다.
 * 못 찾은 결과는 캐시하지 않아, 나중에 글이 올라오면 다시 찾는다.
 */
export async function resolveDailyQtUrl(date: string | null | undefined): Promise<string | null> {
  const queryUrl = buildQtDayQueryUrl(date);
  if (!queryUrl || !date) return null;

  const cached = await readCache(date);
  if (cached) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(queryUrl, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${queryUrl}`);
    const posts = (await res.json()) as QtPost[];
    const post = Array.isArray(posts) ? pickQtPostForDate(date, posts) : null;
    const url = post ? buildBulletinPostUrl(post.id) : null;
    if (url) await writeCache({ date, url });
    else logger.warn(`dailyQt: no QT post found for ${date}`);
    return url;
  } catch (e) {
    // 사이트 장애·오프라인은 흔한 상황이라 error가 아닌 warn으로 남긴다.
    logger.warn('dailyQt: lookup failed', e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
