import {
  JuboPost,
  buildBulletinPostUrl,
  normalizePostId,
  pickBulletinNotePost,
  pickBulletinNotePostForDate,
} from '../src/utils/bulletinNote';

describe('normalizePostId / buildBulletinPostUrl', () => {
  it('숫자 게시글 ID로 주보 URL을 만든다', () => {
    expect(buildBulletinPostUrl('236637')).toBe('https://manna.or.kr/?p=236637');
    expect(buildBulletinPostUrl(236637)).toBe('https://manna.or.kr/?p=236637');
    expect(normalizePostId(' 236634 ')).toBe('236634');
  });

  it.each([undefined, null, '', '   ', 'mock-2026-W50_SUN_0950', '12a', '1/2'])(
    '게시글 ID가 아니면 null (%p)',
    value => {
      expect(buildBulletinPostUrl(value)).toBeNull();
      expect(normalizePostId(value)).toBeNull();
    },
  );
});

describe('pickBulletinNotePost', () => {
  const note = (id: number, date: string, title = '말씀노트'): JuboPost => ({
    id,
    date,
    title: { rendered: title },
  });
  // 2026-12-13 주 실제 데이터: 예배안내 236634, 말씀노트 236637 (같은 시각)
  const source: JuboPost = { id: 236634, date: '2026-12-11T14:02:51' };
  const recentNotes = [
    note(236637, '2026-12-11T14:02:51'),
    note(236112, '2026-12-05T17:08:27'),
    note(235367, '2026-11-28T14:59:30'),
  ];

  it('같은 주(같은 게시 시각)의 말씀노트 글을 고른다', () => {
    expect(pickBulletinNotePost(source, recentNotes)?.id).toBe(236637);
  });

  it('지난주 예배안내면 지난주 말씀노트를 고른다 (몇 초 차이 허용)', () => {
    const lastWeek: JuboPost = { id: 236109, date: '2026-12-05T17:08:25' };
    expect(pickBulletinNotePost(lastWeek, recentNotes)?.id).toBe(236112);
  });

  it('제목이 정확히 말씀노트가 아니면 제외한다', () => {
    expect(
      pickBulletinNotePost(source, [note(236637, '2026-12-11T14:02:51', '말씀노트 안내 영상')]),
    ).toBeNull();
  });

  it('같은 주 말씀노트가 아직 없으면 null (지난주 글로 잘못 가지 않음)', () => {
    expect(pickBulletinNotePost(source, recentNotes.slice(1))).toBeNull();
  });

  it('날짜를 해석할 수 없으면 null', () => {
    expect(pickBulletinNotePost({ id: 1, date: 'invalid' }, recentNotes)).toBeNull();
  });

  it('후보가 여럿이면 source ID와 가장 가까운 글', () => {
    const picked = pickBulletinNotePost(source, [
      note(236000, '2026-12-11T10:00:00'),
      note(236637, '2026-12-11T14:02:51'),
    ]);
    expect(picked?.id).toBe(236637);
  });
});

describe('pickBulletinNotePostForDate (source_id가 없을 때)', () => {
  const note = (id: number, date: string, title = '말씀노트'): JuboPost => ({
    id,
    date,
    title: { rendered: title },
  });
  // 실제 게시 시각: 금·토요일에 올라온다
  const notes = [
    note(236637, '2026-12-11T14:02:51'),
    note(236112, '2026-12-05T17:08:27'),
    note(235367, '2026-11-28T14:59:30'),
  ];

  it('주일 설교 날짜로 그 주 말씀노트를 고른다', () => {
    expect(pickBulletinNotePostForDate('2026-12-13', notes)?.id).toBe(236637);
    expect(pickBulletinNotePostForDate('2026-12-06', notes)?.id).toBe(236112);
  });

  it('토요일 예배 날짜도 같은 주 말씀노트 (같은 날 오후에 올라온 경우 포함)', () => {
    expect(pickBulletinNotePostForDate('2026-12-12', notes)?.id).toBe(236637);
    expect(pickBulletinNotePostForDate('2026-12-05', notes)?.id).toBe(236112);
  });

  it('이번 주 말씀노트가 아직 없으면 지난주 글로 가지 않고 null', () => {
    expect(pickBulletinNotePostForDate('2026-12-20', notes)).toBeNull();
    expect(pickBulletinNotePostForDate('2026-12-19', notes)).toBeNull();
  });

  it.each([undefined, null, '', '2026/12/13', 'abc'])('날짜가 올바르지 않으면 null (%p)', d => {
    expect(pickBulletinNotePostForDate(d, notes)).toBeNull();
  });

  it('제목이 말씀노트가 아니면 제외', () => {
    expect(pickBulletinNotePostForDate('2026-12-13', [note(1, '2026-12-11T14:02:51', '예배안내')])).toBeNull();
  });
});
