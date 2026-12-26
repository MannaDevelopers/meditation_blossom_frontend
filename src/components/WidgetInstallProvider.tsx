import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AuthorizationStatus,
  getMessaging,
  hasPermission,
} from '@react-native-firebase/messaging';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, DeviceEventEmitter, Platform, StyleSheet, View } from 'react-native';
import { LOCAL_STORAGE_KEYS, LocalStorageService, StorageData } from '../services/localStorageService';
import { FCM_QT_KEY } from '../types/QT';
import { FCM_SERMON_KEY } from '../types/Sermon';
import WidgetUpdateModule from '../types/WidgetUpdateModule';
import { logAnalytics } from '../utils/analytics';
import logger from '../utils/logger';
import {
  applyCardDismiss,
  applyInstalledCount,
  INITIAL_WIDGET_INSTALL_PROMPT_STATE,
  isNewlyInstalled,
  markPromptShown,
  normalizeWidgetInstallPromptState,
  shouldShowFirstLaunchPrompt,
  shouldShowMainCard,
  waitUntil,
  WidgetInstallPromptState,
} from '../utils/widgetInstallPrompt';
import CopyToast from './CopyToast';
import WidgetInstallSheet from './WidgetInstallSheet';

// [ISSUE-356] 홈 화면 위젯 설치 안내.
// 첫 실행 팝업, 메인 화면 안내 카드, 설정 화면 항목이 모두 같은 안내 시트를 연다.
// 시트와 토스트는 이 Provider가 한 번만 그린다.

export type WidgetInstallSource = 'first_launch' | 'main_card' | 'settings';

/** Android가 위젯 추가 성공 콜백을 받으면 보내는 이벤트(WidgetUpdateModule.EVENT_WIDGET_PINNED) */
export const WIDGET_PINNED_EVENT = 'ON_WIDGET_PINNED';

export const WIDGET_ADDED_TOAST = '홈 화면에 위젯을 추가했어요';
const TOAST_DURATION_MS = 2000;

// 첫 실행 팝업을 콘텐츠 로딩·알림 권한 창 뒤로 미루는 대기 시간
const CONTENT_WAIT_TIMEOUT_MS = 15000;
const PERMISSION_WAIT_TIMEOUT_MS = 30000;
const WAIT_INTERVAL_MS = 500;
const SHOW_DELAY_MS = 800;

interface WidgetInstallContextValue {
  /** 홈 화면에 놓인 위젯 타입. null = 아직 확인 전 또는 확인 실패 */
  installedTypes: string[] | null;
  /** 메인 화면 안내 카드를 보여줄지 */
  showMainCard: boolean;
  openSheet: (source: WidgetInstallSource) => void;
  dismissMainCard: () => void;
}

const WidgetInstallContext = createContext<WidgetInstallContextValue>({
  installedTypes: null,
  showMainCard: false,
  openSheet: () => {},
  dismissMainCard: () => {},
});

export const useWidgetInstall = () => useContext(WidgetInstallContext);

async function fetchInstalledTypes(): Promise<string[] | null> {
  if (!WidgetUpdateModule?.getInstalledWidgetTypes) return null;
  try {
    return await WidgetUpdateModule.getInstalledWidgetTypes();
  } catch (e) {
    logger.warn('WidgetInstall: 설치된 위젯 확인 실패', e);
    return null;
  }
}

async function hasMainContent(): Promise<boolean> {
  try {
    const [sermon, qt] = await Promise.all([
      AsyncStorage.getItem(FCM_SERMON_KEY),
      AsyncStorage.getItem(FCM_QT_KEY),
    ]);
    return Boolean(sermon || qt);
  } catch {
    return false;
  }
}

// iOS는 AppDelegate가 실행 직후 알림 권한을 묻는다. 그 창과 겹치지 않도록 사용자가 답할
// 때까지(NOT_DETERMINED가 아닐 때까지) 기다린다. Android는 실행 중 권한 창을 띄우지 않는다.
async function notificationPromptSettled(): Promise<boolean> {
  if (Platform.OS !== 'ios') return true;
  try {
    const status = await hasPermission(getMessaging());
    return status !== AuthorizationStatus.NOT_DETERMINED;
  } catch {
    return true;
  }
}

interface ProviderProps {
  children: React.ReactNode;
  /** false면 첫 실행 팝업을 띄우지 않는다(예: 강제 업데이트 창이 떠 있을 때) */
  enabled?: boolean;
}

export const WidgetInstallProvider = ({ children, enabled = true }: ProviderProps) => {
  const [promptState, setPromptState] = useState<WidgetInstallPromptState | null>(null);
  const [installedTypes, setInstalledTypes] = useState<string[] | null>(null);
  const [pinSupported, setPinSupported] = useState(false);
  const [sheetSource, setSheetSource] = useState<WidgetInstallSource | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const previousCountRef = useRef<number | null>(null);
  const firstLaunchStartedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updatePromptState = useCallback(
    (updater: (prev: WidgetInstallPromptState) => WidgetInstallPromptState) => {
      setPromptState(prev => {
        const base = prev ?? INITIAL_WIDGET_INSTALL_PROMPT_STATE;
        const next = updater(base);
        if (next !== base) {
          LocalStorageService.set<StorageData['WIDGET_INSTALL_PROMPT']>(
            LOCAL_STORAGE_KEYS.WIDGET_INSTALL_PROMPT,
            next,
          ).catch(e => logger.error('WidgetInstall: 상태 저장 실패', e));
        }
        return next;
      });
    },
    [],
  );

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(message);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), TOAST_DURATION_MS);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const refreshInstalled = useCallback(async () => {
    const types = await fetchInstalledTypes();
    if (types === null) return;
    const previous = previousCountRef.current;
    previousCountRef.current = types.length;
    setInstalledTypes(types);
    updatePromptState(prev => applyInstalledCount(prev, types.length));
    // iOS는 성공 콜백이 없어, 앱이 다시 열릴 때 처음 설치가 확인되면 알린다.
    // Android는 성공 콜백(WIDGET_PINNED_EVENT)으로 알리므로 여기서는 하지 않는다.
    if (Platform.OS === 'ios' && isNewlyInstalled(previous, types.length)) {
      logAnalytics.widgetGuideInstalled(types[0] ?? 'unknown');
      setSheetSource(null);
      showToast(WIDGET_ADDED_TOAST);
    }
  }, [showToast, updatePromptState]);

  // 저장된 노출 상태, 런처 지원 여부, 설치 여부를 처음 한 번 읽는다.
  useEffect(() => {
    LocalStorageService.get<StorageData['WIDGET_INSTALL_PROMPT']>(LOCAL_STORAGE_KEYS.WIDGET_INSTALL_PROMPT)
      .then(saved => setPromptState(prev => prev ?? normalizeWidgetInstallPromptState(saved)))
      .catch(e => {
        logger.warn('WidgetInstall: 상태 불러오기 실패', e);
        setPromptState(prev => prev ?? { ...INITIAL_WIDGET_INSTALL_PROMPT_STATE });
      });
    WidgetUpdateModule?.isWidgetPinSupported?.()
      .then(setPinSupported)
      .catch(e => logger.warn('WidgetInstall: 위젯 추가 지원 확인 실패', e));
    refreshInstalled();
  }, [refreshInstalled]);

  // 앱이 포그라운드로 올 때마다 설치 여부를 다시 본다(위젯을 추가·삭제하고 돌아온 경우).
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') refreshInstalled();
    });
    return () => sub.remove();
  }, [refreshInstalled]);

  // Android: 시스템 창에서 '추가'를 누르면 성공 콜백이 온다. '취소'는 콜백이 없어 시트가 그대로 남는다.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = DeviceEventEmitter.addListener(
      WIDGET_PINNED_EVENT,
      (event?: { widgetType?: string }) => {
        logAnalytics.widgetGuideInstalled(event?.widgetType || 'unknown');
        setSheetSource(null);
        showToast(WIDGET_ADDED_TOAST);
        refreshInstalled();
      },
    );
    return () => sub.remove();
  }, [refreshInstalled, showToast]);

  const openSheet = useCallback((source: WidgetInstallSource) => {
    logAnalytics.widgetGuideShown(source);
    setSheetSource(source);
    if (source === 'first_launch') {
      updatePromptState(markPromptShown);
    }
  }, [updatePromptState]);

  // 첫 실행 팝업: 메인 콘텐츠가 뜨고, (iOS) 알림 권한 창이 닫히고, 앱이 화면에 있을 때 한 번 띄운다.
  const installedCount = installedTypes ? installedTypes.length : null;
  const firstLaunchReady =
    enabled && promptState !== null && shouldShowFirstLaunchPrompt(promptState, installedCount);
  useEffect(() => {
    if (!firstLaunchReady || firstLaunchStartedRef.current) return;
    firstLaunchStartedRef.current = true;
    let cancelled = false;
    const isCancelled = () => cancelled;
    (async () => {
      await waitUntil(hasMainContent, {
        intervalMs: WAIT_INTERVAL_MS,
        timeoutMs: CONTENT_WAIT_TIMEOUT_MS,
        isCancelled,
      });
      await waitUntil(notificationPromptSettled, {
        intervalMs: WAIT_INTERVAL_MS,
        timeoutMs: PERMISSION_WAIT_TIMEOUT_MS,
        isCancelled,
      });
      await new Promise<void>(resolve => setTimeout(resolve, SHOW_DELAY_MS));
      // 앱이 화면에 있을 때만 띄운다. 백그라운드로 갔다면 돌아올 때까지 기다린다.
      const active = await waitUntil(() => AppState.currentState === 'active', {
        intervalMs: WAIT_INTERVAL_MS,
        timeoutMs: 10 * 60 * 1000,
        isCancelled,
      });
      if (!active || cancelled) return;
      // 기다리는 동안 위젯이 설치됐을 수 있어 한 번 더 확인한다.
      const types = await fetchInstalledTypes();
      if (cancelled || (types !== null && types.length > 0)) return;
      openSheet('first_launch');
    })().catch(e => logger.error('WidgetInstall: 첫 실행 팝업 준비 실패', e));
    return () => {
      cancelled = true;
      firstLaunchStartedRef.current = false;
    };
  }, [firstLaunchReady, openSheet]);

  const closeSheet = useCallback(() => {
    setSheetSource(null);
  }, []);

  const handleLater = useCallback(() => {
    if (sheetSource) logAnalytics.widgetGuideLater(sheetSource);
    setSheetSource(null);
  }, [sheetSource]);

  const dismissMainCard = useCallback(() => {
    logAnalytics.widgetGuideCardDismiss();
    updatePromptState(prev => applyCardDismiss(prev, Date.now()));
  }, [updatePromptState]);

  const showMainCard =
    promptState !== null && shouldShowMainCard(promptState, installedCount, Date.now());

  const value = useMemo<WidgetInstallContextValue>(
    () => ({ installedTypes, showMainCard, openSheet, dismissMainCard }),
    [installedTypes, showMainCard, openSheet, dismissMainCard],
  );

  return (
    <WidgetInstallContext.Provider value={value}>
      <View style={styles.container}>
        {children}
        <CopyToast message={toastMessage} />
      </View>
      <WidgetInstallSheet
        visible={sheetSource !== null}
        source={sheetSource}
        pinSupported={pinSupported}
        onLater={handleLater}
        onClose={closeSheet}
      />
    </WidgetInstallContext.Provider>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
