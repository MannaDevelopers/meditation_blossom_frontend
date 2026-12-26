import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  onSermonUpdated(sermonData: string): Promise<boolean>;
  onQtUpdated(qtData: string): Promise<boolean>;
  // 네이티브가 갤러리 배경 사진을 다운샘플링해 영구 저장한 뒤 그 경로로 재작성한
  // 디자인 JSON을 반환한다 — RN이 임시 피커 경로 대신 이 영구 경로를 캐싱해야
  // 재진입 시에도 안정적으로 미리보기/재저장이 가능하다.
  onWidgetDesignUpdated(designData: string): Promise<string>;
  onQtWidgetDesignUpdated(designData: string): Promise<string>;
  // 사진 피커가 만든 휘발성 임시 파일을 앱이 관리하는 안정적인 캐시 경로로 즉시 복사하고,
  // 그 경로를 반환한다([#252]) — 원본 피커 경로는 OS가 예고 없이 정리할 수 있어 "최근 이미지"
  // 목록이나 이후 저장 시점까지 그대로 참조하면 안 된다.
  persistPickedImage(sourceUri: string): Promise<string>;
  // "최근 이미지" 목록이 최대 개수를 넘겨 밀려난 사진의 persistPickedImage 캐시 파일을
  // 정리한다([#253]) — 정리 로직이 없으면 고를 때마다 새 파일이 쌓여 캐시가 무한정 커진다.
  deletePersistedImage(path: string): Promise<void>;
  resolveBibleReferences(jsonString: string): Promise<string>;
  onClear(): Promise<void>;
  // iOS 전용(App Group 조회). Android는 no-op으로 항상 null을 resolve한다.
  getAppGroupData(key: string): Promise<string | null>;
  // iOS 전용(App Group 키 삭제, [#306] weekly_sermons_pending 드레인용). Android는 no-op.
  removeAppGroupData(key: string): Promise<void>;
  // iOS 전용([#306]) — NotificationService(Extension)가 RN AsyncStorage를 못 읽으므로 예배시간
  // 설정을 App Group에도 미러링해둔다. Android는 AsyncStorage를 네이티브가 직접 읽을 수 있어 no-op.
  setWorshipSetting(worshipSetting: string): Promise<void>;
  setYoutubeLinkEnabled(enabled: boolean): Promise<void>;
  getYoutubeLinkEnabled(): Promise<boolean>;

  // [ISSUE-334] 위젯 갱신 진단 리포트(링버퍼 + 환경)를 Crashlytics non-fatal로 전송하고, 같은 텍스트를
  // 네이티브에서 클립보드에 복사한 뒤(Android) true를 resolve한다(큰 리포트는 브리지로 넘기지 않음). 복사만 실패하면
  // WIDGET_DIAGNOSTICS_CLIPBOARD_ERROR, 이미 전송 중이면 WIDGET_DIAGNOSTICS_IN_FLIGHT로 reject한다.
  // Android 전용. iOS는 false를 resolve한다.
  reportWidgetDiagnostics(): Promise<boolean>;

  // [ISSUE-356] 위젯 설치 안내.
  // 런처가 앱의 위젯 추가 요청(requestPinAppWidget)을 지원하는지. iOS는 항상 false.
  isWidgetPinSupported(): Promise<boolean>;
  // 시스템 '홈 화면에 추가' 창을 띄운다. 창이 떴으면 true. 사용자가 '추가'를 누르면 Android가
  // 'ON_WIDGET_PINNED' 이벤트({ widgetType })를 보낸다. iOS는 항상 false.
  requestPinWidget(widgetType: string): Promise<boolean>;
  // 홈 화면에 놓인 묵상만개 위젯 타입 목록. 타입 정의는 src/types/WidgetInstall.ts.
  getInstalledWidgetTypes(): Promise<string[]>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('WidgetUpdateModule');
