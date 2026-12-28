import React, { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { WidgetInstallType } from '../types/WidgetInstall';

// [ISSUE-359] 위젯 설치 안내 시트의 위젯 미리보기.
// Android는 시스템 '홈 화면에 추가' 창과 같은 그림이 보이도록 각 위젯의 previewLayout
// (android/app/src/main/res/layout/verse_widget_*_preview.xml)을 그대로 옮겼고,
// iOS는 위젯 익스텐션의 systemMedium 화면(MeditationBlossomWidget.swift, DailyMannaWidget.swift)을
// 기본 디자인으로 옮겼다. 예시 문구도 previewLayout과 같은 값(strings.xml)을 쓴다.
// 위젯 레이아웃이 바뀌면 이 파일도 같이 고쳐야 한다.

export const PREVIEW_TEXT = {
  sermonTitle: '기도하면 응답되나요?',
  sermonVerses:
    '28 우리가 알거니와 하나님을 사랑하는 자 곧 그의 뜻대로 부르심을 입은 자들에게는 모든 것이 합력하여 선을 이루느니라',
  sermonBooks: '로마서 8:28',
  qtDate: '4월 26일 · 화',
  qtTitle: '하나님의 손길 | 001 믿음으로 그 산을 오르라',
  qtBooks: '누가복음 22:39-46',
  qtVerses:
    '39 예수께서 나가사 습관을 따라 감람 산에 가시매 제자들도 따라갔더니 40 그 곳에 이르러 그들에게 이르시되 유혹에 빠지지 않게 기도하라 하시고',
  qtQuestionLabel: '묵상 질문',
  qtQuestion1: '1. 오늘 말씀을 통해 무엇을 깨달았나요?',
  qtQuestion2: '2. 삶에 어떻게 적용할 수 있을까요?',
};

// Android 위젯 기본 그라데이션(drawable/gradient_background.xml, angle 315 = 왼쪽 위 → 오른쪽 아래)
const ANDROID_GRADIENT = ['#FFE094', '#99E6FF'];
// iOS 위젯 기본 배경 이미지(background_364_170)의 색 흐름
const IOS_GRADIENT = ['#FFDC96', '#EDFFB0', '#9BE3FB'];

// 홈 화면 셀 크기를 대략 맞춘 미리보기 크기. 카드형 3x2, 배너형 4x2.
// 카드형은 시스템 '홈 화면에 추가' 창의 미리보기 비율(가로:세로 약 1.15:1)에 맞춘다.
export const ANDROID_CARD_SIZE = { width: 196, height: 172 };
export const ANDROID_BANNER_SIZE = { width: 272, height: 150 };
// iOS systemMedium(364x170)을 같은 비율로 줄인 크기
const IOS_SCALE = 0.8;
export const IOS_MEDIUM_SIZE = { width: Math.round(364 * IOS_SCALE), height: Math.round(170 * IOS_SCALE) };
const s = (n: number) => Math.round(n * IOS_SCALE * 10) / 10;

// 그라데이션 배경. Svg에 '100%' 크기를 주면 Android에서 부모보다 작게 그려지는 경우가 있어
// ([ISSUE-359] 1.3.4 실기기: 카드형 그라데이션 상자가 안쪽 상자보다 좁고 짧게 그려짐),
// 부모 크기를 onLayout으로 재서 숫자로 넘긴다.
const Gradient = ({ id, colors, radius }: { id: string; colors: string[]; radius: number }) => {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!size || size.width !== width || size.height !== height) setSize({ width, height });
  };
  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none" testID={`gradient-${id}`}>
      {size && size.width > 0 && size.height > 0 ? (
        <Svg width={size.width} height={size.height}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              {colors.map((color, i) => (
                <Stop key={color} offset={colors.length === 1 ? 0 : i / (colors.length - 1)} stopColor={color} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={size.width} height={size.height} rx={radius} ry={radius} fill={`url(#${id})`} />
        </Svg>
      ) : null}
    </View>
  );
};

// verse_widget_small_preview.xml / verse_widget_qt_small_preview.xml: 흰 배경, 제목, 아래 그라데이션 상자
const AndroidCard = ({ source }: { source: 'sermon' | 'qt' }) => (
  <View style={[styles.androidFrame, ANDROID_CARD_SIZE, styles.white]}>
    <View style={styles.cardTitleArea}>
      <Text style={styles.cardTitle} numberOfLines={2}>
        {source === 'qt' ? PREVIEW_TEXT.qtTitle : PREVIEW_TEXT.sermonTitle}
      </Text>
    </View>
    <View style={styles.cardInner}>
      <Gradient id={`card-${source}`} colors={ANDROID_GRADIENT} radius={16} />
      {source === 'qt' ? (
        <>
          <Text style={styles.small11}>{PREVIEW_TEXT.qtBooks}</Text>
          <Text style={[styles.body14, styles.gap8]} numberOfLines={3}>
            {PREVIEW_TEXT.qtVerses}
          </Text>
        </>
      ) : (
        <>
          {/* verse_widget_small_preview.xml처럼 본문이 남는 높이를 차지하고, 장절은 아래에 항상 보이게 한다. */}
          <Text style={[styles.body14, styles.fill]} numberOfLines={3}>
            {PREVIEW_TEXT.sermonVerses}
          </Text>
          <Text style={[styles.small11, styles.gap8]}>{PREVIEW_TEXT.sermonBooks}</Text>
        </>
      )}
    </View>
  </View>
);

// verse_widget_large_preview.xml / verse_widget_qt_large_preview.xml: 전체 그라데이션 배경
const AndroidBanner = ({ source }: { source: 'sermon' | 'qt' }) => (
  <View style={[styles.androidFrame, ANDROID_BANNER_SIZE]}>
    <Gradient id={`banner-${source}`} colors={ANDROID_GRADIENT} radius={0} />
    {source === 'qt' ? (
      <View style={styles.bannerQt}>
        <Text style={styles.date11}>{PREVIEW_TEXT.qtDate}</Text>
        <Text style={[styles.bold16, styles.gap4]} numberOfLines={1}>
          {PREVIEW_TEXT.qtTitle}
        </Text>
        <Text style={[styles.label12, styles.gap12]}>{PREVIEW_TEXT.qtBooks}</Text>
        <Text style={[styles.body16, styles.gap8]} numberOfLines={3}>
          {PREVIEW_TEXT.qtVerses}
        </Text>
      </View>
    ) : (
      <View style={styles.bannerSermon}>
        <View style={styles.bannerAppBar}>
          <Text style={styles.bold16} numberOfLines={1}>
            {PREVIEW_TEXT.sermonTitle}
          </Text>
        </View>
        <Text style={[styles.body16, styles.bannerSermonBody]} numberOfLines={2}>
          {PREVIEW_TEXT.sermonVerses}
        </Text>
        <Text style={[styles.label12, styles.bannerSermonBooks]}>{PREVIEW_TEXT.sermonBooks}</Text>
      </View>
    )}
  </View>
);

// iOS systemMedium: 제목(+오른쪽 장절) 한 줄, 구분선, 본문 최대 4줄
const IosMedium = ({
  id,
  title,
  reference,
  body,
}: {
  id: string;
  title: string;
  reference?: string;
  body: string;
}) => (
  <View style={[styles.iosFrame, IOS_MEDIUM_SIZE]}>
    <Gradient id={id} colors={IOS_GRADIENT} radius={s(22)} />
    <View style={styles.iosHeader}>
      <Text style={styles.iosTitle} numberOfLines={1}>
        {title}
      </Text>
      {reference ? (
        <Text style={styles.iosReference} numberOfLines={1}>
          {reference}
        </Text>
      ) : null}
    </View>
    <View style={styles.iosDivider} />
    <Text style={styles.iosBody} numberOfLines={4}>
      {body}
    </Text>
  </View>
);

interface Props {
  type: WidgetInstallType;
}

const WidgetInstallPreview = ({ type }: Props) => {
  switch (type) {
    case 'qt_small':
      return <AndroidCard source="qt" />;
    case 'qt_large':
      return <AndroidBanner source="qt" />;
    case 'sermon_small':
      return <AndroidCard source="sermon" />;
    case 'sermon_large':
      return <AndroidBanner source="sermon" />;
    case 'qt_content':
      return (
        <IosMedium
          id="ios-qt-content"
          title={PREVIEW_TEXT.qtTitle}
          reference={PREVIEW_TEXT.qtBooks}
          body={PREVIEW_TEXT.qtVerses}
        />
      );
    case 'qt_meditation':
      return (
        <IosMedium
          id="ios-qt-meditation"
          title={PREVIEW_TEXT.qtTitle}
          reference={PREVIEW_TEXT.qtBooks}
          body={`${PREVIEW_TEXT.qtQuestion1}\n${PREVIEW_TEXT.qtQuestion2}`}
        />
      );
    case 'sermon':
      return (
        <IosMedium
          id="ios-sermon"
          title={PREVIEW_TEXT.sermonTitle}
          reference={PREVIEW_TEXT.sermonBooks}
          body={PREVIEW_TEXT.sermonVerses}
        />
      );
    default:
      return null;
  }
};

// 위젯 안의 색은 앱 테마(다크 모드)와 상관없이 실제 위젯 기본값(검은 글자, 흰/그라데이션 배경)을 쓴다.
const TEXT = '#000000';

const styles = StyleSheet.create({
  androidFrame: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  white: {
    backgroundColor: '#FFFFFF',
  },
  cardTitleArea: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 10,
  },
  cardTitle: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 20,
  },
  cardInner: {
    flex: 1,
    marginHorizontal: 10,
    marginBottom: 10,
    padding: 10,
    borderRadius: 16,
    overflow: 'hidden',
  },
  small11: {
    color: TEXT,
    fontSize: 11,
    fontWeight: '500',
  },
  body14: {
    color: TEXT,
    fontSize: 13,
    lineHeight: 18,
  },
  fill: {
    flex: 1,
    overflow: 'hidden',
  },
  gap4: {
    marginTop: 4,
  },
  gap8: {
    marginTop: 6,
  },
  gap12: {
    marginTop: 10,
  },
  bannerQt: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  date11: {
    color: 'rgba(0,0,0,0.6)',
    fontSize: 11,
  },
  bold16: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '700',
  },
  label12: {
    color: TEXT,
    fontSize: 12,
    fontWeight: '500',
  },
  body16: {
    color: TEXT,
    fontSize: 14,
    lineHeight: 20,
  },
  bannerSermon: {
    flex: 1,
  },
  bannerAppBar: {
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  bannerSermonBody: {
    flex: 1,
    paddingHorizontal: 20,
  },
  bannerSermonBooks: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  iosFrame: {
    borderRadius: s(22),
    overflow: 'hidden',
    paddingHorizontal: s(14),
    paddingTop: s(14),
  },
  iosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iosTitle: {
    flexShrink: 1,
    color: TEXT,
    fontSize: s(16),
    fontWeight: '700',
  },
  iosReference: {
    marginLeft: 'auto',
    paddingLeft: 6,
    color: TEXT,
    fontSize: s(13),
    fontWeight: '600',
  },
  iosDivider: {
    height: 1,
    backgroundColor: 'rgba(26,26,26,0.12)',
    marginTop: s(8),
  },
  iosBody: {
    marginTop: s(8),
    color: TEXT,
    fontSize: s(16),
    lineHeight: s(22),
  },
});

export default WidgetInstallPreview;
