// 주보 말씀노트 바로가기([#348]).
// 만나교회 주보 게시글(manna.or.kr/?p=<게시글ID>) 본문에 매주 말씀노트가 함께 올라온다.
// 설교 문서의 source_id가 바로 그 게시글 ID라서 백엔드 변경 없이 URL을 만들 수 있다.
// 앱 안의 "묵상 노트"(사용자가 직접 쓰는 노트)와 헷갈리지 않도록 이름에 "주보"를 붙인다.

const BULLETIN_POST_BASE_URL = 'https://manna.or.kr/?p=';

/**
 * source_id → 주보 게시글 URL. 숫자 게시글 ID가 아니면(없음, QA용 mock-* 값 등) null을 돌려
 * 화면이 버튼을 비활성 상태로 표시하게 한다.
 */
export function buildBulletinNoteUrl(sourceId: string | null | undefined): string | null {
  const id = sourceId?.trim();
  if (!id || !/^\d+$/.test(id)) return null;
  return `${BULLETIN_POST_BASE_URL}${id}`;
}
