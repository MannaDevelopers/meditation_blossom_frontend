import AsyncStorage from '@react-native-async-storage/async-storage';
import { QT_ARCHIVE_URL, buildQtDayQueryUrl, pickQtPostForDate } from '../src/utils/dailyQt';
import { DAILY_QT_CACHE_KEY, resolveDailyQtUrl } from '../src/services/dailyQtService';

// 2026-12 실제 데이터: 12/20 주일 "Week 51" = 236062, 12/19 = 236061 (매일 05:30 KST 게시)
const POSTS = [
  { id: 236062, date: '2026-12-20T05:30:00' },
  { id: 236061, date: '2026-12-19T05:30:00' },
];

describe('buildQtDayQueryUrl', () => {
  it('QT 날짜 하루 범위로 tree 글을 조회한다', () => {
    expect(buildQtDayQueryUrl('2026-12-20')).toBe(
      'https://manna.or.kr/wp-json/wp/v2/tree?after=2026-12-20T00:00:00&before=2026-12-20T23:59:59&per_page=5&_fields=id,date',
    );
  });

  it.each([undefined, null, '', '2026/12/20', '20261220'])('날짜 형식이 아니면 null (%p)', d => {
    expect(buildQtDayQueryUrl(d)).toBeNull();
  });

  it('전체 QT 페이지는 ?p=79', () => {
    expect(QT_ARCHIVE_URL).toBe('https://manna.or.kr/?p=79');
  });
});

describe('pickQtPostForDate', () => {
  it('게시 날짜가 같은 글을 고른다', () => {
    expect(pickQtPostForDate('2026-12-20', POSTS)?.id).toBe(236062);
    expect(pickQtPostForDate('2026-12-19', POSTS)?.id).toBe(236061);
  });

  it('그날 글이 없으면 null (다른 날 글로 가지 않음)', () => {
    expect(pickQtPostForDate('2026-12-21', POSTS)).toBeNull();
    expect(pickQtPostForDate('2026-12-20', [])).toBeNull();
    expect(pickQtPostForDate(undefined, POSTS)).toBeNull();
  });
});

describe('resolveDailyQtUrl', () => {
  const mockFetch = (body: unknown, ok = true) => {
    const fn = jest.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body }));
    global.fetch = fn as unknown as typeof fetch;
    return fn;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  });

  it('그날 QT 글 URL을 돌려주고 캐시한다', async () => {
    const fetchMock = mockFetch([POSTS[0]]);
    await expect(resolveDailyQtUrl('2026-12-20')).resolves.toBe('https://manna.or.kr/?p=236062');
    expect(fetchMock).toHaveBeenCalledWith(buildQtDayQueryUrl('2026-12-20'), expect.anything());
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      DAILY_QT_CACHE_KEY,
      JSON.stringify({ date: '2026-12-20', url: 'https://manna.or.kr/?p=236062' }),
    );
  });

  it('같은 날짜 캐시가 있으면 사이트를 조회하지 않는다', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify({ date: '2026-12-20', url: 'https://manna.or.kr/?p=236062' }),
    );
    const fetchMock = mockFetch([]);
    await expect(resolveDailyQtUrl('2026-12-20')).resolves.toBe('https://manna.or.kr/?p=236062');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('그날 글이 없으면 null이고 캐시하지 않는다', async () => {
    mockFetch([]);
    await expect(resolveDailyQtUrl('2026-12-21')).resolves.toBeNull();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it('사이트 오류면 null', async () => {
    mockFetch({}, false);
    await expect(resolveDailyQtUrl('2026-12-20')).resolves.toBeNull();
  });

  it('날짜가 없으면 조회하지 않는다', async () => {
    const fetchMock = mockFetch([]);
    await expect(resolveDailyQtUrl(undefined)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
