// [ISSUE-356] 위젯 설치 안내에서 다루는 위젯 종류.
// 네이티브와 같은 문자열을 쓴다 — Android: widget/WidgetPinHelper.kt, iOS: WidgetUpdateModule.swift(widgetTypeByKind).

export type AndroidWidgetType = 'sermon_small' | 'sermon_large' | 'qt_small' | 'qt_large';
export type IosWidgetType = 'sermon' | 'qt_content' | 'qt_meditation';
export type WidgetInstallType = AndroidWidgetType | IosWidgetType;

export interface WidgetInstallOption {
  type: WidgetInstallType;
  /** 시트의 카드와 iOS 3단계 안내 문구에 쓰는 이름 */
  name: string;
  description: string;
}

// Android는 위젯 4종(주일 말씀/매일 만나 × 카드형/배너형)이 있다. 이름은 시스템 위젯 목록·'홈 화면에 추가'
// 창에 보이는 이름(values-ko/strings.xml)과 같게 둔다.
export const ANDROID_WIDGET_OPTIONS: WidgetInstallOption[] = [
  { type: 'qt_small', name: '매일 만나 (카드형)', description: '오늘의 말씀과 묵상질문' },
  { type: 'qt_large', name: '매일 만나 (배너형)', description: '오늘의 말씀과 묵상질문' },
  { type: 'sermon_small', name: '이번 주 말씀 (카드형)', description: '이번 주 설교 말씀' },
  { type: 'sermon_large', name: '이번 주 말씀 (배너형)', description: '이번 주 설교 말씀' },
];

// iOS는 위젯 익스텐션의 3종. 위젯 갤러리에 보이는 이름(configurationDisplayName)과 같게 둔다.
export const IOS_WIDGET_OPTIONS: WidgetInstallOption[] = [
  { type: 'qt_content', name: '매일만나 말씀', description: '오늘의 QT 말씀' },
  { type: 'qt_meditation', name: '매일만나 묵상질문', description: '오늘의 묵상질문' },
  { type: 'sermon', name: '주일 말씀', description: '이번 주 설교 말씀' },
];

/** 시트가 처음 열릴 때 고를 위젯. 매일 바뀌는 매일 만나를 기본으로 둔다(기획안). */
export function getWidgetInstallOptions(os: string): WidgetInstallOption[] {
  return os === 'ios' ? IOS_WIDGET_OPTIONS : ANDROID_WIDGET_OPTIONS;
}
