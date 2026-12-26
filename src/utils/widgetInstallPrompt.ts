// [ISSUE-356] 위젯 설치 안내의 노출·숨김 규칙. 화면과 분리된 순수 함수만 둔다.
//
// | 상황                  | 첫 실행 팝업 | 메인 안내 카드        | 설정 항목      |
// |-----------------------|--------------|-----------------------|----------------|
// | 첫 실행, 위젯 없음     | 한 번 보임    | 팝업을 닫은 뒤부터 보임 | 보임           |
// | 카드의 ✕ 1회           | -            | 14일 동안 숨김         | 보임           |
// | 카드의 ✕ 2회           | -            | 영구 숨김              | 보임           |
// | 위젯 설치 확인됨        | 안 뜸        | 숨김                   | '추가됨'       |
// | 위젯을 지운 뒤          | 안 뜸        | 다시 안 보임           | 화살표로 돌아옴 |

export const CARD_SNOOZE_DAYS = 14;
export const CARD_MAX_DISMISSALS = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface WidgetInstallPromptState {
  /** 첫 실행 팝업을 이미 보여줬는지 (이 기능이 들어간 버전 기준. 기존 사용자도 한 번 본다) */
  promptShown: boolean;
  /** 메인 안내 카드의 ✕를 누른 횟수 */
  cardDismissCount: number;
  /** 마지막으로 ✕를 누른 때 (epoch ms) */
  cardLastDismissedAt: number | null;
  /** 위젯이 한 번이라도 설치된 것을 확인했는지. 지운 사용자에게 다시 권하지 않으려고 둔다 */
  everInstalled: boolean;
}

export const INITIAL_WIDGET_INSTALL_PROMPT_STATE: WidgetInstallPromptState = {
  promptShown: false,
  cardDismissCount: 0,
  cardLastDismissedAt: null,
  everInstalled: false,
};

/** 저장값이 깨졌거나 옛 모양이어도 안전하게 쓰도록 필드별로 검사해 채운다. */
export function normalizeWidgetInstallPromptState(raw: unknown): WidgetInstallPromptState {
  if (!raw || typeof raw !== 'object') {
    return { ...INITIAL_WIDGET_INSTALL_PROMPT_STATE };
  }
  const value = raw as Record<string, unknown>;
  const count = typeof value.cardDismissCount === 'number' && value.cardDismissCount > 0
    ? Math.floor(value.cardDismissCount)
    : 0;
  return {
    promptShown: value.promptShown === true,
    cardDismissCount: count,
    cardLastDismissedAt: typeof value.cardLastDismissedAt === 'number' ? value.cardLastDismissedAt : null,
    everInstalled: value.everInstalled === true,
  };
}

/**
 * 첫 실행 팝업을 띄울지. installedCount가 null이면(아직 확인 전이거나 확인 실패) 띄우지 않는다.
 */
export function shouldShowFirstLaunchPrompt(
  state: WidgetInstallPromptState,
  installedCount: number | null,
): boolean {
  if (installedCount === null) return false;
  return !state.promptShown && !state.everInstalled && installedCount === 0;
}

/** 메인 화면 탭 바 아래 안내 카드를 보여줄지. */
export function shouldShowMainCard(
  state: WidgetInstallPromptState,
  installedCount: number | null,
  now: number,
): boolean {
  if (installedCount === null || installedCount > 0) return false;
  if (!state.promptShown || state.everInstalled) return false;
  if (state.cardDismissCount >= CARD_MAX_DISMISSALS) return false;
  if (state.cardDismissCount > 0) {
    if (state.cardLastDismissedAt === null) return false;
    return now - state.cardLastDismissedAt >= CARD_SNOOZE_DAYS * DAY_MS;
  }
  return true;
}

export function markPromptShown(state: WidgetInstallPromptState): WidgetInstallPromptState {
  return state.promptShown ? state : { ...state, promptShown: true };
}

export function applyCardDismiss(state: WidgetInstallPromptState, now: number): WidgetInstallPromptState {
  return { ...state, cardDismissCount: state.cardDismissCount + 1, cardLastDismissedAt: now };
}

/** 설치 확인 결과를 상태에 반영한다. 한 번 설치를 본 뒤에는 지워도 everInstalled가 남는다. */
export function applyInstalledCount(
  state: WidgetInstallPromptState,
  installedCount: number,
): WidgetInstallPromptState {
  if (installedCount > 0 && !state.everInstalled) {
    return { ...state, everInstalled: true };
  }
  return state;
}

/**
 * iOS: 앱이 다시 열릴 때 처음으로 설치가 확인되면 토스트를 띄운다.
 * 이전 확인에서 0개였고 이번에 1개 이상이면 true.
 */
export function isNewlyInstalled(previousCount: number | null, currentCount: number): boolean {
  return previousCount === 0 && currentCount > 0;
}

/**
 * 조건이 참이 될 때까지 기다린다(최대 timeoutMs). 조건이 참이 되면 true, 시간이 다 되면 false.
 * 첫 실행 팝업을 콘텐츠 로딩·알림 권한 창 뒤로 미루는 데 쓴다.
 */
export async function waitUntil(
  condition: () => Promise<boolean> | boolean,
  { intervalMs, timeoutMs, isCancelled }: { intervalMs: number; timeoutMs: number; isCancelled?: () => boolean },
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (isCancelled?.()) return false;
    if (await condition()) return true;
    if (Date.now() + intervalMs > deadline) return false;
    await new Promise<void>(resolve => setTimeout(resolve, intervalMs));
  }
}
