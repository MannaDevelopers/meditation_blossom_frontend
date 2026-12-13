import {
  compareSermon,
  convertStringToTimestamp,
  fcmDataToSermon,
  FirestoreTimestamp,
  Sermon,
  SermonRaw,
} from '../src/types/Sermon';

describe('convertStringToTimestamp', () => {
  it('returns zero timestamp for null input', () => {
    expect(convertStringToTimestamp(null)).toEqual({ seconds: 0, nanoseconds: 0 });
  });

  it('returns zero timestamp for undefined input', () => {
    expect(convertStringToTimestamp(undefined)).toEqual({ seconds: 0, nanoseconds: 0 });
  });

  it('returns zero timestamp for empty string', () => {
    expect(convertStringToTimestamp('')).toEqual({ seconds: 0, nanoseconds: 0 });
  });

  it('parses ISO 8601 date string', () => {
    const result = convertStringToTimestamp('2025-01-15T00:00:00.000Z');
    expect(result.seconds).toBe(Math.floor(new Date('2025-01-15T00:00:00.000Z').getTime() / 1000));
    expect(result.nanoseconds).toBe(0);
  });

  it('parses Korean locale format', () => {
    const result = convertStringToTimestamp('2025년 11월 11일 오전 5시 18분 46초 UTC+9');
    expect(result.seconds).toBeGreaterThan(0);
  });

  it('parses Korean PM format with correct UTC value', () => {
    // 2025년 3월 15일 오후 2시 30분 0초 UTC+9 → UTC: 2025-03-15 05:30:00
    const result = convertStringToTimestamp('2025년 3월 15일 오후 2시 30분 0초 UTC+9');
    const expectedSeconds = Math.floor(Date.UTC(2025, 2, 15, 5, 30, 0) / 1000);
    expect(result.seconds).toBe(expectedSeconds);
    expect(result.nanoseconds).toBe(0);
  });

  it('handles Korean noon (오후 12시) correctly', () => {
    // 오후 12시 = 12:00 (noon), UTC+9 → UTC: 03:00
    const result = convertStringToTimestamp('2025년 1월 1일 오후 12시 0분 0초 UTC+9');
    const expectedSeconds = Math.floor(Date.UTC(2025, 0, 1, 3, 0, 0) / 1000);
    expect(result.seconds).toBe(expectedSeconds);
  });

  it('handles Korean midnight (오전 12시) correctly', () => {
    // 오전 12시 = 00:00 (midnight), UTC+9 → UTC: previous day 15:00
    const result = convertStringToTimestamp('2025년 1월 1일 오전 12시 0분 0초 UTC+9');
    const expectedSeconds = Math.floor(Date.UTC(2024, 11, 31, 15, 0, 0) / 1000);
    expect(result.seconds).toBe(expectedSeconds);
  });

  it('returns zero timestamp for unparseable string', () => {
    expect(convertStringToTimestamp('not-a-date')).toEqual({ seconds: 0, nanoseconds: 0 });
  });
});

describe('compareSermon', () => {
  const makeSermon = (date: string, updatedSeconds: number = 0): Sermon => ({
    id: '1',
    title: 'Test',
    content: 'Content',
    date,
    created_at: { seconds: 0, nanoseconds: 0 },
    updated_at: { seconds: updatedSeconds, nanoseconds: 0 },
  });

  it('returns 0 for two nulls', () => {
    expect(compareSermon(null, null)).toBe(0);
  });

  it('returns -1 when a is null', () => {
    expect(compareSermon(null, makeSermon('2025-01-01'))).toBe(-1);
  });

  it('returns 1 when b is null', () => {
    expect(compareSermon(makeSermon('2025-01-01'), null)).toBe(1);
  });

  it('returns 1 when a.date > b.date', () => {
    expect(compareSermon(makeSermon('2025-01-02'), makeSermon('2025-01-01'))).toBe(1);
  });

  it('returns -1 when a.date < b.date', () => {
    expect(compareSermon(makeSermon('2025-01-01'), makeSermon('2025-01-02'))).toBe(-1);
  });

  it('compares updated_at when dates are equal', () => {
    expect(compareSermon(makeSermon('2025-01-01', 200), makeSermon('2025-01-01', 100))).toBe(1);
  });

  it('returns 0 when both date and updated_at are equal', () => {
    expect(compareSermon(makeSermon('2025-01-01', 100), makeSermon('2025-01-01', 100))).toBe(0);
  });
});

describe('fcmDataToSermon', () => {
  it('converts basic raw data to Sermon', () => {
    const raw: SermonRaw = {
      id: 'test-1',
      title: 'Test Title',
      content: 'Test Content',
      date: '2025-01-15',
      day_of_week: 'SUN',
    };
    const result = fcmDataToSermon(raw);
    expect(result.id).toBe('test-1');
    expect(result.title).toBe('Test Title');
    expect(result.date).toBe('2025-01-15');
    expect(result.day_of_week).toBe('SUN');
  });

  it('uses camelCase fallback for day_of_week', () => {
    const raw: SermonRaw = {
      id: '1',
      title: 'T',
      content: 'C',
      date: '2025-01-01',
      dayOfWeek: 'MON',
    };
    expect(fcmDataToSermon(raw).day_of_week).toBe('MON');
  });

  it('converts string created_at to FirestoreTimestamp', () => {
    const raw: SermonRaw = {
      id: '1',
      title: 'T',
      content: 'C',
      date: '2025-01-01',
      created_at: '2025-01-15T12:00:00.000Z',
    };
    const result = fcmDataToSermon(raw);
    expect(result.created_at.seconds).toBeGreaterThan(0);
  });

  it('preserves FirestoreTimestamp object in created_at', () => {
    const ts: FirestoreTimestamp = { seconds: 1000, nanoseconds: 500 };
    const raw: SermonRaw = {
      id: '1',
      title: 'T',
      content: 'C',
      date: '2025-01-01',
      created_at: ts,
    };
    expect(fcmDataToSermon(raw).created_at).toEqual(ts);
  });

  it('defaults missing fields to empty strings', () => {
    const raw = {} as SermonRaw;
    const result = fcmDataToSermon(raw);
    expect(result.id).toBe('');
    expect(result.title).toBe('');
    expect(result.content).toBe('');
    expect(result.date).toBe('');
  });

  it('resolveTimestamp prefers snake_case over camelCase when both are strings', () => {
    const raw: SermonRaw = {
      id: '1',
      title: 'T',
      content: 'C',
      date: '2025-01-01',
      updated_at: '2025-06-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    };
    const result = fcmDataToSermon(raw);
    const expectedSeconds = Math.floor(new Date('2025-06-01T00:00:00.000Z').getTime() / 1000);
    expect(result.updated_at.seconds).toBe(expectedSeconds);
  });

  it('resolveTimestamp uses camelCase when snake_case is undefined', () => {
    const raw: SermonRaw = {
      id: '1',
      title: 'T',
      content: 'C',
      date: '2025-01-01',
      updatedAt: '2025-03-01T00:00:00.000Z',
    };
    const result = fcmDataToSermon(raw);
    const expectedSeconds = Math.floor(new Date('2025-03-01T00:00:00.000Z').getTime() / 1000);
    expect(result.updated_at.seconds).toBe(expectedSeconds);
  });

  it('resolveTimestamp prefers snake_case object over camelCase object', () => {
    const snakeTs: FirestoreTimestamp = { seconds: 9999, nanoseconds: 0 };
    const camelTs: FirestoreTimestamp = { seconds: 1111, nanoseconds: 0 };
    const raw: SermonRaw = {
      id: '1',
      title: 'T',
      content: 'C',
      date: '2025-01-01',
      updated_at: snakeTs,
      updatedAt: camelTs,
    };
    const result = fcmDataToSermon(raw);
    expect(result.updated_at).toEqual(snakeTs);
  });

  it('converts raw data with worship_type and week', () => {
    const raw: SermonRaw = {
      id: '1',
      title: 'T',
      content: 'C',
      date: '2026-09-13',
      worship_type: 'SUN_0950' as any,
      week: '2026-W37',
    };
    const result = fcmDataToSermon(raw);
    expect(result.worship_type).toBe('SUN_0950');
    expect(result.week).toBe('2026-W37');
  });

  it('defaults day_of_week to empty string when missing (sermons-v2 payload에는 이 필드가 없음)', () => {
    // 네이티브 SermonDto(day_of_week 필수 필드)가 undefined 시 JSON.stringify가 키를 날려버려
    // MissingFieldException을 던지는 실기기 크래시를 막기 위한 회귀 테스트([#280]).
    const raw: SermonRaw = {
      id: '1', title: 'T', content: 'C', date: '2026-09-12',
      worship_type: 'SAT_1700' as any, week: '2026-W37',
    };
    const result = fcmDataToSermon(raw);
    expect(result.day_of_week).toBe('');
    expect(JSON.parse(JSON.stringify(result))).toHaveProperty('day_of_week', '');
  });

  it('keeps source_id so AsyncStorage round-trip preserves it ([#348] 주보 말씀노트)', () => {
    const raw: SermonRaw = {
      id: '1', title: 'T', content: 'C', date: '2026-12-13', source_id: '236637',
    };
    const result = fcmDataToSermon(raw);
    expect(result.source_id).toBe('236637');
    expect(fcmDataToSermon(JSON.parse(JSON.stringify(result))).source_id).toBe('236637');
  });
});

import { Platform } from 'react-native';

jest.mock('../src/types/WidgetUpdateModule', () => ({
  __esModule: true,
  default: {
    resolveBibleReferences: jest.fn(),
  },
}));

describe('firestoreDocToSermon (async)', () => {
  const { firestoreDocToSermon } = require('../src/types/Sermon');
  const bridge = require('../src/types/WidgetUpdateModule').default;

  const makeDoc = (data: any) => ({ id: 'doc-1', data: () => data });

  beforeEach(() => {
    jest.clearAllMocks();
    (Platform as any).OS = 'android';
  });

  it('on Android calls bridge with bible_references and returns resolved content', async () => {
    bridge.resolveBibleReferences.mockResolvedValue('본문 : 창세기 1:1 태초에');
    const doc = makeDoc({
      title: 'T',
      date: '2026-04-17',
      bible_references: [{ book: '창세기', chapter: 1, verse_start: 1, verse_end: 1 }],
      video_url: 'https://youtu.be/abc',
    });
    const result = await firestoreDocToSermon(doc);
    expect(bridge.resolveBibleReferences).toHaveBeenCalledWith(
      JSON.stringify(doc.data().bible_references),
    );
    expect(result.content).toBe('본문 : 창세기 1:1 태초에');
    expect(result.video_url).toBe('https://youtu.be/abc');
  });

  it('on iOS calls bridge with bible_references and returns resolved content', async () => {
    (Platform as any).OS = 'ios';
    bridge.resolveBibleReferences.mockResolvedValue('본문 : 창세기 1:1 태초에');
    const doc = makeDoc({
      title: 'T',
      date: '2026-04-17',
      bible_references: [{ book: '창세기', chapter: 1, verse_start: 1, verse_end: 1 }],
    });
    const result = await firestoreDocToSermon(doc);
    expect(bridge.resolveBibleReferences).toHaveBeenCalledWith(
      JSON.stringify(doc.data().bible_references),
    );
    expect(result.content).toBe('본문 : 창세기 1:1 태초에');
  });

  it('returns empty content when bridge rejects (graceful degrade)', async () => {
    bridge.resolveBibleReferences.mockRejectedValue(new Error('boom'));
    const doc = makeDoc({
      title: 'T',
      date: '2026-04-17',
      bible_references: [{ book: '창세기', chapter: 1, verse_start: 1, verse_end: 1 }],
    });
    const result = await firestoreDocToSermon(doc);
    expect(result.content).toBe('');
  });

  it('returns empty content when bible_references missing', async () => {
    const doc = makeDoc({ title: 'T', date: '2026-04-17' });
    const result = await firestoreDocToSermon(doc);
    expect(result.content).toBe('');
    expect(bridge.resolveBibleReferences).not.toHaveBeenCalled();
  });

  it('includes worship_type and week from Firestore doc', async () => {
    const doc = makeDoc({
      title: 'T',
      date: '2026-09-13',
      worship_type: 'SUN_1150' as any,
      week: '2026-W37',
    });
    const result = await firestoreDocToSermon(doc);
    expect(result.worship_type).toBe('SUN_1150');
    expect(result.week).toBe('2026-W37');
  });

  it('includes source_id from Firestore doc as string ([#348])', async () => {
    const result = await firestoreDocToSermon(makeDoc({ title: 'T', date: '2026-12-13', source_id: '236637' }));
    expect(result.source_id).toBe('236637');
    const numeric = await firestoreDocToSermon(makeDoc({ title: 'T', date: '2026-12-13', source_id: 236637 }));
    expect(numeric.source_id).toBe('236637');
    const missing = await firestoreDocToSermon(makeDoc({ title: 'T', date: '2026-12-13' }));
    expect(missing.source_id).toBeUndefined();
  });
});
