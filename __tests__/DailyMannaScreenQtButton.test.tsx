import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import DailyMannaScreen from '../src/screens/DailyMannaScreen';
import { QT } from '../src/types/QT';
import { logAnalytics } from '../src/utils/analytics';
import { resolveDailyQtUrl } from '../src/services/dailyQtService';

const mockQt: { current: Partial<QT> } = { current: {} };

jest.mock('../src/hooks/useQtData', () => ({
  useQtData: () => ({
    qt: mockQt.current,
    isLoading: false,
    setIsLoading: jest.fn(),
    error: null,
    loadLocalData: jest.fn().mockResolvedValue(mockQt.current),
    fetchFromServer: jest.fn().mockResolvedValue(undefined),
    onRefresh: jest.fn(),
  }),
}));
jest.mock('../src/hooks/useQtWidgetSync', () => ({ useQtWidgetSync: jest.fn() }));
jest.mock('../src/hooks/useQtFCMListener', () => ({ useQtFCMListener: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../src/components/MeditationNoteSheet', () => () => null);
jest.mock('../src/components/SvgIcon', () => {
  const React = require('react');
  const { View } = require('react-native');
  return jest.fn().mockImplementation(() => <View />);
});
jest.mock('../src/services/dailyQtService', () => ({ resolveDailyQtUrl: jest.fn() }));
jest.mock('../src/utils/analytics', () => ({
  logAnalytics: {
    youtubeClick: jest.fn(),
    dailyQtClick: jest.fn(),
    appDataSource: jest.fn(),
    scrollComplete: jest.fn(),
    contentCopy: jest.fn(),
  },
}));

const baseQt: Partial<QT> = {
  id: '2026-12-20',
  title: '은혜가 있어서 삽니다',
  series_title: '매일 만나',
  content: '',
  date: '2026-12-20',
  day_of_week: 'SUN',
  video_url: 'https://youtu.be/qt',
};

describe('DailyMannaScreen 오늘 QT 버튼 ([#352])', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    mockQt.current = { ...baseQt };
  });

  it('그날 QT 글을 찾으면 그 글을 열고 유튜브는 열지 않는다', async () => {
    (resolveDailyQtUrl as jest.Mock).mockResolvedValue('https://manna.or.kr/?p=236062');
    const { getByLabelText } = render(<DailyMannaScreen />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(resolveDailyQtUrl).toHaveBeenCalledWith('2026-12-20');
    fireEvent.press(getByLabelText('오늘 QT 열기'));

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('https://manna.or.kr/?p=236062');
    expect(logAnalytics.dailyQtClick).toHaveBeenCalledWith('found');
    expect(logAnalytics.youtubeClick).not.toHaveBeenCalled();
  });

  it('그날 QT 글이 없으면 전체 QT 페이지를 연다', async () => {
    (resolveDailyQtUrl as jest.Mock).mockResolvedValue(null);
    const { getByLabelText } = render(<DailyMannaScreen />);
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.press(getByLabelText('오늘 QT 열기'));
    expect(openURL).toHaveBeenCalledWith('https://manna.or.kr/?p=79');
    expect(logAnalytics.dailyQtClick).toHaveBeenCalledWith('archive');
  });

  it('유튜브 아이콘 버튼과 카드 영역 모두 유튜브를 열고, 서로·QT 버튼과 중첩되지 않는다', () => {
    (resolveDailyQtUrl as jest.Mock).mockResolvedValue(null);
    const { getByLabelText, getByTestId } = render(<DailyMannaScreen />);

    const youtubeButton = getByLabelText('유튜브 매일 만나 영상 열기');
    const cardArea = getByTestId('daily-card-youtube-area', { includeHiddenElements: true });
    const qtButton = getByLabelText('오늘 QT 열기');
    for (const inner of [youtubeButton, qtButton]) {
      let node = inner.parent;
      while (node) {
        expect(node).not.toBe(cardArea);
        expect(node).not.toBe(youtubeButton);
        expect(node).not.toBe(qtButton);
        node = node.parent;
      }
    }

    fireEvent.press(youtubeButton);
    fireEvent.press(cardArea);
    expect(openURL).toHaveBeenCalledTimes(2);
    expect(openURL).toHaveBeenNthCalledWith(1, 'https://youtu.be/qt');
    expect(openURL).toHaveBeenNthCalledWith(2, 'https://youtu.be/qt');
    expect(logAnalytics.youtubeClick).toHaveBeenCalledWith('daily_manna');
    expect(logAnalytics.dailyQtClick).not.toHaveBeenCalled();
  });
});
