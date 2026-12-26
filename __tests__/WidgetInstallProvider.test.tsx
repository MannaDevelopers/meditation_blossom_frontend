import React from 'react';
import { AppState, DeviceEventEmitter, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  WIDGET_ADDED_TOAST,
  WIDGET_PINNED_EVENT,
  WidgetInstallProvider,
} from '../src/components/WidgetInstallProvider';
import WidgetInstallCard, { MAIN_CARD_TITLE } from '../src/components/WidgetInstallCard';
import { SHEET_TITLE } from '../src/components/WidgetInstallSheet';
import WidgetUpdateModule from '../src/types/WidgetUpdateModule';

jest.mock('../src/types/WidgetUpdateModule', () => ({
  __esModule: true,
  default: {
    isWidgetPinSupported: jest.fn(),
    requestPinWidget: jest.fn(),
    getInstalledWidgetTypes: jest.fn(),
  },
}));

jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(),
  hasPermission: jest.fn().mockResolvedValue(1),
  AuthorizationStatus: { NOT_DETERMINED: -1, AUTHORIZED: 1 },
}));

const mod = WidgetUpdateModule as unknown as Record<string, jest.Mock>;
const PROMPT_KEY = 'widget_install_prompt';

let storage: Record<string, string>;

const flush = async (ms = 0) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  // waitUntil 안의 await 사슬이 돌 수 있게 마이크로태스크를 몇 번 더 비운다.
  for (let i = 0; i < 5; i++) {
    await act(async () => {});
  }
};

const renderApp = () =>
  render(
    <WidgetInstallProvider>
      <WidgetInstallCard />
    </WidgetInstallProvider>,
  );

describe('WidgetInstallProvider [ISSUE-356]', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => 'active' });
    storage = { fcm_qt: '{}' };
    (AsyncStorage.getItem as jest.Mock).mockImplementation((key: string) =>
      Promise.resolve(storage[key] ?? null),
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation((key: string, value: string) => {
      storage[key] = value;
      return Promise.resolve();
    });
    mod.isWidgetPinSupported.mockResolvedValue(true);
    mod.requestPinWidget.mockResolvedValue(true);
    mod.getInstalledWidgetTypes.mockResolvedValue([]);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
  });

  it('첫 실행에 위젯이 없으면 콘텐츠가 뜬 뒤 안내 시트를 한 번 띄우고 본 것으로 저장한다', async () => {
    const { queryByText } = renderApp();
    await flush();
    for (let i = 0; i < 6; i++) {
      await flush(500);
    }
    expect(queryByText(SHEET_TITLE)).toBeTruthy();
    expect(JSON.parse(storage[PROMPT_KEY]).promptShown).toBe(true);
  });

  it('위젯이 이미 있으면 첫 실행 시트를 띄우지 않고 설치됨으로 기록한다', async () => {
    mod.getInstalledWidgetTypes.mockResolvedValue(['qt_small']);
    const { queryByText } = renderApp();
    await flush();
    for (let i = 0; i < 6; i++) {
      await flush(500);
    }
    expect(queryByText(SHEET_TITLE)).toBeNull();
    expect(JSON.parse(storage[PROMPT_KEY]).everInstalled).toBe(true);
  });

  it('Android 성공 콜백이 오면 시트를 닫고 토스트를 띄운다', async () => {
    const { queryByText } = renderApp();
    await flush();
    for (let i = 0; i < 6; i++) {
      await flush(500);
    }
    expect(queryByText(SHEET_TITLE)).toBeTruthy();
    await act(async () => {
      DeviceEventEmitter.emit(WIDGET_PINNED_EVENT, { widgetType: 'qt_small' });
    });
    await flush();
    expect(queryByText(WIDGET_ADDED_TOAST)).toBeTruthy();
  });

  it('팝업을 본 뒤에는 메인 카드가 보이고, ✕를 누르면 숨기고 횟수를 저장한다', async () => {
    storage[PROMPT_KEY] = JSON.stringify({
      promptShown: true,
      cardDismissCount: 0,
      cardLastDismissedAt: null,
      everInstalled: false,
    });
    const { queryByText, getByTestId } = renderApp();
    await flush();
    expect(queryByText(MAIN_CARD_TITLE)).toBeTruthy();
    expect(queryByText(SHEET_TITLE)).toBeNull();

    fireEvent.press(getByTestId('widget-install-card-close'));
    await flush();
    expect(queryByText(MAIN_CARD_TITLE)).toBeNull();
    expect(JSON.parse(storage[PROMPT_KEY]).cardDismissCount).toBe(1);
  });

  it('메인 카드를 누르면 같은 안내 시트가 열린다', async () => {
    storage[PROMPT_KEY] = JSON.stringify({
      promptShown: true,
      cardDismissCount: 0,
      cardLastDismissedAt: null,
      everInstalled: false,
    });
    const { queryByText, getByTestId } = renderApp();
    await flush();
    fireEvent.press(getByTestId('widget-install-card'));
    await flush();
    expect(queryByText(SHEET_TITLE)).toBeTruthy();
  });
});
