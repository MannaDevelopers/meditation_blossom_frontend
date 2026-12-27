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
