import { buildBulletinNoteUrl } from '../src/utils/bulletinNote';

describe('buildBulletinNoteUrl', () => {
  it('숫자 게시글 ID로 주보 URL을 만든다', () => {
    expect(buildBulletinNoteUrl('236637')).toBe('https://manna.or.kr/?p=236637');
  });

  it('앞뒤 공백은 무시한다', () => {
    expect(buildBulletinNoteUrl(' 236637 ')).toBe('https://manna.or.kr/?p=236637');
  });

  it.each([undefined, null, '', '   ', 'mock-2026-W50_SUN_0950', '12a', '1/2'])(
    '게시글 ID가 아니면 null (%p)',
    value => {
      expect(buildBulletinNoteUrl(value)).toBeNull();
    },
  );
});
