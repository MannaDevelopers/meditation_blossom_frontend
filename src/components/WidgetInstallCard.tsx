import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useAppTheme } from '../hooks/useAppTheme';
import { ThemeColors } from '../theme/colors';
import { useWidgetInstall } from './WidgetInstallProvider';

// [ISSUE-356] 메인 화면(두 탭 공통) 탭 바 바로 아래 위젯 안내 카드.
// 위젯이 없을 때만 보이고, ✕ 1회 = 14일 숨김, 2회 = 영구 숨김(utils/widgetInstallPrompt.ts).

export const MAIN_CARD_TITLE = '홈 화면에서 말씀 보기';
export const MAIN_CARD_BODY = '위젯을 추가하면 매일 자연스럽게 말씀을 만날 수 있어요';

const WidgetInstallCard = () => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showMainCard, openSheet, dismissMainCard } = useWidgetInstall();

  if (!showMainCard) return null;

  return (
    <Pressable
      style={styles.card}
      onPress={() => openSheet('main_card')}
      accessibilityRole="button"
      testID="widget-install-card"
    >
      <View style={styles.iconWrap}>
        <Svg width={22} height={22} viewBox="0 0 22 22" pointerEvents="none">
          <Rect x={1} y={1} width={9} height={9} rx={2.5} fill={colors.accent} />
          <Rect x={12} y={1} width={9} height={9} rx={2.5} fill={colors.accent} opacity={0.5} />
          <Rect x={1} y={12} width={20} height={9} rx={2.5} fill={colors.accent} opacity={0.75} />
        </Svg>
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>{MAIN_CARD_TITLE}</Text>
        <Text style={styles.body} numberOfLines={2}>{MAIN_CARD_BODY}</Text>
      </View>
      {/* 카드 전체가 Pressable이라 ✕는 형제가 아닌 자식이지만, 자기 TouchableOpacity가 터치를
          먼저 받아 카드의 onPress로 넘어가지 않는다. */}
      <TouchableOpacity
        onPress={dismissMainCard}
        style={styles.closeButton}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel="위젯 안내 닫기"
        testID="widget-install-card-close"
      >
        <Svg width={12} height={12} viewBox="0 0 12 12" pointerEvents="none">
          <Path d="M1 1 L11 11 M11 1 L1 11" stroke={colors.textMuted} strokeWidth={1.8} strokeLinecap="round" />
        </Svg>
      </TouchableOpacity>
    </Pressable>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 20,
      marginTop: 10,
      paddingVertical: 12,
      paddingLeft: 14,
      paddingRight: 10,
      borderRadius: 15,
      backgroundColor: colors.infoPanelBlue,
    },
    iconWrap: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    texts: {
      flex: 1,
      marginLeft: 12,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 15,
      fontFamily: 'Pretendard-Bold',
    },
    body: {
      color: colors.textSecondary,
      fontSize: 13,
      fontFamily: 'Pretendard-Medium',
      marginTop: 2,
    },
    closeButton: {
      padding: 8,
      marginLeft: 4,
    },
  });

export default WidgetInstallCard;
