import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Alert,
  Image,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getMessaging,
  getToken,
  requestPermission,
  AuthorizationStatus,
} from '@react-native-firebase/messaging';
import DeviceInfo from 'react-native-device-info';
import Svg, { Path } from 'react-native-svg';
import SvgIcon from '../components/SvgIcon';
import { useWidgetInstall } from '../components/WidgetInstallProvider';
import { MainTabParamList, RootStackParamList } from '../types/navigation';
import { compareSermon, FCM_SERMON_KEY, Sermon, WorshipType, WorshipSetting, WORSHIP_SETTINGS, USER_WORSHIP_SETTING_KEY, DEFAULT_WORSHIP_TYPE } from '../types/Sermon';
import { FCM_QT_KEY } from '../types/QT';
import WidgetUpdateModule from '../types/WidgetUpdateModule';
import { fetchLegacySermonFromCache, fetchLatestSermonFromAsyncStorage, fetchLatestSermonFromServer, fetchLatestWeeklySermonsFromAsyncStorage, fetchLatestWeeklySermonsFromServer, mergeFreshWeeklyResults, pushSermonToWidget, saveLegacySermonToCache, saveSermonToAsyncStorage, syncSelectedSermonToWidget, saveWeeklySermonsToAsyncStorage } from '../services/sermonService';
import { fetchLatestQtFromServer, pushQtToWidget } from '../services/qtService';
import { LOCAL_STORAGE_KEYS, LocalStorageService, StorageData } from '../services/localStorageService';
import { logAnalytics } from '../utils/analytics';
import { getDevWorshipTimeOverride, getEffectiveNow, setDevWorshipTimeOverride } from '../utils/devWorshipTimeOverride';
import logger from '../utils/logger';
import { useAppTheme } from '../hooks/useAppTheme';
import { ThemeColors } from '../theme/colors';
import { toIsoWeek } from '../utils/isoWeek';
import { resolveNextWorshipDateTime, selectGatedWeeklySermon } from '../utils/worshipSchedule';

type Props = NativeStackScreenProps<RootStackParamList, 'SettingsScreen'>;

type MainTabName = keyof MainTabParamList;

// 앱 아이콘으로 실행했을 때 처음 보여줄 탭([#305]). 위젯 딥링크는 이 설정과 무관하게
// 위젯이 가리키는 탭으로 연다. 저장값은 App.tsx가 읽어 다음 실행부터 적용된다.
const DEFAULT_TAB_OPTIONS: { name: MainTabName }[] = [
  { name: '주일 말씀' },
  { name: '매일 만나' },
];

const SettingsScreen = ({ navigation }: Props) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { installedTypes, openSheet: openWidgetInstallSheet } = useWidgetInstall();
  const hasInstalledWidget = (installedTypes?.length ?? 0) > 0;
  const [showDeveloperMenu, setShowDeveloperMenu] = useState(false);
  const [tapCount, setTapCount] = useState(0);
  const [fcmToken, setFcmToken] = useState<string | null>(null);
  const [youtubeLinkEnabled, setYoutubeLinkEnabled] = useState(false);
  const [defaultTab, setDefaultTab] = useState<MainTabName>('주일 말씀');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedWorship, setSelectedWorship] = useState<WorshipSetting>(DEFAULT_WORSHIP_TYPE);
  const [devTimeOverride, setDevTimeOverrideState] = useState<Date | null>(null);
  const [isSendingDiagnostics, setIsSendingDiagnostics] = useState(false);
  // 연타 시 리렌더 전에 들어온 두 번째 탭도 막도록 state가 아닌 ref로 가드한다(state는 버튼 표시용).
  const sendingDiagnosticsRef = useRef(false);

  // Firestore를 항상 신뢰하고 새로 조회하면, useFCMListener가 방금 FCM payload로 legacy
  // 전용 캐시에 반영해둔 내용이 있어도(예: 테스트 도구처럼 FCM만 보내고 Firestore는 아직
  // 안 쓴 경우) 무시하고 옛날 Firestore 문서로 덮어써버린다. 캐시된 값과 새로 받아온 값을
  // 비교해 실제로 더 최신인 쪽을 쓴다 — 정상적인 경우(백엔드가 Firestore도 같이 씀)엔
  // 항상 fresh가 이기므로 동작이 그대로다.
  //
  // FCM_SERMON_KEY가 아니라 LEGACY_SERMON_CACHE_KEY 전용 캐시를 봐야 한다 — FCM_SERMON_KEY는
  // 예배시간 설정에 따라 sermons-v2 문서로도 덮어써지는 "지금 화면" 슬롯이라, 특정
  // 예배시간을 보다가 '전체'로 돌아오면 그 sermons-v2 내용을 legacy 내용으로 착각하는
  // 사고가 났다(실사용자 리포트).
  const fetchReconciledLegacySermon = async (): Promise<Sermon | null> => {
    const [cached, fresh] = await Promise.all([
      fetchLegacySermonFromCache(),
      fetchLatestSermonFromServer(),
    ]);
    const winner = compareSermon(cached, fresh) > 0 ? cached : fresh;
    if (winner) {
      await saveLegacySermonToCache(winner);
    }
    return winner;
  };

  const handleWorshipChange = async (type: WorshipSetting) => {
    setSelectedWorship(type);
    logAnalytics.worshipSettingChange(type);
    logAnalytics.setWorshipSetting(type);
    try {
      await AsyncStorage.setItem(USER_WORSHIP_SETTING_KEY, type);
      // iOS: NotificationService(Extension)는 RN AsyncStorage를 못 읽으므로 App Group에도
      // 미러링해둔다([#306]). Android는 no-op(네이티브가 AsyncStorage를 직접 읽는다).
      if (WidgetUpdateModule) {
        await WidgetUpdateModule.setWorshipSetting(type);
      }
      if (type === 'ALL') {
        // 전체: 레거시 단일 최신 문서 경로([#278]) — weekly_sermons 캐시/매칭 로직 사용 안 함
        const legacy = await fetchReconciledLegacySermon();
        if (legacy) {
          await saveSermonToAsyncStorage(legacy);
          await pushSermonToWidget(legacy);
        }
      } else {
        await syncSelectedSermonToWidget(type);
      }
    } catch (error) {
      logger.error('예배 시간 설정 저장 실패:', error);
    }
  };

  const toggleDeveloperMenu = () => {
    const newTapCount = tapCount + 1;
    setTapCount(newTapCount);
    if (newTapCount >= 5) {
      setShowDeveloperMenu(!showDeveloperMenu);
      setTapCount(0);
    }
  };

  const setWidgetOption = async (value: boolean) => {
    setYoutubeLinkEnabled(value);
    const target = value ? 'youtube_link' : 'main_app';
    logAnalytics.widgetOptionChange(target);
    logAnalytics.setWidgetLinkTarget(target);
    try {
      if (WidgetUpdateModule) {
        await WidgetUpdateModule.setYoutubeLinkEnabled(value);
      }
    } catch (error) {
      logger.error('YouTube 링크 설정 저장 실패:', error);
      setYoutubeLinkEnabled(!value);
    }
  };

  // App.tsx가 initialTabName을 앱 시작 시 한 번만 읽어 탭 네비게이터에 넘기므로([#305]),
  // 여기서 값을 바꿔도 지금 켜져 있는 세션에는 반영되지 않는다. 사용자가 이를 알기 어려워
  // "왜 안 바뀌지"로 오인할 수 있어([#316]) 재시작이 필요하다는 안내를 보여준다.
  const setDefaultTabOption = async (name: MainTabName) => {
    const previous = defaultTab;
    if (previous === name) return;
    setDefaultTab(name);
    logAnalytics.defaultScreenChange(name === '주일 말씀' ? 'sunday_sermon' : 'daily_qt');
    try {
      await LocalStorageService.set<StorageData['DEFAULT_MAIN_TAB']>(
        LOCAL_STORAGE_KEYS.DEFAULT_MAIN_TAB,
        { name },
      );
      Alert.alert('안내', '변경한 기본 화면은 앱을 완전히 종료한 후 다시 실행하면 적용됩니다.');
    } catch (error) {
      logger.error('기본 화면 설정 저장 실패:', error);
      setDefaultTab(previous);
    }
  };

  // 화면에 지금 보여줄 것: '전체'가 아니면 sermons-v2 주간 데이터에서 선택된 예배를 찾고,
  // 없으면(주간 데이터가 아직 없거나 '전체' 설정) 레거시 'sermons' 컬렉션 단일 최신
  // 문서로 폴백한다. handleWorshipChange/useSermonData.fetchFromServer와 동일한 분기
  // 규칙([#278]).
  //
  // weekly 캐시는 지금 설정이 무엇이든 항상 같이 최신화해둔다 — 안 그러면 반대 옵션으로
  // 나중에 설정을 바꿨을 때 새로고침을 다시 눌러야만 최신 내용이 보이는 문제가 있었다
  // ([#302]).
  //
  // legacy는 fetchReconciledLegacySermon(캐시-vs-fresh 비교)이 아니라 항상
  // fetchLatestSermonFromServer로 직접 새로 받아온다 — "새로고침" 버튼은 사용자가
  // 명시적으로 "지금 서버에 있는 걸 그대로 보여달라"는 뜻이라 캐시를 신뢰하면 안 된다.
  // 예전엔 여기도 reconciledLegacySermon을 썼는데, FCM 테스트로 남은 legacy 캐시가
  // 실제보다 미래 날짜를 갖고 있으면 새로고침을 아무리 눌러도 그 캐시만 계속 이겨서
  // 서버의 진짜 최신 내용이 영원히 안 보이는 사고가 났다(실사용자 리포트로 발견).
  const fetchLatestSermonRespectingWorshipSetting = async (): Promise<Sermon | null> => {
    const worshipSetting =
      ((await AsyncStorage.getItem(USER_WORSHIP_SETTING_KEY)) as WorshipSetting) || DEFAULT_WORSHIP_TYPE;

    const [weekly, legacy] = await Promise.all([
      fetchLatestWeeklySermonsFromServer(),
      fetchLatestSermonFromServer(),
    ]);

    if (legacy) {
      await saveLegacySermonToCache(legacy);
    }

    if (weekly.length > 0) {
      // 서버는 최근 2주를 돌려준다. 캐시에 통째로 덮어쓰지 않고 병합해 FCM으로만 받아둔 항목을 보존한다
      // ([ISSUE-329]).
      const merged = mergeFreshWeeklyResults(await fetchLatestWeeklySermonsFromAsyncStorage(), weekly);
      await saveWeeklySermonsToAsyncStorage(merged);
      if (worshipSetting !== 'ALL') {
        // "새로고침"이라고 서버 최신 문서를 그대로 보여주면 안 된다 — 이 예배시간의 예배 시각이
        // 아직 안 됐다면 지난주 말씀을 보여주고, 시각이 되면 이번 주 말씀으로 넘어가야 한다
        // ([ISSUE-315], [ISSUE-329]). 게이팅을 거치지 않던 `weekly.find(...) || weekly[0]`가
        // 주일 9:50 전에 이번 주 말씀을 노출하던 원인이다.
        return (
          selectGatedWeeklySermon(
            merged,
            worshipSetting,
            await fetchLatestSermonFromAsyncStorage(),
            await getEffectiveNow(),
          ) ?? legacy
        );
      }
    }
    return legacy;
  };

  const clearAndRefreshStorage = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    logAnalytics.dataRefresh();
    try {
      const [sermon, qt] = await Promise.all([
        fetchLatestSermonRespectingWorshipSetting(),
        fetchLatestQtFromServer(),
      ]);
      const keysToRemove: string[] = [];
      if (sermon) keysToRemove.push(FCM_SERMON_KEY);
      if (qt) keysToRemove.push(FCM_QT_KEY);
      if (keysToRemove.length === 0) {
        Alert.alert('알림', '서버에서 데이터를 찾을 수 없습니다.');
        return;
      }
      await AsyncStorage.multiRemove(keysToRemove);
      if (sermon) await AsyncStorage.setItem(FCM_SERMON_KEY, JSON.stringify(sermon));
      if (qt) await AsyncStorage.setItem(FCM_QT_KEY, JSON.stringify(qt));
      // 두 위젯을 동시에 갱신하면(Promise.all) 네이티브 쪽 위젯 갱신 요청이 겹쳐 일부가
      // 누락되는 것처럼 보이는 경우가 있어, 순차적으로 호출해 각각 확실히 반영되게 한다.
      if (sermon) {
        await pushSermonToWidget(sermon).catch((e) => logger.error('위젯(설교) 갱신 실패:', e));
      }
      if (qt) {
        await pushQtToWidget(qt).catch((e) => logger.error('위젯(QT) 갱신 실패:', e));
      }
      Alert.alert('완료', '데이터를 새로 불러왔습니다.');
    } catch (error) {
      logger.error('Error refreshing data:', error);
      const code = (error as { code?: string }).code ?? '';
      if (code.includes('unavailable') || code.includes('deadline-exceeded')) {
        Alert.alert('네트워크 오류', '인터넷 연결을 확인하고 다시 시도해주세요.');
      } else if (code.includes('permission-denied') || code.includes('resource-exhausted')) {
        Alert.alert('서버 오류', '서버에 접근할 수 없습니다. 잠시 후 다시 시도해주세요.');
      } else {
        Alert.alert('오류', '데이터 불러오기에 실패했습니다. 잠시 후 다시 시도해주세요.');
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const inspectStorage = async () => {
    logger.log('Inspecting AsyncStorage...');
    try {
      const keys = await AsyncStorage.getAllKeys();
      logger.log('AsyncStorage keys:', keys);
      for (const key of keys) {
        const value = await AsyncStorage.getItem(key);
        // 묵상 메모([#174])처럼 JSON이 아닌 평문 값도 있어 파싱 실패 시 원문을 그대로 찍는다.
        // 예전에는 첫 평문 키에서 throw되어 나머지 키 검사가 통째로 중단됐다.
        let parsed: unknown = value;
        try {
          parsed = JSON.parse(value || '{}');
        } catch {
          // 평문 값 — value를 그대로 쓴다
        }
        logger.log(`Key: ${key}`, parsed);
      }
    } catch (error) {
      logger.error('Error inspecting AsyncStorage:', JSON.stringify(error, null, 2));
    }
  };

  const registerMockWeeklySermons = async () => {
    try {
      const today = new Date();
      const diffToSunday = 7 - today.getDay();
      const sunday = new Date(today);
      sunday.setDate(today.getDate() + (diffToSunday === 7 ? 0 : diffToSunday));
      const saturday = new Date(sunday);
      saturday.setDate(sunday.getDate() - 1);
      const sundayStr = sunday.toISOString().split('T')[0];
      const saturdayStr = saturday.toISOString().split('T')[0];
      const weekStr = toIsoWeek(sunday);

      const worshipOptions = [
        { type: 'SAT_1700' as WorshipType, dayLabel: '토요일 오후 5시', date: saturdayStr },
        { type: 'SUN_0950' as WorshipType, dayLabel: '주일 9시 50분', date: sundayStr },
        { type: 'SUN_1150' as WorshipType, dayLabel: '주일 11시 50분', date: sundayStr },
        { type: 'SUN_1430' as WorshipType, dayLabel: '주일 2시 30분', date: sundayStr },
      ];

      const mockSermons = worshipOptions.map((opt) => ({
        id: `mock-weekly-${opt.type}-${weekStr}`,
        title: `[${opt.dayLabel}] 생명의 말씀`,
        content: `이것은 ${opt.dayLabel} 묵상만개 모의 말씀입니다.\n어떠한 상황 속에서도 기쁨으로 살아갑시다. (${opt.date})`,
        date: opt.date,
        week: weekStr,
        worship_type: opt.type,
        video_url: 'https://www.youtube.com/watch?v=mock',
        created_at: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
        updated_at: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
      }));

      await saveWeeklySermonsToAsyncStorage(mockSermons);
      await syncSelectedSermonToWidget(selectedWorship);
      Alert.alert('성공', `주간 모의 데이터(4개)가 로컬 캐시에 등록되었습니다.\nweek: ${weekStr}\n현재 설정된 예배(${selectedWorship})로 동기화되었습니다.`);
    } catch (error) {
      logger.error('모의 데이터 등록 실패:', error);
      Alert.alert('오류', '모의 데이터 등록에 실패했습니다.');
    }
  };

  // __DEV__ 전용 QA 도구([ISSUE-315]): 기기 시계를 직접 안 건드리고도 예배시간 게이팅
  // 경계(hasWorshipTimeArrived)를 자유롭게 시뮬레이션한다. setDevWorshipTimeOverride/
  // getDevWorshipTimeOverride는 __DEV__가 아니면 내부적으로 항상 no-op/null이므로,
  // 프로덕션 빌드에서 실수로 눌려도 실제 동작에는 영향이 없다.
  const formatDevTime = (date: Date) =>
    date.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

  const setDevTimeToBeforeNextWorship = async () => {
    if (selectedWorship === 'ALL') {
      Alert.alert('안내', '먼저 위에서 특정 예배시간을 선택하세요. ("전체"는 시각 게이팅 대상이 아닙니다)');
      return;
    }
    const next = resolveNextWorshipDateTime(selectedWorship);
    const target = new Date(next.getTime() - 60000); // 1분 전
    await setDevWorshipTimeOverride(target);
    setDevTimeOverrideState(target);
    Alert.alert(
      '가상 시각 설정됨',
      `${formatDevTime(target)}\n(다음 ${selectedWorship} 예배 1분 전)\n\n` +
        '이 상태로 FCM을 보내면 게이팅으로 화면/위젯이 안 바뀌어야 합니다. ' +
        '"가상 시각 +2분" 버튼으로 경계를 넘겨보세요.',
    );
  };

  const advanceDevTime = async (minutes: number) => {
    const base = devTimeOverride ?? new Date();
    const next = new Date(base.getTime() + minutes * 60000);
    await setDevWorshipTimeOverride(next);
    setDevTimeOverrideState(next);
  };

  const clearDevTimeOverride = async () => {
    await setDevWorshipTimeOverride(null);
    setDevTimeOverrideState(null);
  };

  useEffect(() => {
    const loadYoutubeLinkSetting = async () => {
      try {
        if (WidgetUpdateModule) {
          const enabled = await WidgetUpdateModule.getYoutubeLinkEnabled();
          setYoutubeLinkEnabled(enabled);
        }
      } catch (error) {
        logger.error('YouTube 링크 설정 불러오기 실패:', error);
      }
    };
    loadYoutubeLinkSetting();
  }, []);

  useEffect(() => {
    if (!__DEV__) return;
    getDevWorshipTimeOverride().then(setDevTimeOverrideState);
  }, []);

  useEffect(() => {
    const loadDefaultTabSetting = async () => {
      try {
        const saved = await LocalStorageService.get<StorageData['DEFAULT_MAIN_TAB']>(
          LOCAL_STORAGE_KEYS.DEFAULT_MAIN_TAB,
        );
        const option = DEFAULT_TAB_OPTIONS.find(o => o.name === saved?.name);
        if (option) {
          setDefaultTab(option.name);
        }
      } catch (error) {
        logger.error('기본 화면 설정 불러오기 실패:', error);
      }
    };
    loadDefaultTabSetting();
  }, []);

  useEffect(() => {
    const loadWorshipSetting = async () => {
      try {
        const saved = await AsyncStorage.getItem(USER_WORSHIP_SETTING_KEY);
        if (saved) {
          setSelectedWorship(saved as WorshipSetting);
        }
      } catch (error) {
        logger.error('예배 시간 설정 불러오기 실패:', error);
      }
    };
    loadWorshipSetting();
  }, []);

  useEffect(() => {
    const getFCMToken = async () => {
      try {
        if (Platform.OS === 'ios') {
          const authStatus = await requestPermission(getMessaging());
          const enabled =
            authStatus === AuthorizationStatus.AUTHORIZED ||
            authStatus === AuthorizationStatus.PROVISIONAL;
          if (!enabled) {
            logger.log('FCM 알림 권한이 없습니다.');
            return;
          }
        }
        const token = await getToken(getMessaging());
        setFcmToken(token);
        logger.log('FCM Token:', token);
      } catch (error) {
        logger.error('FCM 토큰 가져오기 실패:', error);
      }
    };
    getFCMToken();
  }, []);

  const copyFCMToken = async () => {
    if (fcmToken) {
      Clipboard.setString(fcmToken);
      Alert.alert(
        '복사 완료',
        'FCM 토큰이 클립보드에 복사되었습니다.\n\n다음 명령어로 테스트하세요:\nnode test_fcm.js sendTest [복사한 토큰]',
      );
    }
  };

  const sendWidgetDiagnostics = async () => {
    if (sendingDiagnosticsRef.current) {
      return;
    }
    sendingDiagnosticsRef.current = true;
    setIsSendingDiagnostics(true);
    try {
      const sent = await WidgetUpdateModule?.reportWidgetDiagnostics();
      if (!sent) {
        Alert.alert('알림', '이 기기에서는 위젯 진단 리포트를 지원하지 않습니다.');
        return;
      }
      // 클립보드 복사는 네이티브(Android)가 resolve 전에 끝낸다 — 큰 텍스트를 JS에서 다시 복사하지 않는다.
      Alert.alert('완료', '위젯 진단 리포트를 전송하고 클립보드에 복사했습니다.');
    } catch (error) {
      const code = (error as { code?: string }).code;
      // 이미 전송 중인 요청이 있으면 그 결과 알림이 뜨므로 조용히 무시한다.
      if (code === 'WIDGET_DIAGNOSTICS_IN_FLIGHT') {
        return;
      }
      logger.error('위젯 진단 리포트 전송 실패:', error);
      if (code === 'WIDGET_DIAGNOSTICS_CLIPBOARD_ERROR') {
        Alert.alert('알림', '위젯 진단 리포트는 전송했지만 클립보드 복사에 실패했습니다.');
        return;
      }
      Alert.alert('오류', '위젯 진단 리포트 전송에 실패했습니다.');
    } finally {
      sendingDiagnosticsRef.current = false;
      setIsSendingDiagnostics(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
        >
          {/* 텍스트 '‹'는 폰트에 따라 깨져 보이고, BackButton.svg는 흰색 PNG라
              밝은 배경에서 안 보인다. 헤더 텍스트 색(#49454F)으로 인라인 셰브론을 그린다.
              pointerEvents="none"으로 아이콘 직접 탭도 부모로 통과시킨다(ISSUE-138 패턴). */}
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
        <Text style={styles.headerTitle}>설정</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* 위젯 설정 섹션 */}
        <Text style={styles.sectionLabel}>위젯 설정</Text>
        {/* [ISSUE-356] 홈 화면 위젯 추가 — 첫 실행 팝업과 같은 안내 시트를 연다. 위젯이 있어도
            다른 위젯을 더 추가할 수 있게 항상 누를 수 있다. */}
        <TouchableOpacity
          style={[styles.sectionCard, styles.widgetInstallRow]}
          onPress={() => openWidgetInstallSheet('settings')}
          accessibilityRole="button"
          testID="settings-widget-install-row"
        >
          <View style={styles.widgetInstallTexts}>
            <Text style={styles.widgetInstallTitle}>홈 화면 위젯 추가</Text>
            <Text style={styles.widgetInstallDescription}>오늘의 말씀을 홈 화면에서 바로 봐요</Text>
          </View>
          {hasInstalledWidget ? (
            <Text style={styles.widgetInstallBadge}>추가됨</Text>
          ) : (
            <Svg width={8} height={14} viewBox="0 0 13 22" pointerEvents="none">
              <Path
                d="M2 2 L10 11 L2 20"
                stroke={colors.textMuted}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          )}
        </TouchableOpacity>
        <View style={styles.sectionCard}>
          <Text style={styles.sectionDescription}>위젯을 누르면 어디로 이동할까요?</Text>
          <View style={styles.optionRow}>
            <TouchableOpacity style={styles.optionItem} onPress={() => setWidgetOption(false)}>
              <View style={styles.optionCard}>
                <View style={styles.appPreview}>
                  <Image
                    source={require('../assets/image/20250416_meditation_icon.png')}
                    style={styles.appPreviewIcon}
                  />
                  <Text style={styles.appPreviewText}>묵상만개</Text>
                </View>
              </View>
              <Text style={[styles.optionLabel, !youtubeLinkEnabled && styles.optionLabelActive]}>
                메인 앱 화면(기본)
              </Text>
              <View style={styles.radioButton}>
                {!youtubeLinkEnabled && <View style={styles.radioInner} />}
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.optionItem} onPress={() => setWidgetOption(true)}>
              <View style={styles.optionCard}>
                <SvgIcon name="YoutubeButton" width={26} height={20} />
              </View>
              <Text style={[styles.optionLabel, youtubeLinkEnabled && styles.optionLabelActive]}>
                유튜브 링크
              </Text>
              <View style={styles.radioButton}>
                {youtubeLinkEnabled && <View style={styles.radioInner} />}
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* 기본 화면 설정 섹션 */}
        <Text style={styles.sectionLabel}>기본 화면 설정</Text>
        <View style={styles.sectionCard}>
          <Text style={styles.sectionDescription}>앱을 열면 어떤 화면을 먼저 보여줄까요?</Text>
          <View style={styles.worshipGrid}>
            {DEFAULT_TAB_OPTIONS.map(option => {
              const isSelected = defaultTab === option.name;
              return (
                <TouchableOpacity
                  key={option.name}
                  style={[styles.worshipCard, isSelected && styles.worshipCardActive]}
                  onPress={() => setDefaultTabOption(option.name)}
                >
                  <Text
                    style={[
                      styles.worshipCardText,
                      isSelected && styles.worshipCardTextActive,
                    ]}
                  >
                    {option.name}
                  </Text>
                  <View style={styles.radioButton}>
                    {isSelected && <View style={styles.radioInner} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 예배 시간 설정 섹션 */}
        <Text style={styles.sectionLabel}>예배 시간 설정</Text>
        <View style={styles.sectionCard}>
          <Text style={styles.sectionDescription}>
            참석하시는 예배 시간에 맞게 말씀을 표시합니다.
          </Text>
          <View style={styles.worshipGrid}>
            {WORSHIP_SETTINGS.map((w) => {
              const isSelected = selectedWorship === w.key;

              return (
                <TouchableOpacity
                  key={w.key}
                  style={[
                    styles.worshipCard,
                    isSelected && styles.worshipCardActive,
                  ]}
                  onPress={() => handleWorshipChange(w.key)}
                >
                  <Text
                    style={[
                      styles.worshipCardText,
                      isSelected && styles.worshipCardTextActive,
                    ]}
                  >
                    {w.label}
                  </Text>
                  <View style={styles.radioButton}>
                    {isSelected && <View style={styles.radioInner} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 앱 관리 섹션 (여러 번 탭하면 숨겨진 개발자 메뉴가 열린다)
            activeOpacity={1}로 누름 효과를 없애 버튼임을 인지하지 못하게 한다. */}
        <TouchableOpacity onPress={toggleDeveloperMenu} activeOpacity={1}>
          <Text style={styles.sectionLabel}>앱 관리</Text>
        </TouchableOpacity>
        <View style={styles.sectionCard}>
          <Text style={styles.sectionDescription}>
            교회 홈페이지에서 최신 설교 말씀을 받아옵니다.
          </Text>
          <TouchableOpacity
            onPress={clearAndRefreshStorage}
            style={[styles.primaryButton, isRefreshing && styles.primaryButtonDisabled]}
            disabled={isRefreshing}
          >
            <Text style={styles.primaryButtonText}>
              {isRefreshing ? '불러오는 중...' : '데이터 새로고침'}
            </Text>
          </TouchableOpacity>

          {showDeveloperMenu && (
            <>
              <TouchableOpacity onPress={inspectStorage} style={styles.devButton}>
                <Text style={styles.devButtonText}>스토리지 검사</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={registerMockWeeklySermons} style={styles.devButton}>
                <Text style={styles.devButtonText}>주간 모의 데이터 등록 (로컬 캐시)</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={copyFCMToken} style={styles.fcmButton}>
                <Text style={styles.devButtonText}>FCM 토큰 복사</Text>
                {fcmToken ? (
                  <Text style={styles.fcmTokenText} numberOfLines={2}>
                    {fcmToken.substring(0, 50)}...
                  </Text>
                ) : (
                  <Text style={styles.fcmLoadingText}>토큰 로딩 중...</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={sendWidgetDiagnostics}
                disabled={isSendingDiagnostics}
                style={styles.devButton}>
                <Text style={styles.devButtonText}>
                  {isSendingDiagnostics ? '위젯 진단 리포트 전송 중...' : '위젯 진단 리포트 전송'}
                </Text>
              </TouchableOpacity>

              {/* [ISSUE-315] __DEV__ 전용 — 프로덕션 빌드에서는 기능이 no-op이라 혼란을
                  막기 위해 UI 자체도 렌더링하지 않는다. */}
              {__DEV__ && (
                <>
                  <View style={styles.fcmButton}>
                    <Text style={styles.devButtonText}>
                      가상 시각(예배시간 게이팅 QA): {devTimeOverride ? formatDevTime(devTimeOverride) : '사용 안 함(실제 시각)'}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={setDevTimeToBeforeNextWorship} style={styles.devButton}>
                    <Text style={styles.devButtonText}>가상 시각 → 다음 예배 1분 전</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => advanceDevTime(2)} style={styles.devButton}>
                    <Text style={styles.devButtonText}>가상 시각 +2분 (경계 넘기기)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={clearDevTimeOverride} style={styles.devButton}>
                    <Text style={styles.devButtonText}>가상 시각 해제(실제 시각으로 복귀)</Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
        </View>

        <View style={styles.aboutSpacer} />
        {/* About this app — 콘텐츠가 짧으면 화면 하단 고정, 길면 스크롤 끝 */}
        <View style={styles.aboutSection}>
          <Text style={styles.aboutTitle}>About this app</Text>
          <Text style={styles.aboutText}>묵상만개 Meditation Blossom</Text>
          <TouchableOpacity onPress={() => Linking.openURL('https://manna.or.kr/somoim/190510/')}>
            <Text style={styles.aboutText}>2026 만개하다 미니프로젝트</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => Linking.openURL('https://manna.or.kr/somoim/130539/')}>
            <Text style={styles.aboutText}>개발 : 만개하다 - 만나교회 개발자 모임</Text>
          </TouchableOpacity>
          <Text style={styles.aboutText}>디자인 : Somang Choi</Text>
          <Text style={styles.aboutText}>버전 : {DeviceInfo.getVersion()}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 27,
      marginTop: 16,
      marginBottom: 24,
      // height(고정값)로는 시스템 글자 크기 확대 시 제목 텍스트의 실제 렌더링 높이가
      // 컨테이너를 넘어서며 Android에서 하단이 잘린다(iOS는 넘쳐도 자르지 않아 문제없음).
      // minHeight로 바꿔 글자 크기에 따라 컨테이너 높이도 함께 늘어나게 한다.
      minHeight: 30,
    },
    backButton: {
      // 아이콘 주변에 실제 터치 패딩을 더해 탭 영역을 넓힌다(hitSlop과 병행).
      paddingVertical: 8,
      paddingHorizontal: 10,
      marginRight: 8,
      marginLeft: -10,
    },
    headerTitle: {
      color: colors.border,
      fontSize: 20,
      fontFamily: 'Pretendard-SemiBold',
      letterSpacing: -1,
      // Android는 includeFontPadding으로 비대칭 padding을 더해 시스템 글자 크기/굵게 설정 시
      // 제목이 헤더 중앙보다 아래로 쳐진다. iOS는 해당 개념이 없어 항상 중앙 정렬된다.
      // Android에서만 padding을 끄고 수직 중앙 정렬을 강제한다(두 속성 모두 iOS에서는 무시됨).
      includeFontPadding: false,
      textAlignVertical: 'center',
    },
    scrollContent: {
      flexGrow: 1,
    },
    aboutSpacer: {
      flex: 1,
    },
    sectionLabel: {
      color: colors.border,
      fontSize: 17,
      fontFamily: 'Pretendard-SemiBold',
      marginHorizontal: 27,
      marginBottom: 0,
      paddingVertical: 12,
    },
    sectionCard: {
      backgroundColor: colors.surface,
      borderRadius: 15,
      marginHorizontal: 8,
      marginBottom: 16,
      paddingHorizontal: 19,
      paddingBottom: 20,
      paddingTop: 16,
    },
    sectionDivider: {
      height: 1,
      backgroundColor: colors.divider,
      marginBottom: 16,
    },
    widgetInstallRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 16,
    },
    widgetInstallTexts: {
      flex: 1,
    },
    widgetInstallTitle: {
      color: colors.textPrimary,
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
    },
    widgetInstallDescription: {
      color: colors.textMuted,
      fontSize: 14,
      fontFamily: 'Pretendard-Medium',
      marginTop: 4,
    },
    widgetInstallBadge: {
      color: colors.accent,
      fontSize: 14,
      fontFamily: 'Pretendard-SemiBold',
    },
    sectionDescription: {
      color: colors.textMuted,
      fontSize: 15,
      fontFamily: 'Pretendard-SemiBold',
      marginBottom: 16,
    },
    optionRow: {
      flexDirection: 'row',
      gap: 20,
    },
    optionItem: {
      flex: 1,
      alignItems: 'center',
      gap: 8,
    },
    optionCard: {
      width: 110,
      height: 70,
      backgroundColor: colors.background,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
    },
    appPreview: {
      alignItems: 'center',
      gap: 4,
    },
    appPreviewIcon: {
      width: 15,
      height: 15,
      borderRadius: 8,
    },
    appPreviewText: {
      color: colors.border,
      fontSize: 15,
      fontFamily: 'Pretendard-Medium',
    },
    optionLabel: {
      color: colors.textTertiary,
      fontSize: 14,
      fontFamily: 'Pretendard-Bold',
      textAlign: 'center',
    },
    optionLabelActive: {
      color: colors.accent,
    },
    radioButton: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: colors.textTertiary,
      justifyContent: 'center',
      alignItems: 'center',
    },
    radioInner: {
      width: 11,
      height: 11,
      borderRadius: 6,
      backgroundColor: colors.accent,
    },
    primaryButton: {
      backgroundColor: colors.accent,
      height: 50,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 8,
    },
    primaryButtonDisabled: {
      backgroundColor: colors.textTertiary,
    },
    primaryButtonText: {
      color: 'white',
      fontSize: 20,
      fontFamily: 'Pretendard-SemiBold',
      letterSpacing: -1,
    },
    devButton: {
      height: 50,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      marginTop: 12,
    },
    devButtonText: {
      color: colors.border,
      fontSize: 18,
      textAlign: 'center',
      fontFamily: 'Pretendard-Bold',
      letterSpacing: -1,
    },
    fcmButton: {
      minHeight: 50,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 10,
      paddingHorizontal: 15,
      marginTop: 12,
    },
    fcmTokenText: {
      color: colors.textTertiary,
      fontSize: 10,
      textAlign: 'center',
      fontFamily: 'Pretendard-Regular',
      lineHeight: 14,
      marginTop: 5,
    },
    fcmLoadingText: {
      color: colors.textTertiary,
      fontSize: 12,
      textAlign: 'center',
      fontFamily: 'Pretendard-Regular',
    },
    worshipGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    worshipCard: {
      width: '48%',
      minWidth: 140,
      flexGrow: 1,
      height: 75,
      backgroundColor: colors.background,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      borderWidth: 1.5,
      borderColor: colors.background,
    },
    worshipCardActive: {
      borderColor: colors.accent,
      backgroundColor: colors.infoPanelBlue,
    },
    worshipCardText: {
      color: colors.textTertiary,
      fontSize: 14,
      fontFamily: 'Pretendard-Bold',
      textAlign: 'center',
    },
    worshipCardTextActive: {
      color: colors.accent,
    },
    aboutSection: {
      backgroundColor: colors.infoPanelLavender,
      paddingHorizontal: 27,
      paddingVertical: 15,
      gap: 4,
    },
    aboutTitle: {
      color: colors.border,
      fontSize: 17,
      fontFamily: 'Pretendard-SemiBold',
      marginBottom: 8,
    },
    aboutText: {
      color: colors.textMuted,
      fontSize: 15,
      fontFamily: 'Pretendard-SemiBold',
      lineHeight: 23,
    },
  });

export default SettingsScreen;
