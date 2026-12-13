import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BULLETIN_NOTE_CACHE_KEY,
  resolveBulletinNoteUrl,
} from '../src/services/bulletinNoteService';

const SOURCE = { id: 236634, date: '2026-12-11T14:02:51' };
const NOTES = [
  { id: 236637, date: '2026-12-11T14:02:51', title: { rendered: '말씀노트' } },
  { id: 236112, date: '2026-12-05T17:08:27', title: { rendered: '말씀노트' } },
];

function mockFetchResponses(...bodies: unknown[]) {
  const fetchMock = jest.fn();
  for (const body of bodies) {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => body });
  }
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('resolveBulletinNoteUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  });

  it('source 글 시각으로 같은 주 말씀노트를 찾아 URL을 돌려주고 캐시한다', async () => {
    const fetchMock = mockFetchResponses(SOURCE, NOTES);

    await expect(resolveBulletinNoteUrl('236634')).resolves.toBe('https://manna.or.kr/?p=236637');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://manna.or.kr/wp-json/wp/v2/jubo/236634?_fields=id,date',
    );
    expect(fetchMock.mock.calls[1][0]).toContain('/wp-json/wp/v2/jubo?search=');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      BULLETIN_NOTE_CACHE_KEY,
      JSON.stringify({ sourceId: '236634', url: 'https://manna.or.kr/?p=236637' }),
    );
  });

  it('같은 source_id 캐시가 있으면 네트워크를 쓰지 않는다', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify({ sourceId: '236634', url: 'https://manna.or.kr/?p=236637' }),
    );
    const fetchMock = mockFetchResponses();

    await expect(resolveBulletinNoteUrl('236634')).resolves.toBe('https://manna.or.kr/?p=236637');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('다른 주 캐시는 무시하고 새로 조회한다', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify({ sourceId: '236109', url: 'https://manna.or.kr/?p=236112' }),
    );
    const fetchMock = mockFetchResponses(SOURCE, NOTES);

    await expect(resolveBulletinNoteUrl('236634')).resolves.toBe('https://manna.or.kr/?p=236637');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('같은 주 말씀노트가 없으면 null이고 캐시하지 않는다', async () => {
    mockFetchResponses(SOURCE, NOTES.slice(1));

    await expect(resolveBulletinNoteUrl('236634')).resolves.toBeNull();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it('네트워크/HTTP 오류면 null', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 }) as unknown as typeof fetch;
    await expect(resolveBulletinNoteUrl('236634')).resolves.toBeNull();

    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    await expect(resolveBulletinNoteUrl('236634')).resolves.toBeNull();
  });

  it('숫자 ID가 아니면 조회하지 않는다', async () => {
    const fetchMock = mockFetchResponses();
    await expect(resolveBulletinNoteUrl('mock-2026-W50_SUN_0950')).resolves.toBeNull();
    await expect(resolveBulletinNoteUrl(undefined)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
