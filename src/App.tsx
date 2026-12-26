import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  View,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import logger from './utils/logger';
import {logAnalytics} from './utils/analytics';
import WidgetUpdateModule from './types/WidgetUpdateModule';
import MainTabNavigator from './navigation/MainTabNavigator';
import EditScreen from './screens/EditScreen';
import ImageCropScreen from './screens/ImageCropScreen';
import SettingsScreen from './screens/SettingsScreen';
import ForceUpdateModal from './components/ForceUpdateModal';
import {WidgetInstallProvider} from './components/WidgetInstallProvider';
import {
  DarkTheme,
  DefaultTheme,
  LinkingOptions,
  NavigationContainer,
  Theme,
} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {RootStackParamList} from './types/navigation';
import {useForceUpdate} from './hooks/useForceUpdate';
import {useAppTheme} from './hooks/useAppTheme';
import {ThemeColors} from './theme/colors';
import {
  LOCAL_STORAGE_KEYS,
  LocalStorageService,
  StorageData,
} from './services/localStorageService';

const Stack = createNativeStackNavigator<RootStackParamList>();

const TAB_DEEP_LINK_MAP: Record<string, string> = {
  daily_manna: '매일 만나',
  sunday_sermon: '주일 말씀',
};

const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['meditationblossom://'],
  getStateFromPath(path) {
    const tab = path.match(/[?&]tab=([^&]*)/)?.[1];
    const tabName = (tab && TAB_DEEP_LINK_MAP[tab]) ?? '주일 말씀';
    return {
      routes: [{name: 'MainTabs', state: {routes: [{name: tabName}]}}],
    };
  },
};

function buildNavigationTheme(base: Theme, colors: ThemeColors): Theme {
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      // 각 화면(Home/DailyManna)이 margin으로 자기 배경을 화면 가장자리보다 안쪽에 그려서
      // margin 바깥의 네비게이터 캔버스 색이 그대로 보인다. 화면들이 스스로의 최상위
      // 배경으로 colors.surface를 쓰므로, 여기서도 colors.background가 아니라
      // colors.surface를 맞춰야 그 margin 틈에서 색이 어긋나 보이는 이음매가 생기지 않는다.
      background: colors.surface,
      card: colors.surface,
      text: colors.textPrimary,
      border: colors.divider,
    },
  };
}

const RootStack = ({
  navigationTheme,
  initialTabName,
}: {
  navigationTheme: Theme;
  initialTabName: '주일 말씀' | '매일 만나';
}) => {
  return (
    <NavigationContainer
      linking={linking}
      theme={navigationTheme}
      onReady={() => logger.log('NavigationContainer ready')}>
      <Stack.Navigator>
        <Stack.Screen
          name="MainTabs"
          component={MainTabNavigator}
          options={{headerShown: false}}
          initialParams={{initialTabName}}
        />
        <Stack.Screen
          name="EditScreen"
          component={EditScreen}
          options={{headerShown: false}}
        />
        <Stack.Screen
          name="ImageCropScreen"
          component={ImageCropScreen}
          options={{headerShown: false, presentation: 'fullScreenModal'}}
        />
        <Stack.Screen
          name="SettingsScreen"
          component={SettingsScreen}
          options={{headerShown: false}}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};

function App(): React.JSX.Element {
  const {
    isChecking: isCheckingForceUpdate,
    needsUpdate,
    config,
    showFallbackModal,
    startUpdate,
  } = useForceUpdate();
  const {colors, isDark} = useAppTheme();
  const navigationTheme = useMemo(
    () => buildNavigationTheme(isDark ? DarkTheme : DefaultTheme, colors),
    [isDark, colors],
  );

  const [initialTabName, setInitialTabName] = useState<
    '주일 말씀' | '매일 만나' | null
  >(null);

  useEffect(() => {
    LocalStorageService.get<StorageData['DEFAULT_MAIN_TAB']>(
      LOCAL_STORAGE_KEYS.DEFAULT_MAIN_TAB,
    )
      .then(it => {
        const stored =
          it?.name && ['주일 말씀', '매일 만나'].includes(it.name)
            ? it.name
            : '주일 말씀';
        setInitialTabName(stored);
      })
      .catch(() => setInitialTabName('주일 말씀'));
  }, []);

  useEffect(() => {
    WidgetUpdateModule?.getYoutubeLinkEnabled?.()
      .then((enabled: boolean) => {
        logAnalytics.setWidgetLinkTarget(enabled ? 'youtube_link' : 'main_app');
      })
      .catch((e: unknown) =>
        logger.warn('App: widget link target 읽기 실패', e),
      );
  }, []);

  useEffect(() => {
    logAnalytics.setDeviceTheme(isDark ? 'dark' : 'light');
  }, [isDark]);

  if (isCheckingForceUpdate || !initialTabName) {
    return (
      <View style={[styles.loading, {backgroundColor: colors.surface}]}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{flex: 1}}>
      <SafeAreaView style={{flex: 1, backgroundColor: colors.surface}}>
        <StatusBar
          barStyle={colors.statusBarStyle}
          backgroundColor={colors.surface}
        />
        {/* [ISSUE-356] 위젯 설치 안내. 강제 업데이트 창이 떠 있으면 첫 실행 팝업을 띄우지 않는다. */}
        <WidgetInstallProvider enabled={!needsUpdate}>
          <RootStack
            navigationTheme={navigationTheme}
            initialTabName={initialTabName}
          />
        </WidgetInstallProvider>
        {needsUpdate && showFallbackModal && config && (
          <ForceUpdateModal
            visible
            message={config.force_update_message}
            onPressUpdate={startUpdate}
          />
        )}
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default App;
