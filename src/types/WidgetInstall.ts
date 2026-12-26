// [ISSUE-356] 위젯 설치 안내에서 다루는 위젯 종류.
// 네이티브와 같은 문자열을 쓴다 — Android: widget/WidgetPinHelper.kt, iOS: WidgetUpdateModule.swift(widgetTypeByKind).

export type AndroidWidgetType = 'sermon_small' | 'sermon_large' | 'qt_small' | 'qt_large';
export type IosWidgetType = 'sermon' | 'qt_content' | 'qt_meditation';
export type WidgetInstallType = AndroidWidgetType | IosWidgetType;

export interface WidgetInstallOption {
  type: WidgetInstallType;
  /** 시트의 카드와 iOS 3단계 안내 문구에 쓰는 이름 */
  name: string;
  /** 카드 미리보기의 콘텐츠 종류 */
  source: 'sermon' | 'qt';
  /** 카드 미리보기 모양. card = 2x3 카드형, banner = 가로로 긴 배너형 */
  shape: 'card' | 'banner';
  description: string;
}

// Android는 위젯 4종(주일 말씀/매일 만나 × 카드/배너)이 있다.
export const ANDROID_WIDGET_OPTIONS: WidgetInstallOption[] = [
  { type: 'qt_small', name: '매일 만나 (카드)', source: 'qt', shape: 'card', description: '오늘의 말씀과 묵상질문' },
  { type: 'qt_large', name: '매일 만나 (배너)', source: 'qt', shape: 'banner', description: '오늘의 말씀과 묵상질문' },
  { type: 'sermon_small', name: '주일 말씀 (카드)', source: 'sermon', shape: 'card', description: '이번 주 설교 말씀' },
  { type: 'sermon_large', name: '주일 말씀 (배너)', source: 'sermon', shape: 'banner', description: '이번 주 설교 말씀' },
];

// iOS는 위젯 익스텐션의 3종. 위젯 갤러리에 보이는 이름(configurationDisplayName)과 같게 둔다.
export const IOS_WIDGET_OPTIONS: WidgetInstallOption[] = [
  { type: 'qt_content', name: '매일만나 말씀', source: 'qt', shape: 'card', description: '오늘의 QT 말씀' },
  { type: 'qt_meditation', name: '매일만나 묵상질문', source: 'qt', shape: 'card', description: '오늘의 묵상질문' },
  { type: 'sermon', name: '주일 말씀', source: 'sermon', shape: 'card', description: '이번 주 설교 말씀' },
];

/** 시트가 처음 열릴 때 고를 위젯. 매일 바뀌는 매일 만나를 기본으로 둔다(기획안). */
export function getWidgetInstallOptions(os: string): WidgetInstallOption[] {
  return os === 'ios' ? IOS_WIDGET_OPTIONS : ANDROID_WIDGET_OPTIONS;
}
