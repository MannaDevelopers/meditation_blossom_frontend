import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import MeditationNoteSheet from '../components/MeditationNoteSheet';
import SvgIcon from '../components/SvgIcon';
import { useQtData } from '../hooks/useQtData';
import { useQtFCMListener } from '../hooks/useQtFCMListener';
import { useQtWidgetSync } from '../hooks/useQtWidgetSync';
import { isQtDataStale } from '../services/qtService';
import { logAnalytics } from '../utils/analytics';
import logger from '../utils/logger';
import { processTitleText } from '../utils/textFormatting';
import Clipboard from '@react-native-clipboard/clipboard';
import CopyToast from '../components/CopyToast';
import PassageBlock from '../components/PassageBlock';
import ReferenceTabs from '../components/ReferenceTabs';
import SelectableText from '../components/SelectableText';
import { useScripturePassages } from '../hooks/useScripturePassages';
import { buildFullCopyText, buildPassageCopyText, buildQuestionsCopyText } from '../utils/copyText';
import { qtNoteIdentity } from '../utils/meditationNoteIdentity';
import { useAppTheme } from '../hooks/useAppTheme';
import { useDailyQtUrl } from '../hooks/useDailyQtUrl';
import { QT_ARCHIVE_URL } from '../utils/dailyQt';
import { ThemeColors } from '../theme/colors';

const DAILY_MANNA_CHANNEL_URL = encodeURI('https://www.youtube.com/@만나');
// 날짜 카드 오른쪽 버튼(오늘 QT·유튜브) 크기 — 주일 말씀 화면과 같게 맞춘다([#352]).
const CARD_BUTTON_WIDTH = 44;
const CARD_BUTTON_HEIGHT = 34;

const DailyMannaScreen = () => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { qt, isLoading, setIsLoading, error, loadLocalData, fetchFromServer, onRefresh } =
    useQtData();
  const isInitialMount = useRef(true);

  useQtWidgetSync(qt);
  useQtFCMListener(loadLocalData);

  useFocusEffect(
    useCallback(() => {
      if (isInitialMount.current) {
        isInitialMount.current = false;
        return;
      }
      loadLocalData();
    }, [loadLocalData]),
  );

  const { passages, mode } = useScripturePassages(qt?.bible_references, qt?.content);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setSelectedIndex(0), [qt?.bible_references]);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1600);
  }, []);

  const isSunday = qt?.day_of_week === 'SUN';

  const meditationQuestions = useMemo(() => {
    if (!qt?.meditation_questions) return [];
    try {
      const parsed = JSON.parse(qt.meditation_questions);
      if (Array.isArray(parsed)) {
        // Firestore 경로: JSON.stringify(array) → JSON.parse → array
        return parsed
          .flatMap((q: unknown) => typeof q === 'string' ? q.split('\n') : [])
          .filter((q: string) => q.trim());
      }
      if (typeof parsed === 'string') {
        // Firestore 경로: JSON.stringify(plainString) → JSON.parse → string
        return parsed.split('\n').filter((q: string) => q.trim());
      }
      return [];
    } catch {
      // FCM/App Group 경로: 평문 한국어 문자열로 저장된 경우
      const raw = qt.meditation_questions;
      if (typeof raw === 'string') {
        return raw.split('\n').filter((q: string) => q.trim());
      }
      return [];
    }
  }, [qt?.meditation_questions]);

  const copyPassage = useCallback(
    (index: number) => {
      Clipboard.setString(buildPassageCopyText(passages[index]));
      logAnalytics.contentCopy('daily_manna', 'passage');
      showToast('구절을 복사했어요');
    },
    [passages, showToast],
  );

  const copyAll = useCallback(() => {
    if (passages.length === 0) return;
    // 매일 만나는 묵상질문까지 복사 대상이다([#166] 확정)
    Clipboard.setString(
      buildFullCopyText({ title: qt?.title, passages, questions: meditationQuestions }),
    );
    logAnalytics.contentCopy('daily_manna', 'all');
    showToast('말씀 전체를 복사했어요');
  }, [passages, qt?.title, meditationQuestions, showToast]);

  const copyQuestions = useCallback(() => {
    if (meditationQuestions.length === 0) return;
    Clipboard.setString(buildQuestionsCopyText(meditationQuestions));
    logAnalytics.contentCopy('daily_manna', 'questions');
    showToast('묵상 질문을 모두 복사했어요');
  }, [meditationQuestions, showToast]);

  const visiblePassages = mode === 'paged' ? passages.slice(selectedIndex, selectedIndex + 1) : passages;

  const noteIdentity = useMemo(() => qtNoteIdentity(qt), [qt]);

  const targetYoutubeUrl = qt?.video_url || DAILY_MANNA_CHANNEL_URL;
  const hasLoggedScroll = useRef(false);

  const openYoutube = () => {
    logAnalytics.youtubeClick('daily_manna');
    Linking.openURL(targetYoutubeUrl).catch((e) =>
      logger.error('DailyMannaScreen: YouTube 링크 열기 실패', e),
    );
  };

  // 오늘 QT([#352]): QT 날짜에 manna.or.kr에 올라온 QT 글을 외부 브라우저로 연다.
  // 그날 글을 아직 못 찾았거나 없으면 전체 QT 페이지로 대신 연다.
  const dailyQtUrl = useDailyQtUrl(qt?.date);
  const openDailyQt = () => {
    logAnalytics.dailyQtClick(dailyQtUrl === QT_ARCHIVE_URL ? 'archive' : 'found');
    Linking.openURL(dailyQtUrl).catch((e) =>
      logger.error('DailyMannaScreen: 오늘 QT 링크 열기 실패', e),
    );
  };

  const handleScroll = useCallback(
    ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (hasLoggedScroll.current) return;
      const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
      if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 50) {
        hasLoggedScroll.current = true;
        logAnalytics.scrollComplete('daily_manna');
      }
    },
    [],
  );

  useEffect(() => {
    const init = async () => {
      const loaded = await loadLocalData();
      const latestDate = loaded?.date ? new Date(loaded.date) : null;
      if (isQtDataStale(latestDate)) {
        logAnalytics.appDataSource('firestore', 'qt');
        await fetchFromServer();
      } else {
        logAnalytics.appDataSource(loaded ? 'cache' : 'none', 'qt');
      }
    };
    init().catch((e) => {
      logger.error('DailyMannaScreen init failed:', e);
      setIsLoading(false);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Fabric(New Architecture) 초기 렌더 버그 워크어라운드 (HomeScreen과 동일):
  // SPINNER/ERROR→CONTENT 분기 교체(reconciliation)를 없애고 항상 같은 컴포넌트 트리를 렌더한다.
  // 위젯 딥링크로 매일 만나 탭에 곧바로 진입(콜드 스타트)하면 분기 교체 트리가
  // 첫 커밋되지 않아 탭 전환 전까지 빈 화면이 되는 문제를 방지한다.
  // 로딩/에러 상태는 absoluteFill overlay로 표시한다.
  const showSpinner = isLoading && !qt;
  const showError = error && !qt;
  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={400}
        // 선택 탭이 참조 간 유일한 이동 수단이라 스크롤로 사라지면 안 된다([#173]).
        // 3 = 위에서부터 유튜브 카드 / 구분선 / 제목 행 / 선택 탭 슬롯
        stickyHeaderIndices={mode === 'paged' ? [3] : undefined}
      >
        {/* 카드(시리즈/날짜/유튜브 아이콘) 전체를 유튜브 바로가기 터치 영역으로 확장.
            오늘 QT 버튼([#352])은 주일 말씀 화면([#348])과 같은 구조로, 유튜브 카드 터치 영역을 카드 뒤에
            깔린 형제 Pressable(absoluteFill)로 두고 그 위 내용은 pointerEvents로 터치를 통과시킨다.
            버튼을 Pressable 안에 중첩하면 실기기(Android)에서 터치가 바깥 카드로 새고, 유튜브 아이콘을
            뒤쪽 영역에 맡기면 아이콘을 눌러도 반응이 없었다. 그래서 두 아이콘 버튼은 각자 자기
            Pressable로 터치를 직접 받는다 — 세 Pressable 모두 서로 부모·자식 관계가 아니다.
            cancelable={false}로 스크롤/스와이프 제스처가 터치를 탈취하지 못하게 한다. */}
        <View style={styles.seriesCard}>
          {/* 스크린리더에는 아래 유튜브 아이콘 버튼 하나만 노출한다(중복 방지). */}
          <Pressable
            style={styles.cardYoutubeArea}
            onPress={openYoutube}
            cancelable={false}
            testID="daily-card-youtube-area"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          />
          <View style={styles.seriesCardText} pointerEvents="none">
            {qt?.series_title ? (
              <Text style={styles.seriesTitleText}>{qt.series_title}</Text>
            ) : null}
            <Text style={styles.dateText}>{qt?.date}</Text>
          </View>
          <View style={styles.cardButtons} pointerEvents="box-none">
            <Pressable
              onPress={openDailyQt}
              cancelable={false}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 4 }}
              accessibilityRole="link"
              accessibilityLabel="오늘 QT 열기"
            >
              <SvgIcon
                name="BulletinNoteButton"
                width={CARD_BUTTON_WIDTH}
                height={CARD_BUTTON_HEIGHT}
                pointerEvents="none"
              />
            </Pressable>
            {/* hitSlop은 QT 버튼 쪽(left)을 4로 두어 두 버튼 사이 간격(8)에서 겹치지 않게 한다. */}
            <Pressable
              onPress={openYoutube}
              cancelable={false}
              hitSlop={{ top: 12, bottom: 12, left: 4, right: 8 }}
              accessibilityRole="link"
              accessibilityLabel="유튜브 매일 만나 영상 열기"
            >
              <SvgIcon
                name="YoutubeButton"
                width={CARD_BUTTON_WIDTH}
                height={CARD_BUTTON_HEIGHT}
                pointerEvents="none"
              />
            </Pressable>
          </View>
        </View>
        <View style={styles.smallDivider} />
        <View style={styles.titleRow}>
          <SelectableText text={processTitleText(qt?.title)} style={styles.titleText} />
          {passages.length > 0 ? (
            <TouchableOpacity
              onPress={copyAll}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="말씀 전체 복사"
              accessibilityRole="button"
            >
              <SvgIcon name="CopyIcon" size={20} fill={colors.textTertiary} pointerEvents="none" />
            </TouchableOpacity>
          ) : null}
        </View>
        {/* 선택 탭 자리. inline 모드에서도 슬롯을 렌더해야 stickyHeaderIndices가
            가리키는 자식 인덱스가 흔들리지 않는다. */}
        <View style={styles.tabSlot}>
          {mode === 'paged' ? (
            <ReferenceTabs
              labels={passages.map(p => p.label)}
              selectedIndex={selectedIndex}
              onSelect={setSelectedIndex}
            />
          ) : null}
        </View>
        <View style={styles.contentDivider} />
        {visiblePassages.length > 0 ? (
          visiblePassages.map((passage, index) => (
            <PassageBlock
              key={`${passage.label}-${index}`}
              passage={passage}
              onCopy={() => copyPassage(mode === 'paged' ? selectedIndex : index)}
            />
          ))
        ) : (
          <Text style={styles.contentUnavailableText}>
            오늘 말씀은 책을 참고해주세요
          </Text>
        )}
        {isSunday ? (
          <Text style={styles.noQuestionText}>오늘은 묵상 질문이 없습니다</Text>
        ) : meditationQuestions.length > 0 ? (
          <View style={styles.questionsContainer}>
            <View style={styles.questionsSectionHeader}>
              <Text style={styles.questionsSectionTitle}>묵상 질문</Text>
              <TouchableOpacity
                onPress={copyQuestions}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityLabel="묵상 질문 전체 복사"
                accessibilityRole="button"
              >
                <SvgIcon name="CopyIcon" size={18} fill={colors.textTertiary} pointerEvents="none" />
              </TouchableOpacity>
            </View>
            {meditationQuestions.map((question, index) => (
              <View key={index} style={styles.questionCard}>
                <Text style={styles.questionNumber}>
                  {index === 0 ? '•' : ''}
                </Text>
                {/* 제목·본문처럼 롱프레스로 구간을 골라 복사할 수 있게 한다([#298]). 질문은 줄 단위로
                    나뉘어 행마다 따로 그려지므로 선택도 행 단위다 — 전체 복사 버튼이 있으므로
                    줄 경계를 넘는 선택은 지원하지 않는다(디자인 유지, 리뷰 피드백 [#300]). */}
                <SelectableText text={question} style={styles.questionText} />
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
      {showSpinner && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={colors.textTertiary} />
        </View>
      )}
      {showError && (
        <View style={styles.loadingOverlay}>
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>데이터를 불러올 수 없습니다</Text>
            <TouchableOpacity onPress={onRefresh} style={styles.retryButton}>
              <Text style={styles.retryText}>다시 시도</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      <CopyToast message={toast} />
      {/* 복사에는 표시용 줄바꿈이 없는 원문 제목을 넘긴다([#174]) */}
      <MeditationNoteSheet source="qt" title={qt?.title} identity={noteIdentity} />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      // HomeScreen과 동일하게, 화면 배경은 아래 seriesCard(background 톤)와 대비되어야
      // 하므로 명시적으로 surface 톤을 지정한다.
      backgroundColor: colors.surface,
      marginHorizontal: 27,
      marginTop: 16,
    },
    scrollView: { flex: 1 },
    scrollContent: { paddingBottom: 40 },
    dateText: {
      color: colors.textTertiary,
      fontSize: 18,
      fontFamily: 'Pretendard-Regular',
    },
    seriesCard: {
      backgroundColor: colors.background,
      borderRadius: 22,
      // 버튼이 60 → 34로 낮아져도 카드 높이는 예전(아이콘 60 + 상하 여백 40)과 같게 유지([#348]).
      minHeight: 100,
      paddingHorizontal: 24,
      paddingVertical: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    cardYoutubeArea: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 22,
    },
    cardButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    seriesCardText: {
      flex: 1,
      gap: 4,
    },
    seriesTitleText: {
      color: colors.textSecondary,
      fontSize: 18,
      fontFamily: 'Pretendard-SemiBold',
    },
    smallDivider: {
      height: 3,
      width: 50,
      backgroundColor: colors.dividerStrong,
      marginBottom: 16,
    },
    contentDivider: {
      height: 1,
      backgroundColor: colors.divider,
      marginBottom: 16,
    },
    questionsSectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    questionsSectionTitle: {
      color: colors.textSecondary,
      fontSize: 18,
      fontFamily: 'Pretendard-Bold',
    },
    titleRow: {
      flexDirection: 'row',
      // 제목이 여러 줄이어도 전체 복사 버튼이 제목 블록의 세로 중앙에 오게 한다([#283]).
      alignItems: 'center',
      gap: 8,
      marginBottom: 16,
    },
    tabSlot: {
      // sticky 고정 시 색 띠로 보이지 않도록 화면 배경과 같은 톤을 쓴다
      backgroundColor: colors.surface,
    },
    titleText: {
      flex: 1,
      color: colors.textSecondary,
      fontSize: 28,
      fontFamily: 'Pretendard-Bold',
      flexWrap: 'wrap',
    },
    indexRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 8,
    },
    noQuestionText: {
      color: colors.textTertiary,
      fontSize: 14,
      fontFamily: 'Pretendard-Medium',
      marginBottom: 32,
    },
    contentUnavailableText: {
      color: colors.textTertiary,
      fontSize: 16,
      fontFamily: 'Pretendard-Regular',
      marginBottom: 32,
      fontStyle: 'italic',
    },
    questionsContainer: {
      backgroundColor: colors.infoPanelBlue,
      borderRadius: 15,
      padding: 20,
      gap: 12,
      marginBottom: 32,
    },
    questionCard: {
      flexDirection: 'row',
      gap: 8,
    },
    questionNumber: {
      color: colors.border,
      fontSize: 18,
      fontFamily: 'Pretendard-SemiBold',
      lineHeight: 24,
    },
    questionText: {
      flex: 1,
      color: colors.border,
      fontSize: 18,
      fontFamily: 'Pretendard-SemiBold',
      lineHeight: 24,
    },
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'transparent',
    },
    errorContainer: { justifyContent: 'center', alignItems: 'center' },
    errorText: {
      color: colors.textTertiary,
      fontSize: 16,
      fontFamily: 'Pretendard-Medium',
      marginBottom: 16,
    },
    retryButton: {
      borderWidth: 1,
      borderColor: colors.textTertiary,
      borderRadius: 10,
      paddingHorizontal: 24,
      paddingVertical: 10,
    },
    retryText: {
      color: colors.textTertiary,
      fontSize: 16,
      fontFamily: 'Pretendard-Bold',
    },
  });

export default DailyMannaScreen;
