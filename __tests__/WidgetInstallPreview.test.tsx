import React from 'react';
import { render } from '@testing-library/react-native';
import WidgetInstallPreview, { PREVIEW_TEXT } from '../src/components/WidgetInstallPreview';
import { ANDROID_WIDGET_OPTIONS, IOS_WIDGET_OPTIONS } from '../src/types/WidgetInstall';

describe('WidgetInstallPreview [ISSUE-359]', () => {
  it('Android·iOS의 모든 위젯 타입이 실제 위젯처럼 예시 문구를 그린다', () => {
    for (const option of [...ANDROID_WIDGET_OPTIONS, ...IOS_WIDGET_OPTIONS]) {
      const isQt = option.type.startsWith('qt');
      const { getByText, unmount } = render(<WidgetInstallPreview type={option.type} />);
      expect(getByText(isQt ? PREVIEW_TEXT.qtTitle : PREVIEW_TEXT.sermonTitle)).toBeTruthy();
      expect(getByText(isQt ? PREVIEW_TEXT.qtBooks : PREVIEW_TEXT.sermonBooks)).toBeTruthy();
      unmount();
    }
  });

  it('매일 만나 배너형은 날짜를, 묵상질문 위젯은 질문을 보여 준다', () => {
    expect(render(<WidgetInstallPreview type="qt_large" />).getByText(PREVIEW_TEXT.qtDate)).toBeTruthy();
    expect(
      render(<WidgetInstallPreview type="qt_meditation" />).getByText(
        `${PREVIEW_TEXT.qtQuestion1}\n${PREVIEW_TEXT.qtQuestion2}`,
      ),
    ).toBeTruthy();
  });

  it('Android 위젯 이름은 시스템 창의 이름과 같다', () => {
    expect(ANDROID_WIDGET_OPTIONS.map(o => o.name)).toEqual([
      '매일 만나 (카드형)',
      '매일 만나 (배너형)',
      '이번 주 말씀 (카드형)',
      '이번 주 말씀 (배너형)',
    ]);
  });
});

describe('WidgetInstallPreview 그라데이션 크기 [ISSUE-359]', () => {
  const Svg = require('react-native-svg').default;
  const { fireEvent } = require('@testing-library/react-native');

  it('그라데이션은 부모 상자 크기를 재서 같은 숫자 크기로 그린다 (Android 카드형이 좁게 그려지던 문제)', () => {
    const utils = render(<WidgetInstallPreview type="qt_small" />);
    // 크기를 재기 전에는 그리지 않는다
    expect(utils.UNSAFE_queryAllByType(Svg)).toHaveLength(0);
    fireEvent(utils.getByTestId('gradient-card-qt'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 176, height: 104 } },
    });
    const svg = utils.UNSAFE_getByType(Svg);
    expect(svg.props.width).toBe(176);
    expect(svg.props.height).toBe(104);
  });
});
