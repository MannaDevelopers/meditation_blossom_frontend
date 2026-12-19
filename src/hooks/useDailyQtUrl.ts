import { useEffect, useState } from 'react';
import { resolveDailyQtUrl } from '../services/dailyQtService';
import { QT_ARCHIVE_URL } from '../utils/dailyQt';
import logger from '../utils/logger';

/**
 * 매일 만나 "오늘 QT" 버튼이 열 URL([#352]).
 * 그날 QT 글을 찾으면 그 URL, 찾는 중이거나 못 찾으면 전체 QT 페이지 URL.
 */
export function useDailyQtUrl(qtDate: string | null | undefined): string {
  const [resolved, setResolved] = useState<{ date: string; url: string } | null>(null);

  useEffect(() => {
    if (!qtDate) return;
    let cancelled = false;
    resolveDailyQtUrl(qtDate)
      .then(url => {
        if (!cancelled && url) setResolved({ date: qtDate, url });
      })
      .catch(e => logger.warn('useDailyQtUrl: resolve failed', e));
    return () => {
      cancelled = true;
    };
  }, [qtDate]);

  if (resolved && resolved.date === qtDate) return resolved.url;
  return QT_ARCHIVE_URL;
}
