import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import HomeScreen from '../src/screens/HomeScreen';
import { Sermon } from '../src/types/Sermon';
import { logAnalytics } from '../src/utils/analytics';
import { resolveBulletinNoteUrl } from '../src/services/bulletinNoteService';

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
jest.mock('../src/services/bulletinNoteService', () => ({
  ...jest.requireActual('../src/services/bulletinNoteService'),
  resolveBulletinNoteUrl: jest.fn(),
}));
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

  it('같은 주 말씀노트 글을 찾으면 그 글을 열고 유튜브는 열지 않는다', async () => {
    (resolveBulletinNoteUrl as jest.Mock).mockResolvedValue('https://manna.or.kr/?p=236637');
    mockSermon.current = { ...baseSermon, source_id: '236634' };
    const { getByLabelText } = render(<HomeScreen />);
    // 말씀노트 조회 Promise가 끝나 state에 반영될 때까지 기다린다.
    await act(async () => {
      await Promise.resolve();
    });

    expect(resolveBulletinNoteUrl).toHaveBeenCalledWith({ sourceId: '236634', sermonDate: '2026-12-13' });
    fireEvent.press(getByLabelText('주보 말씀노트 열기'));

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('https://manna.or.kr/?p=236637');
    expect(logAnalytics.bulletinNoteClick).toHaveBeenCalledWith('home');
    expect(logAnalytics.youtubeClick).not.toHaveBeenCalled();
  });

  it('말씀노트 글을 못 찾으면 source_id 글(예배시간 전체에선 설교 페이지)로 대신 열지 않는다', async () => {
    (resolveBulletinNoteUrl as jest.Mock).mockResolvedValue(null);
    mockSermon.current = { ...baseSermon, source_id: '237918' };
    const { getByLabelText, getByText } = render(<HomeScreen />);

    await waitFor(() => expect(resolveBulletinNoteUrl).toHaveBeenCalled());
    fireEvent.press(getByLabelText('주보 말씀노트 열기'));

    expect(openURL).not.toHaveBeenCalled();
    expect(getByText('이번 주 주보 말씀노트를 찾지 못했어요')).toBeTruthy();
  });

  it('source_id가 없는 캐시(업데이트 전)여도 날짜로 찾은 말씀노트를 연다', async () => {
    (resolveBulletinNoteUrl as jest.Mock).mockResolvedValue('https://manna.or.kr/?p=236637');
    mockSermon.current = { ...baseSermon };
    const { getByLabelText } = render(<HomeScreen />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(resolveBulletinNoteUrl).toHaveBeenCalledWith({ sourceId: undefined, sermonDate: '2026-12-13' });
    fireEvent.press(getByLabelText('주보 말씀노트 열기'));
    expect(openURL).toHaveBeenCalledWith('https://manna.or.kr/?p=236637');
    expect(logAnalytics.youtubeClick).not.toHaveBeenCalled();
  });

  it('말씀노트 버튼은 유튜브 터치 영역(Pressable) 안에 중첩되지 않는다 — 실기기에서 유튜브로 새던 회귀 방지', () => {
    (resolveBulletinNoteUrl as jest.Mock).mockResolvedValue(null);
    mockSermon.current = { ...baseSermon, source_id: '236634' };
    const { getByLabelText } = render(<HomeScreen />);

    const youtubeArea = getByLabelText('유튜브 설교 영상 열기');
    let node = getByLabelText('주보 말씀노트 열기').parent;
    while (node) {
      expect(node).not.toBe(youtubeArea);
      node = node.parent;
    }

    fireEvent.press(youtubeArea);
    expect(openURL).toHaveBeenCalledWith('https://youtu.be/abc');
    expect(logAnalytics.youtubeClick).toHaveBeenCalledWith('home');
  });

  it('유튜브 아이콘 버튼과 카드 영역 모두 유튜브를 열고, 서로·말씀노트 버튼과 중첩되지 않는다', () => {
    (resolveBulletinNoteUrl as jest.Mock).mockResolvedValue(null);
    mockSermon.current = { ...baseSermon, source_id: '236634' };
    const { getByLabelText, getByTestId } = render(<HomeScreen />);

    const youtubeButton = getByLabelText('유튜브 설교 영상 열기');
    const cardArea = getByTestId('home-card-youtube-area', { includeHiddenElements: true });
    const bulletinButton = getByLabelText('주보 말씀노트 열기');
    // 아이콘 버튼이 뒤쪽 카드 영역 Pressable에 터치를 기대지 않도록, 어느 Pressable 안에도 들어있지 않아야 한다.
    for (const inner of [youtubeButton, bulletinButton]) {
      let node = inner.parent;
      while (node) {
        expect(node).not.toBe(cardArea);
        expect(node).not.toBe(youtubeButton);
        expect(node).not.toBe(bulletinButton);
        node = node.parent;
      }
    }

    fireEvent.press(youtubeButton);
    fireEvent.press(cardArea);
    expect(openURL).toHaveBeenCalledTimes(2);
    expect(openURL).toHaveBeenNthCalledWith(1, 'https://youtu.be/abc');
    expect(openURL).toHaveBeenNthCalledWith(2, 'https://youtu.be/abc');
    expect(logAnalytics.youtubeClick).toHaveBeenCalledTimes(2);
  });

  it('video_url이 없으면 유튜브 버튼은 채널 링크를 연다', () => {
    (resolveBulletinNoteUrl as jest.Mock).mockResolvedValue(null);
    mockSermon.current = { ...baseSermon, video_url: undefined };
    const { getByLabelText } = render(<HomeScreen />);

    fireEvent.press(getByLabelText('유튜브 설교 영상 열기'));
    expect(openURL).toHaveBeenCalledWith(encodeURI('https://www.youtube.com/@만나'));
  });

  it('말씀노트를 못 찾고 source_id도 없으면 링크를 열지 않고 안내 토스트를 띄운다', async () => {
    (resolveBulletinNoteUrl as jest.Mock).mockResolvedValue(null);
    mockSermon.current = { ...baseSermon };
    const { getByLabelText, getByText } = render(<HomeScreen />);
    await act(async () => {
      await Promise.resolve();
    });

    const button = getByLabelText('주보 말씀노트 열기');
    expect(button.props.accessibilityState).toEqual({ disabled: true });
    fireEvent.press(button);

    expect(openURL).not.toHaveBeenCalled();
    expect(getByText('이번 주 주보 말씀노트를 찾지 못했어요')).toBeTruthy();
  });
});
