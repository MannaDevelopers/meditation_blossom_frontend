import { useEffect, useState } from 'react';
import { bulletinNoteCacheKey, resolveBulletinNoteUrl } from '../services/bulletinNoteService';
import logger from '../utils/logger';

/**
 * 주보 말씀노트 버튼이 열 URL([#348]).
 * 같은 주 말씀노트 글을 찾으면 그 URL, 찾는 중이거나 못 찾으면 null(버튼 비활성).
 * source_id 글로 대신 열지 않는다 — 예배시간 '전체'에선 source_id가 설교 글이라 엉뚱한
 * 설교 페이지가 열렸다.
 */
export function useBulletinNoteUrl(
  sourceId: string | null | undefined,
  sermonDate: string | null | undefined,
): string | null {
  const [resolved, setResolved] = useState<{ key: string; url: string } | null>(null);
  const key = bulletinNoteCacheKey({ sourceId, sermonDate });

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    resolveBulletinNoteUrl({ sourceId, sermonDate })
      .then(url => {
        if (!cancelled && url) setResolved({ key, url });
      })
      .catch(e => logger.warn('useBulletinNoteUrl: resolve failed', e));
    return () => {
      cancelled = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key가 sourceId/sermonDate를 대표한다

  return resolved && resolved.key === key ? resolved.url : null;
}
