import { useEffect, useState } from 'react';
import { resolveBulletinNoteUrl } from '../services/bulletinNoteService';
import { buildBulletinPostUrl } from '../utils/bulletinNote';
import logger from '../utils/logger';

/**
 * 주보 말씀노트 버튼이 열 URL([#348]).
 * 같은 주 말씀노트 글을 찾으면 그 URL, 찾는 중이거나 못 찾으면 주보 글(source_id) URL,
 * source_id가 없으면 null(버튼 비활성).
 */
export function useBulletinNoteUrl(sourceId: string | null | undefined): string | null {
  const [noteUrl, setNoteUrl] = useState<{ sourceId: string; url: string } | null>(null);

  useEffect(() => {
    if (!sourceId) return;
    let cancelled = false;
    resolveBulletinNoteUrl(sourceId)
      .then(url => {
        if (!cancelled && url) setNoteUrl({ sourceId, url });
      })
      .catch(e => logger.warn('useBulletinNoteUrl: resolve failed', e));
    return () => {
      cancelled = true;
    };
  }, [sourceId]);

  if (noteUrl && noteUrl.sourceId === sourceId) return noteUrl.url;
  return buildBulletinPostUrl(sourceId);
}
