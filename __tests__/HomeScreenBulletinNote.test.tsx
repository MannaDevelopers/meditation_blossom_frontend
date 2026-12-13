import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import HomeScreen from '../src/screens/HomeScreen';
import { Sermon } from '../src/types/Sermon';
import { logAnalytics } from '../src/utils/analytics';

const mockSermon: { current: Partial<Sermon> } = { current: {} };

jest.mock('../src/hooks/useSermonData', () => ({
  useSermonData: () => ({
    sermon: mockSermon.current,
    isLoading: false,
    setIsLoading: jest.fn(),
    error: null,
    loadLocalData: jest.fn().mockResolvedValue(mockSermon.current),
    fetchFromServer: jest.fn().mockResolvedValue(undefined),
    onRefresh: jest.fn(),
  }),
}));
jest.mock('../src/hooks/useAppGroupSync', () => ({
  useAppGroupSync: () => ({ performInitialSync: jest.fn().mockResolvedValue(undefined) }),
}));
jest.mock('../src/hooks/useWidgetSync', () => ({ useWidgetSync: jest.fn() }));
jest.mock('../src/hooks/useFCMListener', () => ({ useFCMListener: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../src/components/MeditationNoteSheet', () => () => null);
jest.mock('../src/components/SvgIcon', () => {
  const React = require('react');
  const { View } = require('react-native');
  return jest.fn().mockImplementation(() => <View />);
});
jest.mock('../src/utils/analytics', () => ({
  logAnalytics: {
    youtubeClick: jest.fn(),
    bulletinNoteClick: jest.fn(),
    appDataSource: jest.fn(),
    scrollComplete: jest.fn(),
    contentCopy: jest.fn(),
  },
}));

const baseSermon: Partial<Sermon> = {
  id: '2026-W50_SUN_0950',
  title: '부르심에 순종하며 사는가? / 김병삼 담임목사',
  content: '',
  date: '2026-12-13',
  video_url: 'https://youtu.be/abc',
};

describe('HomeScreen 주보 말씀노트 버튼 ([#348])', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  });

  it('source_id가 있으면 주보 게시글을 열고 유튜브는 열지 않는다', () => {
    mockSermon.current = { ...baseSermon, source_id: '236637' };
    const { getByLabelText } = render(<HomeScreen />);

    fireEvent.press(getByLabelText('주보 말씀노트 열기'));

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('https://manna.or.kr/?p=236637');
    expect(logAnalytics.bulletinNoteClick).toHaveBeenCalledWith('home');
    expect(logAnalytics.youtubeClick).not.toHaveBeenCalled();
  });

  it('source_id가 없으면 링크를 열지 않고 안내 토스트를 띄운다', () => {
    mockSermon.current = { ...baseSermon };
    const { getByLabelText, getByText } = render(<HomeScreen />);

    const button = getByLabelText('주보 말씀노트 열기');
    expect(button.props.accessibilityState).toEqual({ disabled: true });
    fireEvent.press(button);

    expect(openURL).not.toHaveBeenCalled();
    expect(getByText('이번 주 주보 말씀노트가 아직 없어요')).toBeTruthy();
  });
});
