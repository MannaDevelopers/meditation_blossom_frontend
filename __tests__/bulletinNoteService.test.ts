import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BULLETIN_NOTE_CACHE_KEY,
  bulletinNoteCacheKey,
  resolveBulletinNoteUrl,
} from '../src/services/bulletinNoteService';

const SOURCE = { id: 236634, date: '2026-12-11T14:02:51' };
const NOTES = [
  { id: 236637, date: '2026-12-11T14:02:51', title: { rendered: '말씀노트' } },
  { id: 236112, date: '2026-12-05T17:08:27', title: { rendered: '말씀노트' } },
];

function mockFetchByUrl(routes: { search?: unknown; source?: unknown }) {
  const fetchMock = jest.fn(async (url: string) => {
    const body = url.includes('?search=') ? routes.search : routes.source;
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('bulletinNoteCacheKey', () => {
  it('source_id 우선, 없으면 날짜, 둘 다 없으면 null', () => {
    expect(bulletinNoteCacheKey({ sourceId: '236634', sermonDate: '2026-12-13' })).toBe('p:236634');
    expect(bulletinNoteCacheKey({ sourceId: 'mock-x', sermonDate: '2026-12-13' })).toBe('date:2026-12-13');
    expect(bulletinNoteCacheKey({})).toBeNull();
  });
});

describe('resolveBulletinNoteUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  });

  it('source_id 글 시각으로 같은 주 말씀노트를 찾아 URL을 돌려주고 캐시한다', async () => {
    const fetchMock = mockFetchByUrl({ search: NOTES, source: SOURCE });

    await expect(
      resolveBulletinNoteUrl({ sourceId: '236634', sermonDate: '2026-12-13' }),
    ).resolves.toBe('https://manna.or.kr/?p=236637');

    expect(fetchMock.mock.calls.map(c => c[0])).toContain(
      'https://manna.or.kr/wp-json/wp/v2/jubo/236634?_fields=id,date',
    );
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      BULLETIN_NOTE_CACHE_KEY,
      JSON.stringify({ key: 'p:236634', url: 'https://manna.or.kr/?p=236637' }),
    );
  });

  it('source_id가 없으면(업데이트 전 캐시) 설교 날짜로 찾는다', async () => {
    const fetchMock = mockFetchByUrl({ search: NOTES });

    await expect(resolveBulletinNoteUrl({ sermonDate: '2026-12-13' })).resolves.toBe(
      'https://manna.or.kr/?p=236637',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('source_id가 주보 글이 아니면(예배시간 전체의 설교 글 ID → jubo 404) 설교 날짜로 찾는다', async () => {
    mockFetchByUrl({ search: NOTES }); // source 조회는 404
    await expect(
      resolveBulletinNoteUrl({ sourceId: '237108', sermonDate: '2026-12-13' }),
    ).resolves.toBe('https://manna.or.kr/?p=236637');
  });

  it('source_id가 주보 글이 아니고 날짜로도 못 찾으면 null', async () => {
    mockFetchByUrl({ search: NOTES });
    await expect(
      resolveBulletinNoteUrl({ sourceId: '237918', sermonDate: '2026-12-27' }),
    ).resolves.toBeNull();
  });

  it('source 기준으로 못 찾으면 날짜 기준으로 한 번 더 찾는다', async () => {
    mockFetchByUrl({ search: NOTES, source: { id: 1, date: '2020-01-01T00:00:00' } });
    await expect(
      resolveBulletinNoteUrl({ sourceId: '1', sermonDate: '2026-12-13' }),
    ).resolves.toBe('https://manna.or.kr/?p=236637');
  });

  it('같은 키 캐시가 있으면 네트워크를 쓰지 않는다', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify({ key: 'p:236634', url: 'https://manna.or.kr/?p=236637' }),
    );
    const fetchMock = mockFetchByUrl({});

    await expect(resolveBulletinNoteUrl({ sourceId: '236634' })).resolves.toBe(
      'https://manna.or.kr/?p=236637',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('다른 주 캐시는 무시하고 새로 조회한다', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify({ key: 'p:236109', url: 'https://manna.or.kr/?p=236112' }),
    );
    mockFetchByUrl({ search: NOTES, source: SOURCE });

    await expect(resolveBulletinNoteUrl({ sourceId: '236634' })).resolves.toBe(
      'https://manna.or.kr/?p=236637',
    );
  });

  it('그 주 말씀노트가 없으면 null이고 캐시하지 않는다', async () => {
    mockFetchByUrl({ search: NOTES.slice(1), source: SOURCE });

    await expect(
      resolveBulletinNoteUrl({ sourceId: '236634', sermonDate: '2026-12-13' }),
    ).resolves.toBeNull();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it('네트워크 오류면 null', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    await expect(resolveBulletinNoteUrl({ sourceId: '236634' })).resolves.toBeNull();
  });

  it('source_id도 날짜도 없으면 조회하지 않는다', async () => {
    const fetchMock = mockFetchByUrl({});
    await expect(resolveBulletinNoteUrl({ sourceId: 'mock-x' })).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
