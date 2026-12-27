import React from 'react';
import { render } from '@testing-library/react-native';

// [ISSUE-356] 1.3.2 실행 직후 종료 회귀 테스트.
// WidgetInstallProvider는 NavigationContainer 바깥에 있어 내비게이션이 만드는 SafeAreaProvider가
// 없다. jest.setup.js의 safe-area 목은 Provider 없이도 값을 주므로, 여기서는 실제 모듈로
// "Provider 없이 useSafeAreaInsets를 부르면 throw" 하는 동작을 그대로 재현한다.
jest.unmock('react-native-safe-area-context');

jest.mock('../src/types/WidgetUpdateModule', () => ({
  __esModule: true,
  default: {
    isWidgetPinSupported: jest.fn().mockResolvedValue(false),
    requestPinWidget: jest.fn().mockResolvedValue(false),
    getInstalledWidgetTypes: jest.fn().mockResolvedValue(null),
  },
}));

describe('위젯 설치 안내: SafeAreaProvider 없이 그려도 죽지 않는다', () => {
  it('실제 safe-area 모듈은 Provider 없이 useSafeAreaInsets를 부르면 throw한다(전제 확인)', () => {
    const { useSafeAreaInsets } = jest.requireActual('react-native-safe-area-context');
    const Probe = () => {
      useSafeAreaInsets();
      return null;
    };
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/SafeAreaProvider/);
    (console.error as jest.Mock).mockRestore();
  });

  it('WidgetInstallProvider(토스트·시트 포함)를 Provider 없이 그려도 throw하지 않는다', () => {
    const { WidgetInstallProvider } = require('../src/components/WidgetInstallProvider');
    expect(() => render(<WidgetInstallProvider enabled={false}>{null}</WidgetInstallProvider>)).not.toThrow();
  });

  it('열린 안내 시트도 throw하지 않는다', () => {
    const WidgetInstallSheet = require('../src/components/WidgetInstallSheet').default;
    expect(() =>
      render(
        <WidgetInstallSheet visible source="settings" pinSupported={false} onLater={() => {}} onClose={() => {}} />,
      ),
    ).not.toThrow();
  });
});
