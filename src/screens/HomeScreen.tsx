import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import MeditationNoteSheet from '../components/MeditationNoteSheet';
import SvgIcon from '../components/SvgIcon';
import { BRIDGE_INIT_DELAY_MS } from '../constants';
import { useAppGroupSync } from '../hooks/useAppGroupSync';
import { useFCMListener } from '../hooks/useFCMListener';
import { useSermonData } from '../hooks/useSermonData';
import { useWidgetSync } from '../hooks/useWidgetSync';
import { isSermonDataStale } from '../services/sermonService';
import { logAnalytics } from '../utils/analytics';
import logger from '../utils/logger';
import { processTitleText } from '../utils/textFormatting';
import Clipboard from '@react-native-clipboard/clipboard';
import CopyToast from '../components/CopyToast';
import PassageBlock from '../components/PassageBlock';
import ReferenceTabs from '../components/ReferenceTabs';
import SelectableText from '../components/SelectableText';
import { useScripturePassages } from '../hooks/useScripturePassages';
import { buildFullCopyText, buildPassageCopyText } from '../utils/copyText';
import { sermonNoteIdentity } from '../utils/meditationNoteIdentity';
import { useAppTheme } from '../hooks/useAppTheme';
import { useBulletinNoteUrl } from '../hooks/useBulletinNoteUrl';
import { ThemeColors } from '../theme/colors';

const SUNDAY_SERMON_YOUTUBE_URL = encodeURI('https://www.youtube.com/@만나');
// 날짜 카드 오른쪽 버튼(주보 말씀노트·유튜브) 크기 — 두 버튼을 같은 크기로 맞춘다([#348]).
const CARD_BUTTON_WIDTH = 44;
const CARD_BUTTON_HEIGHT = 34;

const HomeScreen = () => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { sermon, isLoading, setIsLoading, error, loadLocalData, fetchFromServer, onRefresh } =
    useSermonData();

  const { passages, mode } = useScripturePassages(sermon?.bible_references, sermon?.content);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 말씀이 바뀌면 보고 있던 참조 인덱스가 범위를 벗어날 수 있다.
  useEffect(() => setSelectedIndex(0), [sermon?.bible_references]);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1600);
  }, []);

  const copyPassage = useCallback(
    (index: number) => {
      Clipboard.setString(buildPassageCopyText(passages[index]));
      logAnalytics.contentCopy('home', 'passage');
      showToast('구절을 복사했어요');
    },
    [passages, showToast],
  );

  const copyAll = useCallback(() => {
    if (passages.length === 0) return;
    // 표시용 줄바꿈이 없는 원문 제목을 넘긴다([#166])
    Clipboard.setString(buildFullCopyText({ title: sermon?.title, passages }));
    logAnalytics.contentCopy('home', 'all');
    showToast('말씀 전체를 복사했어요');
  }, [passages, sermon?.title, showToast]);

  const visiblePassages = mode === 'paged' ? passages.slice(selectedIndex, selectedIndex + 1) : passages;

  const noteIdentity = useMemo(() => sermonNoteIdentity(sermon), [sermon]);

  const { performInitialSync } = useAppGroupSync({
    onDataSynced: loadLocalData,
    enabled: !isLoading,
  });

  useWidgetSync(sermon);
  useFCMListener(loadLocalData);

  useFocusEffect(
    useCallback(() => {
      logger.log('[Home] useFocusEffect: focus → loadLocalData');
      loadLocalData();
    }, [loadLocalData]),
  );

  const hasVideoUrl = Boolean(sermon?.video_url);
  const targetYoutubeUrl = sermon?.video_url || SUNDAY_SERMON_YOUTUBE_URL;
  const hasLoggedScroll = useRef(false);

  const openYoutube = () => {
    logAnalytics.youtubeClick('home');
    Linking.openURL(targetYoutubeUrl).catch(e =>
      logger.error('HomeScreen: YouTube 링크 열기 실패', e),
    );
  };

  // 주보 말씀노트([#348]): source_id(주보 예배안내 글)와 같은 주의 말씀노트 글을 외부 브라우저로 연다.
  // 말씀노트 글을 아직 못 찾았으면 주보 글로 대신 연다. source_id가 없으면 버튼을 반투명하게 두고, 누르면 안내 토스트만 띄운다 — 비활성 버튼이
  // 터치를 무시하면 부모 카드(유튜브)로 넘어가 엉뚱한 화면이 열리기 때문이다.
  const bulletinNoteUrl = useBulletinNoteUrl(sermon?.source_id, sermon?.date);
  const openBulletinNote = () => {
    if (!bulletinNoteUrl) {
      showToast('이번 주 주보 말씀노트를 찾지 못했어요');
      return;
    }
    logAnalytics.bulletinNoteClick('home');
    Linking.openURL(bulletinNoteUrl).catch(e =>
      logger.error('HomeScreen: 주보 말씀노트 링크 열기 실패', e),
    );
  };

  const handleScroll = useCallback(
    ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (hasLoggedScroll.current) return;
      const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
      if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 50) {
        hasLoggedScroll.current = true;
        logAnalytics.scrollComplete('home');
      }
    },
    [],
  );

  useEffect(() => {
    const init = async () => {
      logger.log('[Home] init: start');
      // AsyncStorage 읽기는 네이티브 브릿지 불필요 → 지연 없이 즉시 실행
      const loaded = await loadLocalData();
      logger.log('[Home] init: loadLocalData done, loaded=' + (loaded?.date ?? 'null'));

      if (Platform.OS === 'ios') {
        // 브릿지 초기화 대기 후 App Group 동기화 (네이티브 모듈 필요)
        await new Promise(resolve => setTimeout(resolve, BRIDGE_INIT_DELAY_MS));
        await performInitialSync();
        logger.log('[Home] init: performInitialSync done');
      }

      const latestDate = loaded?.date ? new Date(loaded.date) : null;
      if (isSermonDataStale(latestDate)) {
        logAnalytics.appDataSource('firestore', 'sermon');
        logger.log('[Home] init: data stale → fetchFromServer');
        await fetchFromServer();
        logger.log('[Home] init: fetchFromServer done');
      } else {
        logAnalytics.appDataSource(loaded ? 'cache' : 'none', 'sermon');
        logger.log('[Home] init: data fresh, skipping fetch');
      }
      logger.log('[Home] init: complete');
    };
    init().catch((e) => {
      logger.error('HomeScreen init failed:', e);
      setIsLoading(false);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- init must run once on mount; deps are stable callbacks

  // Fabric(New Architecture) 초기 렌더 버그 워크어라운드:
  // SPINNER→CONTENT 분기 교체(reconciliation)를 없애고 항상 같은 컴포넌트 트리를 렌더한다.
  // JsPager의 displayFixed가 tab 0을 display:none→flex로 전환할 때,
  // SafeAreaView+ScrollView가 이미 마운트된 상태로 함께 전환되어 Fabric이 올바르게 커밋한다.
  // 로딩/에러 상태는 absoluteFill overlay로 표시한다.
  const showSpinner = isLoading && !sermon;
  const showError = error && !sermon;
  logger.log('[Home] rendering, sermon=' + (sermon?.date ?? 'null') + ', isLoading=' + isLoading + ', showSpinner=' + showSpinner);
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
        {/* 카드(카테고리/날짜/유튜브 아이콘) 전체를 유튜브 바로가기 터치 영역으로 확장.
            주보 말씀노트 버튼([#348])을 유튜브 Pressable 안에 중첩하면 실기기(Android)에서 터치가
            바깥 카드로 넘어가 유튜브가 열렸다. 그래서 유튜브 카드 터치 영역은 카드 뒤에 깔린 형제
            Pressable(absoluteFill)로 두고, 그 위의 내용은 pointerEvents로 터치를 통과시킨다.
            다만 유튜브 아이콘까지 뒤쪽 영역에 맡기면 1.3.0 실기기(Android)에서 아이콘을 눌러도
            반응이 없었다. 그래서 두 아이콘 버튼은 각자 자기 Pressable로 터치를 직접 받는다 —
            세 Pressable 모두 서로 부모·자식 관계가 아니다.
            cancelable={false}로 스크롤/스와이프 제스처가 터치를 탈취하지 못하게 한다. */}
        <View style={styles.seriesCard}>
          {/* 스크린리더에는 아래 유튜브 아이콘 버튼 하나만 노출한다(중복 방지). */}
          <Pressable
            style={styles.cardYoutubeArea}
            onPress={openYoutube}
            cancelable={false}
            testID="home-card-youtube-area"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          />
          <View style={styles.seriesCardText} pointerEvents="none">
            {sermon?.category ? (
              <Text style={styles.cardTitleText}>{sermon.category}</Text>
            ) : null}
            <Text style={styles.seriesDateText}>{sermon?.date}</Text>
          </View>
          <View style={styles.cardButtons} pointerEvents="box-none">
            <Pressable
              onPress={openBulletinNote}
              cancelable={false}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 4 }}
              accessibilityRole="link"
              accessibilityLabel="주보 말씀노트 열기"
              accessibilityState={{ disabled: !bulletinNoteUrl }}
            >
              <SvgIcon
                name="BulletinNoteButton"
                width={CARD_BUTTON_WIDTH}
                height={CARD_BUTTON_HEIGHT}
                pointerEvents="none"
                opacity={bulletinNoteUrl ? 1 : 0.4}
              />
            </Pressable>
            {/* video_url이 아직 없는 설교(주보 등록 직후)는 버튼을 반투명하게 표시해
                비활성 상태임을 알린다([#279]). 클릭은 계속 가능 — 기본 채널 링크로 이동한다.
                hitSlop은 말씀노트 버튼 쪽(left)을 4로 두어 두 버튼 사이 간격(8)에서 겹치지 않게 한다. */}
            <Pressable
              onPress={openYoutube}
              cancelable={false}
              hitSlop={{ top: 12, bottom: 12, left: 4, right: 8 }}
              accessibilityRole="link"
              accessibilityLabel="유튜브 설교 영상 열기"
            >
              <SvgIcon
                name="YoutubeButton"
                width={CARD_BUTTON_WIDTH}
                height={CARD_BUTTON_HEIGHT}
                pointerEvents="none"
                opacity={hasVideoUrl ? 1 : 0.4}
              />
            </Pressable>
          </View>
        </View>
        <View style={styles.smallDivider} />
        <View style={styles.titleRow}>
          <SelectableText text={processTitleText(sermon?.title)} style={styles.titleText} />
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
        {/* 선택 탭 자리. inline 모드에서도 슬롯을 비워두지 않고 렌더해야
            stickyHeaderIndices가 가리키는 자식 인덱스가 흔들리지 않는다. */}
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
        {visiblePassages.map((passage, index) => (
          <PassageBlock
            key={`${passage.label}-${index}`}
            passage={passage}
            onCopy={() => copyPassage(mode === 'paged' ? selectedIndex : index)}
          />
        ))}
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
      <MeditationNoteSheet source="sermon" title={sermon?.title} identity={noteIdentity} />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      // 화면 자체 배경은 항상 밝은 카드(surface) 톤 — 아래 seriesCard(background 톤)와
      // 대비되어야 하므로 네비게이션 기본 배경에 기대지 않고 명시적으로 지정한다.
      backgroundColor: colors.surface,
      marginHorizontal: 27,
      marginTop: 16,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingBottom: 40,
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
    seriesCard: {
      backgroundColor: colors.background,
      borderRadius: 22,
      // 버튼이 60 → 34로 낮아져도 카드 높이는 예전(아이콘 60 + 상하 여백 40)과 같게 유지([#348]).
      minHeight: 100,
      paddingHorizontal: 25,
      paddingVertical: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    seriesCardText: {
      flex: 1,
      gap: 4,
      marginRight: 12,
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
    cardTitleText: {
      color: colors.textSecondary,
      fontSize: 18,
      fontFamily: 'Pretendard-SemiBold',
    },
    seriesDateText: {
      color: colors.textTertiary,
      fontSize: 18,
      fontFamily: 'Pretendard-Regular',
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
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'transparent',
    },
    errorContainer: {
      justifyContent: 'center',
      alignItems: 'center',
    },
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

export default HomeScreen;
