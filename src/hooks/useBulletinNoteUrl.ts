import { useEffect, useState } from 'react';
import { bulletinNoteCacheKey, resolveBulletinNoteUrl } from '../services/bulletinNoteService';
import { buildBulletinPostUrl } from '../utils/bulletinNote';
import logger from '../utils/logger';

/**
 * 주보 말씀노트 버튼이 열 URL([#348]).
 * 같은 주 말씀노트 글을 찾으면 그 URL, 찾는 중이거나 못 찾으면 주보 글(source_id) URL,
 * 그것도 없으면 null(버튼 비활성).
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

  if (resolved && resolved.key === key) return resolved.url;
  return buildBulletinPostUrl(sourceId);
}
