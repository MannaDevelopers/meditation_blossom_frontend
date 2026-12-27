import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../hooks/useAppTheme';
import { ThemeColors } from '../theme/colors';
import { getWidgetInstallOptions, WidgetInstallOption } from '../types/WidgetInstall';
import WidgetUpdateModule from '../types/WidgetUpdateModule';
import { logAnalytics } from '../utils/analytics';
import logger from '../utils/logger';
import WidgetGuideIllustration from './WidgetGuideIllustration';
import type { WidgetInstallSource } from './WidgetInstallProvider';

// [ISSUE-356] 위젯 설치 안내 시트. 첫 실행 팝업과 다시 보기 버튼이 모두 이 시트를 연다.
// - choose: 위젯 고르기 → Android(고정 지원)는 시스템 '홈 화면에 추가' 창, 그 밖에는 guide로 전환
// - guide: 추가 방법 3단계

export const SHEET_TITLE = '홈 화면에서 말씀을 매일 만나보세요';
export const SHEET_BODY = '위젯을 추가하면 앱을 열지 않아도 오늘의 말씀과 묵상질문을 홈 화면에서 바로 볼 수 있어요.';

export function buildGuideSteps(os: string, widgetName: string): string[] {
  if (os === 'ios') {
    return [
      '홈 화면의 빈 곳을 길게 눌러 주세요',
      "왼쪽 위 '편집'을 누른 뒤 '위젯 추가'를 눌러 주세요 (iOS 17 이하는 '+')",
      `'묵상만개'를 찾아 '${widgetName}' 위젯을 고르고 '위젯 추가'를 눌러 주세요`,
    ];
  }
  return [
    '홈 화면 빈 곳을 길게 누르세요',
    "'위젯'을 누르세요",
    `'묵상만개'를 찾아 '${widgetName}' 위젯을 길게 눌러 놓으세요`,
  ];
}

interface Props {
  visible: boolean;
  source: WidgetInstallSource | null;
  /** Android 런처가 requestPinAppWidget을 지원하는지. iOS는 항상 false */
  pinSupported: boolean;
  /** '나중에 할게요' 또는 바깥을 눌러 닫음 */
  onLater: () => void;
  /** '확인했어요'로 닫음 */
  onClose: () => void;
}

type Mode = 'choose' | 'guide';

const WidgetInstallSheet = ({ visible, source, pinSupported, onLater, onClose }: Props) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const options = useMemo(() => getWidgetInstallOptions(Platform.OS), []);
  const [mode, setMode] = useState<Mode>('choose');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [guideStep, setGuideStep] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const [isRequesting, setIsRequesting] = useState(false);
  const optionsScrollRef = useRef<ScrollView>(null);

  // 열 때마다 처음 화면(위젯 고르기, 기본 선택)으로 되돌린다.
  useEffect(() => {
    if (visible) {
      setMode('choose');
      setSelectedIndex(0);
      setGuideStep(0);
      setIsRequesting(false);
    }
  }, [visible]);

  const selected: WidgetInstallOption = options[selectedIndex] ?? options[0];
  const canPin = Platform.OS === 'android' && pinSupported;
  const steps = buildGuideSteps(Platform.OS, selected.name);

  const onPageLayout = (e: LayoutChangeEvent) => setPageWidth(e.nativeEvent.layout.width);

  const pageFromScroll = (e: NativeSyntheticEvent<NativeScrollEvent>, count: number) => {
    if (pageWidth <= 0) return 0;
    const page = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    return Math.max(0, Math.min(count - 1, page));
  };

  const selectOption = (index: number) => {
    setSelectedIndex(index);
    optionsScrollRef.current?.scrollTo({ x: index * pageWidth, animated: true });
  };

  const showGuide = () => {
    setGuideStep(0);
    setMode('guide');
  };

  const handlePrimary = async () => {
    const method = canPin ? 'pin' : 'guide';
    logAnalytics.widgetGuideAddClick(source ?? 'settings', selected.type, method);
    if (!canPin) {
      showGuide();
      return;
    }
    if (isRequesting) return;
    setIsRequesting(true);
    try {
      const shown = await WidgetUpdateModule?.requestPinWidget(selected.type);
      // 시스템 창을 띄우지 못했으면(런처가 거절 등) 추가 방법 안내로 넘어간다.
      // 창이 떴으면 시트는 그대로 둔다. 성공 콜백이 오면 Provider가 닫고, 취소면 콜백이 없다.
      if (!shown) showGuide();
    } catch (e) {
      logger.error('WidgetInstall: 위젯 추가 요청 실패', e);
      showGuide();
    } finally {
      setIsRequesting(false);
    }
  };

  const handleRequestClose = () => {
    if (mode === 'guide') {
      setMode('choose');
      return;
    }
    onLater();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleRequestClose}
    >
      {/* 이 시트는 NavigationContainer 바깥(App의 WidgetInstallProvider)에서 그려져 내비게이션이
          만든 SafeAreaProvider가 없다. Modal은 별도 창이라 여기서 자기 Provider를 둔다. */}
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onLater}
          accessibilityLabel="닫기"
          testID="widget-install-backdrop"
        />
        <SheetBody style={styles.sheet}>
          <View style={styles.handle} />

          {mode === 'choose' ? (
            <>
              <Text style={styles.title}>{SHEET_TITLE}</Text>
              <Text style={styles.body}>{SHEET_BODY}</Text>

              <View onLayout={onPageLayout} style={styles.pager}>
                {pageWidth > 0 && (
                  <ScrollView
                    ref={optionsScrollRef}
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    onMomentumScrollEnd={e => setSelectedIndex(pageFromScroll(e, options.length))}
                  >
                    {options.map((option, index) => (
                      <Pressable
                        key={option.type}
                        style={[styles.page, { width: pageWidth }]}
                        onPress={() => selectOption(index)}
                        accessibilityRole="button"
                        accessibilityLabel={`${option.name} 위젯`}
                      >
                        <WidgetPreviewCard option={option} styles={styles} />
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
              </View>
              <Dots count={options.length} active={selectedIndex} styles={styles} onPress={selectOption} />
              <Text style={styles.optionName}>{selected.name}</Text>
              <Text style={styles.optionDescription}>{selected.description}</Text>

              <TouchableOpacity
                style={[styles.primaryButton, isRequesting && styles.primaryButtonDisabled]}
                onPress={handlePrimary}
                disabled={isRequesting}
                accessibilityRole="button"
              >
                <Text style={styles.primaryButtonText}>{canPin ? '위젯 추가하기' : '추가 방법 보기'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryButton} onPress={onLater} accessibilityRole="button">
                <Text style={styles.secondaryButtonText}>나중에 할게요</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.guideHeader}>
                <TouchableOpacity
                  onPress={() => setMode('choose')}
                  hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
                  accessibilityRole="button"
                  accessibilityLabel="뒤로 가기"
                >
                  <Svg width={9} height={15} viewBox="0 0 13 22" pointerEvents="none">
                    <Path
                      d="M11 2 L3 11 L11 20"
                      stroke={colors.border}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </Svg>
                </TouchableOpacity>
                <Text style={styles.guideHeaderTitle}>위젯 추가 방법</Text>
                <View style={styles.guideHeaderSpacer} />
              </View>

              <View onLayout={onPageLayout} style={styles.pager}>
                {pageWidth > 0 && (
                  <ScrollView
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    onMomentumScrollEnd={e => setGuideStep(pageFromScroll(e, steps.length))}
                  >
                    {steps.map((text, index) => (
                      <View key={index} style={[styles.page, { width: pageWidth }]}>
                        <WidgetGuideIllustration step={index} os={Platform.OS} />
                        <Text style={styles.stepNumber}>{index + 1}</Text>
                        <Text style={styles.stepText}>{text}</Text>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </View>
              <Dots count={steps.length} active={guideStep} styles={styles} />
              {Platform.OS === 'ios' && (
                <Text style={styles.guideNote}>앱을 닫고 홈 화면에서 따라 해 보세요.</Text>
              )}

              <TouchableOpacity style={styles.primaryButton} onPress={onClose} accessibilityRole="button">
                <Text style={styles.primaryButtonText}>확인했어요</Text>
              </TouchableOpacity>
              {Platform.OS === 'ios' && (
                <TouchableOpacity style={styles.secondaryButton} onPress={onLater} accessibilityRole="button">
                  <Text style={styles.secondaryButtonText}>나중에 할게요</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </SheetBody>
      </View>
      </SafeAreaProvider>
    </Modal>
  );
};

// 하단 inset(홈 인디케이터, Android 내비 바)만큼 시트 아래 여백을 더한다.
// 위의 SafeAreaProvider 안에서만 쓴다.
const SheetBody = ({ style, children }: { style: object; children: React.ReactNode }) => {
  const insets = useSafeAreaInsets();
  return <View style={[style, { paddingBottom: 20 + insets.bottom }]}>{children}</View>;
};

const Dots = ({
  count,
  active,
  styles,
  onPress,
}: {
  count: number;
  active: number;
  styles: ReturnType<typeof createStyles>;
  onPress?: (index: number) => void;
}) => (
  <View style={styles.dots}>
    {Array.from({ length: count }).map((_, index) => (
      <Pressable
        key={index}
        onPress={onPress ? () => onPress(index) : undefined}
        hitSlop={6}
        style={[styles.dot, index === active && styles.dotActive]}
      />
    ))}
  </View>
);

// 위젯 미리보기는 실제 위젯 모양을 단순하게 흉내 낸 카드다. 시스템 '홈 화면에 추가' 창에는
// 각 위젯의 previewLayout이 그대로 보인다.
const WidgetPreviewCard = ({
  option,
  styles,
}: {
  option: WidgetInstallOption;
  styles: ReturnType<typeof createStyles>;
}) => {
  const label = option.source === 'qt' ? '매일 만나' : '주일 말씀';
  const isBanner = option.shape === 'banner';
  return (
    <View style={[styles.preview, isBanner ? styles.previewBanner : styles.previewCard]}>
      <Text style={styles.previewLabel}>묵상만개 · {label}</Text>
      <View style={[styles.previewLine, styles.previewLineTitle]} />
      <View style={styles.previewLine} />
      <View style={[styles.previewLine, styles.previewLineShort]} />
      {option.type === 'qt_meditation' && (
        <View style={[styles.previewLine, styles.previewLineQuestion]} />
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: colors.overlay,
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 10,
      paddingHorizontal: 24,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.divider,
      marginBottom: 20,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 20,
      fontFamily: 'Pretendard-Bold',
      textAlign: 'center',
    },
    body: {
      color: colors.textSecondary,
      fontSize: 15,
      fontFamily: 'Pretendard-Medium',
      lineHeight: 22,
      textAlign: 'center',
      marginTop: 10,
    },
    pager: {
      marginTop: 20,
      height: 230,
    },
    page: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    preview: {
      backgroundColor: colors.infoPanelBlue,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.divider,
    },
    previewCard: {
      width: 170,
      height: 170,
    },
    previewBanner: {
      width: 280,
      height: 130,
    },
    previewLabel: {
      color: colors.accent,
      fontSize: 12,
      fontFamily: 'Pretendard-SemiBold',
      marginBottom: 12,
    },
    previewLine: {
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.divider,
      marginBottom: 8,
    },
    previewLineTitle: {
      width: '70%',
      height: 10,
      backgroundColor: colors.textMuted,
    },
    previewLineShort: {
      width: '55%',
    },
    previewLineQuestion: {
      width: '80%',
      marginTop: 6,
      backgroundColor: colors.accent,
    },
    dots: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 8,
      marginTop: 12,
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: colors.divider,
    },
    dotActive: {
      backgroundColor: colors.accent,
    },
    optionName: {
      color: colors.textPrimary,
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      textAlign: 'center',
      marginTop: 12,
    },
    optionDescription: {
      color: colors.textMuted,
      fontSize: 13,
      fontFamily: 'Pretendard-Medium',
      textAlign: 'center',
      marginTop: 4,
    },
    primaryButton: {
      height: 52,
      borderRadius: 14,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 20,
    },
    primaryButtonDisabled: {
      opacity: 0.6,
    },
    primaryButtonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontFamily: 'Pretendard-Bold',
    },
    secondaryButton: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 4,
    },
    secondaryButtonText: {
      color: colors.textSecondary,
      fontSize: 15,
      fontFamily: 'Pretendard-SemiBold',
    },
    guideHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    guideHeaderTitle: {
      color: colors.textPrimary,
      fontSize: 17,
      fontFamily: 'Pretendard-Bold',
    },
    guideHeaderSpacer: {
      width: 9,
    },
    stepNumber: {
      color: colors.accent,
      fontSize: 15,
      fontFamily: 'Pretendard-Bold',
      marginTop: 12,
    },
    stepText: {
      color: colors.textPrimary,
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      lineHeight: 23,
      textAlign: 'center',
      marginTop: 4,
      paddingHorizontal: 12,
    },
    guideNote: {
      color: colors.textMuted,
      fontSize: 13,
      fontFamily: 'Pretendard-Medium',
      textAlign: 'center',
      marginTop: 12,
    },
  });

export default WidgetInstallSheet;
