import {
  applyCardDismiss,
  applyInstalledCount,
  CARD_SNOOZE_DAYS,
  INITIAL_WIDGET_INSTALL_PROMPT_STATE,
  isNewlyInstalled,
  markPromptShown,
  normalizeWidgetInstallPromptState,
  shouldShowFirstLaunchPrompt,
  shouldShowMainCard,
  waitUntil,
  WidgetInstallPromptState,
} from '../src/utils/widgetInstallPrompt';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const initial = (): WidgetInstallPromptState => ({ ...INITIAL_WIDGET_INSTALL_PROMPT_STATE });

describe('widgetInstallPrompt [ISSUE-356]', () => {
  describe('shouldShowFirstLaunchPrompt', () => {
    it('처음 실행이고 위젯이 없으면 띄운다', () => {
      expect(shouldShowFirstLaunchPrompt(initial(), 0)).toBe(true);
    });

    it('설치 여부를 아직 모르면 띄우지 않는다', () => {
      expect(shouldShowFirstLaunchPrompt(initial(), null)).toBe(false);
    });

    it('위젯이 이미 있으면 띄우지 않는다', () => {
      expect(shouldShowFirstLaunchPrompt(initial(), 1)).toBe(false);
    });

    it('한 번 보여준 뒤에는 다시 띄우지 않는다', () => {
      expect(shouldShowFirstLaunchPrompt(markPromptShown(initial()), 0)).toBe(false);
    });

    it('위젯을 지운 사용자에게는 띄우지 않는다', () => {
      const removed = applyInstalledCount(initial(), 1);
      expect(shouldShowFirstLaunchPrompt(removed, 0)).toBe(false);
    });
  });

  describe('shouldShowMainCard', () => {
    const afterPrompt = () => markPromptShown(initial());

    it('팝업을 보기 전에는 보이지 않는다', () => {
      expect(shouldShowMainCard(initial(), 0, NOW)).toBe(false);
    });

    it('팝업을 닫은 뒤 위젯이 없으면 보인다', () => {
      expect(shouldShowMainCard(afterPrompt(), 0, NOW)).toBe(true);
    });

    it('위젯이 있거나 설치 여부를 모르면 보이지 않는다', () => {
      expect(shouldShowMainCard(afterPrompt(), 2, NOW)).toBe(false);
      expect(shouldShowMainCard(afterPrompt(), null, NOW)).toBe(false);
    });

    it('✕ 1회면 14일 동안 숨기고 그 뒤 다시 보인다', () => {
      const dismissed = applyCardDismiss(afterPrompt(), NOW);
      expect(shouldShowMainCard(dismissed, 0, NOW + 1)).toBe(false);
      expect(shouldShowMainCard(dismissed, 0, NOW + (CARD_SNOOZE_DAYS * DAY) - 1)).toBe(false);
      expect(shouldShowMainCard(dismissed, 0, NOW + CARD_SNOOZE_DAYS * DAY)).toBe(true);
    });

    it('✕ 2회면 영구히 숨긴다', () => {
      const twice = applyCardDismiss(applyCardDismiss(afterPrompt(), NOW), NOW + 20 * DAY);
      expect(twice.cardDismissCount).toBe(2);
      expect(shouldShowMainCard(twice, 0, NOW + 365 * DAY)).toBe(false);
    });

    it('위젯을 지운 사용자에게는 다시 보이지 않는다', () => {
      const removed = applyInstalledCount(afterPrompt(), 1);
      expect(shouldShowMainCard(removed, 0, NOW)).toBe(false);
    });
  });

  describe('applyInstalledCount', () => {
    it('설치가 확인되면 everInstalled를 남기고, 0개가 와도 지우지 않는다', () => {
      const installed = applyInstalledCount(initial(), 1);
      expect(installed.everInstalled).toBe(true);
      expect(applyInstalledCount(installed, 0).everInstalled).toBe(true);
    });

    it('바뀐 것이 없으면 같은 객체를 돌려준다(불필요한 저장 방지)', () => {
      const state = initial();
      expect(applyInstalledCount(state, 0)).toBe(state);
      const shown = markPromptShown(state);
      expect(markPromptShown(shown)).toBe(shown);
    });
  });

  describe('normalizeWidgetInstallPromptState', () => {
    it('저장값이 없거나 깨졌으면 처음 상태', () => {
      expect(normalizeWidgetInstallPromptState(null)).toEqual(INITIAL_WIDGET_INSTALL_PROMPT_STATE);
      expect(normalizeWidgetInstallPromptState('oops')).toEqual(INITIAL_WIDGET_INSTALL_PROMPT_STATE);
    });

    it('필드별로 타입을 검사한다', () => {
      expect(
        normalizeWidgetInstallPromptState({
          promptShown: true,
          cardDismissCount: 1.7,
          cardLastDismissedAt: 'x',
          everInstalled: 'yes',
        }),
      ).toEqual({ promptShown: true, cardDismissCount: 1, cardLastDismissedAt: null, everInstalled: false });
    });
  });

  describe('isNewlyInstalled', () => {
    it('이전 확인이 0개이고 이번에 생겼을 때만 true', () => {
      expect(isNewlyInstalled(0, 1)).toBe(true);
      expect(isNewlyInstalled(null, 1)).toBe(false);
      expect(isNewlyInstalled(1, 2)).toBe(false);
      expect(isNewlyInstalled(0, 0)).toBe(false);
    });
  });

  describe('waitUntil', () => {
    beforeEach(() => jest.useRealTimers());

    it('조건이 참이 되면 true', async () => {
      let calls = 0;
      await expect(waitUntil(() => ++calls >= 3, { intervalMs: 1, timeoutMs: 1000 })).resolves.toBe(true);
      expect(calls).toBe(3);
    });

    it('시간이 다 되면 false', async () => {
      await expect(waitUntil(() => false, { intervalMs: 5, timeoutMs: 12 })).resolves.toBe(false);
    });

    it('취소되면 false', async () => {
      await expect(
        waitUntil(() => false, { intervalMs: 1, timeoutMs: 1000, isCancelled: () => true }),
      ).resolves.toBe(false);
    });
  });
});
