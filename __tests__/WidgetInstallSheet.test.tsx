import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import WidgetInstallSheet, { buildGuideSteps, SHEET_TITLE } from '../src/components/WidgetInstallSheet';
import { ANDROID_WIDGET_OPTIONS, getWidgetInstallOptions, IOS_WIDGET_OPTIONS } from '../src/types/WidgetInstall';
import WidgetUpdateModule from '../src/types/WidgetUpdateModule';

jest.mock('../src/types/WidgetUpdateModule', () => ({
  __esModule: true,
  default: { requestPinWidget: jest.fn() },
}));

const requestPinWidget = WidgetUpdateModule!.requestPinWidget as jest.Mock;

const setOS = (os: 'ios' | 'android') => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
};

const renderSheet = (pinSupported: boolean) => {
  const onLater = jest.fn();
  const onClose = jest.fn();
  const utils = render(
    <WidgetInstallSheet visible source="first_launch" pinSupported={pinSupported} onLater={onLater} onClose={onClose} />,
  );
  return { ...utils, onLater, onClose };
};

describe('WidgetInstallSheet [ISSUE-356]', () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    setOS(originalOS as 'ios' | 'android');
    jest.clearAllMocks();
  });

  it('위젯 목록: Android 4종, iOS 3종이고 기본 선택은 매일 만나', () => {
    expect(getWidgetInstallOptions('android')).toBe(ANDROID_WIDGET_OPTIONS);
    expect(getWidgetInstallOptions('ios')).toBe(IOS_WIDGET_OPTIONS);
    expect(ANDROID_WIDGET_OPTIONS.map(o => o.type)).toEqual(['qt_small', 'qt_large', 'sermon_small', 'sermon_large']);
    expect(IOS_WIDGET_OPTIONS[0].type).toBe('qt_content');
  });

  it('3단계 안내 문구에 고른 위젯 이름이 들어간다', () => {
    expect(buildGuideSteps('ios', '매일만나 말씀')[2]).toContain("'매일만나 말씀'");
    expect(buildGuideSteps('android', '매일 만나 (카드형)')).toHaveLength(3);
  });

  it('Android(고정 지원): 위젯 추가하기를 누르면 고른 위젯으로 시스템 창을 요청하고 시트는 그대로 둔다', async () => {
    setOS('android');
    requestPinWidget.mockResolvedValue(true);
    const { getByText, queryByText, onClose } = renderSheet(true);
    expect(getByText(SHEET_TITLE)).toBeTruthy();
    fireEvent.press(getByText('위젯 추가하기'));
    await waitFor(() => expect(requestPinWidget).toHaveBeenCalledWith('qt_small'));
    expect(queryByText('위젯 추가 방법')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Android: 시스템 창을 띄우지 못하면 추가 방법 3단계로 넘어간다', async () => {
    setOS('android');
    requestPinWidget.mockResolvedValue(false);
    const { getByText } = renderSheet(true);
    fireEvent.press(getByText('위젯 추가하기'));
    await waitFor(() => expect(getByText('위젯 추가 방법')).toBeTruthy());
  });

  it('Android(미지원 런처): 추가 방법 보기 → 확인했어요 하나만 있다', async () => {
    setOS('android');
    const { getByText, queryByText, onClose } = renderSheet(false);
    fireEvent.press(getByText('추가 방법 보기'));
    await waitFor(() => expect(getByText('위젯 추가 방법')).toBeTruthy());
    expect(requestPinWidget).not.toHaveBeenCalled();
    expect(queryByText('나중에 할게요')).toBeNull();
    fireEvent.press(getByText('확인했어요'));
    expect(onClose).toHaveBeenCalled();
  });

  it('iOS: 추가 방법 보기 → 3단계 안내와 나중에 할게요', async () => {
    setOS('ios');
    const { getByText, onLater } = renderSheet(false);
    fireEvent.press(getByText('추가 방법 보기'));
    await waitFor(() => expect(getByText('앱을 닫고 홈 화면에서 따라 해 보세요.')).toBeTruthy());
    fireEvent.press(getByText('나중에 할게요'));
    expect(onLater).toHaveBeenCalled();
  });

  it('나중에 할게요를 누르면 onLater', () => {
    setOS('android');
    const { getByText, onLater } = renderSheet(true);
    fireEvent.press(getByText('나중에 할게요'));
    expect(onLater).toHaveBeenCalled();
  });
});
