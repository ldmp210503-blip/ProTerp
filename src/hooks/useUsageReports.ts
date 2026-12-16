import { useCallback, useEffect, useRef, useState } from 'react';
import { authFetch } from '../lib/authClient';
import { getPairMeta } from '../lib/languagePairs';
import {
  createEmptyDailyReport,
  loadDailyReports,
  saveDailyReports,
} from '../lib/storage';
import type {
  AudioChannel,
  DailyUsageReport,
  DetectedLanguage,
  TranscriptEntry,
} from '../types';

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function countWords(text: string | undefined): number {
  if (!text) return 0;
  const cleaned = text
    .replace(/[^\p{L}\p{N}\s'-]+/gu, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function normalizeComparable(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeTwoDailyReports(
  a: DailyUsageReport,
  b: DailyUsageReport
): DailyUsageReport {
  const hourlySeconds = Array.from({ length: 24 }, (_, idx) =>
    Math.max(a.hourlySeconds[idx] ?? 0, b.hourlySeconds[idx] ?? 0)
  );
  const hourlyWords = Array.from({ length: 24 }, (_, idx) =>
    Math.max(a.hourlyWords[idx] ?? 0, b.hourlyWords[idx] ?? 0)
  );
  return {
    date: a.date,
    appSeconds: Math.max(a.appSeconds, b.appSeconds),
    screenSeconds: Math.max(a.screenSeconds, b.screenSeconds),
    micSeconds: Math.max(a.micSeconds, b.micSeconds),
    translatedWords: Math.max(a.translatedWords, b.translatedWords),
    untranslatedWords: Math.max(a.untranslatedWords, b.untranslatedWords),
    segmentsCount: Math.max(a.segmentsCount, b.segmentsCount),
    screenWords: Math.max(a.screenWords, b.screenWords),
    micWords: Math.max(a.micWords, b.micWords),
    langWords: {
      en: Math.max(a.langWords.en, b.langWords.en),
      pt: Math.max(a.langWords.pt, b.langWords.pt),
      es: Math.max(a.langWords.es, b.langWords.es),
      it: Math.max(a.langWords.it ?? 0, b.langWords.it ?? 0),
    },
    hourlySeconds,
    hourlyWords,
  };
}

function classifyFinalEntry(entry: TranscriptEntry): {
  translatedWords: number;
  untranslatedWords: number;
  totalWords: number;
  lang: DetectedLanguage;
} {
  const pairMeta = getPairMeta(entry.pair);
  const foreign = entry.foreignText.trim();
  const spanish = entry.spanish.trim();
  const raw = entry.rawText.trim();
  const isSideB = entry.detectedLanguage === pairMeta.langB;

  const sourceText =
    raw || (isSideB ? spanish || foreign : foreign || spanish);
  const totalWords = Math.max(
    countWords(sourceText),
    countWords(isSideB ? spanish : foreign)
  );

  const lang: DetectedLanguage = entry.detectedLanguage ?? pairMeta.langA;

  if (totalWords === 0) {
    return { translatedWords: 0, untranslatedWords: 0, totalWords: 0, lang };
  }

  const missingSide = !foreign || !spanish;
  const normForeign = normalizeComparable(foreign);
  const normSpanish = normalizeComparable(spanish);
  const alphaWords = sourceText
    .replace(/[^a-zA-ZáéíóúüñçãõàâêôÁÉÍÓÚÜÑÇÃÕÀÂÊÔ\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const identicalEcho =
    !missingSide && normForeign === normSpanish && alphaWords >= 3;

  const isUntranslated = Boolean(entry.translationFailed) || missingSide || identicalEcho;

  return {
    translatedWords: isUntranslated ? 0 : totalWords,
    untranslatedWords: isUntranslated ? totalWords : 0,
    totalWords,
    lang,
  };
}

interface TrackedEntryRecord {
  dateKey: string;
  hour: number;
  source: AudioChannel;
  lang: DetectedLanguage;
  translatedWords: number;
  untranslatedWords: number;
  totalWords: number;
}

interface PendingTimeBuffer {
  dateKey: string;
  hour: number;
  appSeconds: number;
  screenSeconds: number;
  micSeconds: number;
  activeListenSeconds: number;
}

interface UseUsageReportsParams {
  userId: string | null;
  entries: TranscriptEntry[];
  isScreenListening: boolean;
  isMicListening: boolean;
}

export function useUsageReports({
  userId,
  entries,
  isScreenListening,
  isMicListening,
}: UseUsageReportsParams) {
  const [reportsByDate, setReportsByDate] = useState<Record<string, DailyUsageReport>>(() => {
    const today = getLocalDateKey();
    if (!userId) {
      return { [today]: createEmptyDailyReport(today) };
    }
    const loaded = loadDailyReports(userId);
    if (!loaded[today]) {
      loaded[today] = createEmptyDailyReport(today);
    }
    return loaded;
  });

  const userIdRef = useRef<string | null>(userId);
  userIdRef.current = userId;

  const reportsRef = useRef(reportsByDate);
  reportsRef.current = reportsByDate;

  const isScreenRef = useRef(isScreenListening);
  isScreenRef.current = isScreenListening;

  const isMicRef = useRef(isMicListening);
  isMicRef.current = isMicListening;

  const lastServerSyncAtRef = useRef<number>(0);
  const trackedEntriesRef = useRef<Map<string, TrackedEntryRecord>>(new Map());
  const pendingTimeRef = useRef<PendingTimeBuffer>({
    dateKey: getLocalDateKey(),
    hour: new Date().getHours(),
    appSeconds: 0,
    screenSeconds: 0,
    micSeconds: 0,
    activeListenSeconds: 0,
  });

  const pushReportToServer = useCallback((report: DailyUsageReport | undefined, force = false) => {
    if (!userIdRef.current || !report) return;
    const now = Date.now();
    if (!force && now - lastServerSyncAtRef.current < 6000) return;
    lastServerSyncAtRef.current = now;
    void authFetch('/api/usage/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report }),
    }).catch(() => {
      // Non-blocking background sync
    });
  }, []);

  // Re-hydrate isolated reports whenever the authenticated user changes
  useEffect(() => {
    const today = getLocalDateKey();
    trackedEntriesRef.current.clear();
    pendingTimeRef.current = {
      dateKey: today,
      hour: new Date().getHours(),
      appSeconds: 0,
      screenSeconds: 0,
      micSeconds: 0,
      activeListenSeconds: 0,
    };
    lastServerSyncAtRef.current = 0;

    if (!userId) {
      setReportsByDate({ [today]: createEmptyDailyReport(today) });
      return;
    }

    const localLoaded = loadDailyReports(userId);
    if (!localLoaded[today]) {
      localLoaded[today] = createEmptyDailyReport(today);
    }
    setReportsByDate(localLoaded);

    let cancelled = false;
    void authFetch('/api/usage/me')
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { dailyReports?: Record<string, DailyUsageReport> };
      })
      .then((data) => {
        if (cancelled || !data?.dailyReports) return;
        setReportsByDate((prev) => {
          const merged: Record<string, DailyUsageReport> = { ...prev };
          for (const [dateKey, serverRep] of Object.entries(data.dailyReports!)) {
            if (!serverRep || typeof serverRep !== 'object') continue;
            merged[dateKey] = merged[dateKey]
              ? mergeTwoDailyReports(merged[dateKey], serverRep)
              : serverRep;
          }
          if (!merged[today]) {
            merged[today] = createEmptyDailyReport(today);
          }
          saveDailyReports(merged, userId);
          return merged;
        });
      })
      .catch(() => {
        // Keep local cache if server fetch transiently fails
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const commitReports = useCallback(
    (
      updater: (prev: Record<string, DailyUsageReport>) => Record<string, DailyUsageReport>,
      syncDateKey?: string,
      forceSync = false
    ) => {
      const activeUserId = userIdRef.current;
      if (!activeUserId) return;
      setReportsByDate((prev) => {
        const next = updater(prev);
        if (next !== prev) {
          saveDailyReports(next, activeUserId);
          const targetKey = syncDateKey ?? getLocalDateKey();
          pushReportToServer(next[targetKey], forceSync);
        }
        return next;
      });
    },
    [pushReportToServer]
  );

  const flushPendingTime = useCallback(
    (forceSync = false) => {
      if (!userIdRef.current) return;
      const buf = pendingTimeRef.current;
      if (
        buf.appSeconds === 0 &&
        buf.screenSeconds === 0 &&
        buf.micSeconds === 0 &&
        buf.activeListenSeconds === 0
      ) {
        if (forceSync) {
          const today = getLocalDateKey();
          pushReportToServer(reportsRef.current[today], true);
        }
        return;
      }

      const snap = { ...buf };
      buf.appSeconds = 0;
      buf.screenSeconds = 0;
      buf.micSeconds = 0;
      buf.activeListenSeconds = 0;

      commitReports(
        (prev) => {
          const existing = prev[snap.dateKey] ?? createEmptyDailyReport(snap.dateKey);
          const nextHourlySeconds = [...existing.hourlySeconds];
          if (snap.hour >= 0 && snap.hour < 24) {
            nextHourlySeconds[snap.hour] =
              (nextHourlySeconds[snap.hour] ?? 0) + snap.activeListenSeconds;
          }

          return {
            ...prev,
            [snap.dateKey]: {
              ...existing,
              appSeconds: existing.appSeconds + snap.appSeconds,
              screenSeconds: existing.screenSeconds + snap.screenSeconds,
              micSeconds: existing.micSeconds + snap.micSeconds,
              hourlySeconds: nextHourlySeconds,
            },
          };
        },
        snap.dateKey,
        forceSync
      );
    },
    [commitReports, pushReportToServer]
  );

  // 1-second active time ticker with 3-second batched persistence & 6-second server sync
  useEffect(() => {
    if (!userId) return;
    let ticksSinceFlush = 0;

    const timer = window.setInterval(() => {
      const now = new Date();
      const dateKey = getLocalDateKey(now);
      const hour = now.getHours();
      const buf = pendingTimeRef.current;

      if (buf.dateKey !== dateKey || buf.hour !== hour) {
        flushPendingTime(true);
        buf.dateKey = dateKey;
        buf.hour = hour;
      }

      const screenOn = isScreenRef.current;
      const micOn = isMicRef.current;
      const listening = screenOn || micOn;
      const isVisible = document.visibilityState === 'visible';

      if (isVisible || listening) {
        buf.appSeconds += 1;
      }
      if (screenOn) {
        buf.screenSeconds += 1;
      }
      if (micOn) {
        buf.micSeconds += 1;
      }
      if (listening) {
        buf.activeListenSeconds += 1;
      }

      ticksSinceFlush += 1;
      if (ticksSinceFlush >= 3) {
        ticksSinceFlush = 0;
        flushPendingTime(false);
      }
    }, 1000);

    const handleFlushEvents = () => {
      flushPendingTime(true);
    };

    document.addEventListener('visibilitychange', handleFlushEvents);
    window.addEventListener('beforeunload', handleFlushEvents);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleFlushEvents);
      window.removeEventListener('beforeunload', handleFlushEvents);
      flushPendingTime(true);
    };
  }, [userId, flushPendingTime]);

  // Track finalized transcript entries and live re-translations
  useEffect(() => {
    if (!userId || entries.length === 0) return;

    const now = new Date();
    const currentDateKey = getLocalDateKey(now);
    const currentHour = now.getHours();

    type DeltaBucket = {
      translatedDelta: number;
      untranslatedDelta: number;
      segmentsDelta: number;
      screenWordsDelta: number;
      micWordsDelta: number;
      langDelta: Record<DetectedLanguage, number>;
      hourlyWordsDelta: Record<number, number>;
    };

    const deltasByDate = new Map<string, DeltaBucket>();
    const ensureBucket = (dateKey: string): DeltaBucket => {
      let bucket = deltasByDate.get(dateKey);
      if (!bucket) {
        bucket = {
          translatedDelta: 0,
          untranslatedDelta: 0,
          segmentsDelta: 0,
          screenWordsDelta: 0,
          micWordsDelta: 0,
          langDelta: { en: 0, pt: 0, es: 0, it: 0 },
          hourlyWordsDelta: {},
        };
        deltasByDate.set(dateKey, bucket);
      }
      return bucket;
    };

    for (const entry of entries) {
      if (entry.status !== 'final') continue;

      const classified = classifyFinalEntry(entry);
      const prev = trackedEntriesRef.current.get(entry.id);

      if (!prev) {
        if (classified.totalWords === 0) continue;
        const record: TrackedEntryRecord = {
          dateKey: currentDateKey,
          hour: currentHour,
          source: entry.source,
          lang: classified.lang,
          translatedWords: classified.translatedWords,
          untranslatedWords: classified.untranslatedWords,
          totalWords: classified.totalWords,
        };
        trackedEntriesRef.current.set(entry.id, record);

        const bucket = ensureBucket(currentDateKey);
        bucket.translatedDelta += record.translatedWords;
        bucket.untranslatedDelta += record.untranslatedWords;
        bucket.segmentsDelta += 1;
        if (record.source === 'screen') {
          bucket.screenWordsDelta += record.totalWords;
        } else {
          bucket.micWordsDelta += record.totalWords;
        }
        bucket.langDelta[record.lang] += record.totalWords;
        bucket.hourlyWordsDelta[record.hour] =
          (bucket.hourlyWordsDelta[record.hour] ?? 0) + record.totalWords;
      } else if (
        prev.translatedWords !== classified.translatedWords ||
        prev.untranslatedWords !== classified.untranslatedWords
      ) {
        const bucket = ensureBucket(prev.dateKey);
        bucket.translatedDelta += classified.translatedWords - prev.translatedWords;
        bucket.untranslatedDelta += classified.untranslatedWords - prev.untranslatedWords;

        const wordDiff = classified.totalWords - prev.totalWords;
        if (wordDiff !== 0) {
          if (prev.source === 'screen') {
            bucket.screenWordsDelta += wordDiff;
          } else {
            bucket.micWordsDelta += wordDiff;
          }
          bucket.langDelta[prev.lang] += wordDiff;
          bucket.hourlyWordsDelta[prev.hour] =
            (bucket.hourlyWordsDelta[prev.hour] ?? 0) + wordDiff;
        }

        trackedEntriesRef.current.set(entry.id, {
          ...prev,
          translatedWords: classified.translatedWords,
          untranslatedWords: classified.untranslatedWords,
          totalWords: classified.totalWords,
        });
      }
    }

    if (deltasByDate.size === 0) return;

    commitReports(
      (prev) => {
        const next = { ...prev };
        for (const [dateKey, delta] of deltasByDate.entries()) {
          const base = next[dateKey] ?? createEmptyDailyReport(dateKey);
          const nextHourlyWords = [...base.hourlyWords];
          for (const [hourStr, wDelta] of Object.entries(delta.hourlyWordsDelta)) {
            const h = Number(hourStr);
            if (h >= 0 && h < 24) {
              nextHourlyWords[h] = Math.max(0, (nextHourlyWords[h] ?? 0) + wDelta);
            }
          }

          next[dateKey] = {
            ...base,
            translatedWords: Math.max(0, base.translatedWords + delta.translatedDelta),
            untranslatedWords: Math.max(0, base.untranslatedWords + delta.untranslatedDelta),
            segmentsCount: Math.max(0, base.segmentsCount + delta.segmentsDelta),
            screenWords: Math.max(0, base.screenWords + delta.screenWordsDelta),
            micWords: Math.max(0, base.micWords + delta.micWordsDelta),
            langWords: {
              en: Math.max(0, base.langWords.en + delta.langDelta.en),
              pt: Math.max(0, base.langWords.pt + delta.langDelta.pt),
              es: Math.max(0, base.langWords.es + delta.langDelta.es),
              it: Math.max(0, (base.langWords.it ?? 0) + delta.langDelta.it),
            },
            hourlyWords: nextHourlyWords,
          };
        }
        return next;
      },
      currentDateKey,
      true
    );
  }, [userId, entries, commitReports]);

  const resetAllReports = useCallback(() => {
    const today = getLocalDateKey();
    pendingTimeRef.current = {
      dateKey: today,
      hour: new Date().getHours(),
      appSeconds: 0,
      screenSeconds: 0,
      micSeconds: 0,
      activeListenSeconds: 0,
    };
    const fresh: Record<string, DailyUsageReport> = {
      [today]: createEmptyDailyReport(today),
    };
    setReportsByDate(fresh);
    if (userIdRef.current) {
      saveDailyReports(fresh, userIdRef.current);
      void authFetch('/api/usage/reset', { method: 'POST' }).catch(() => {
        // Non-blocking reset sync
      });
    }
  }, []);

  const resetDayReport = useCallback(
    (dateKey: string) => {
      const today = getLocalDateKey();
      if (dateKey === today) {
        pendingTimeRef.current = {
          dateKey: today,
          hour: new Date().getHours(),
          appSeconds: 0,
          screenSeconds: 0,
          micSeconds: 0,
          activeListenSeconds: 0,
        };
      }
      commitReports(
        (prev) => {
          if (dateKey === today) {
            return {
              ...prev,
              [today]: createEmptyDailyReport(today),
            };
          }
          const next = { ...prev };
          delete next[dateKey];
          return next;
        },
        dateKey,
        true
      );
    },
    [commitReports]
  );

  const flushNow = useCallback(() => {
    flushPendingTime(true);
  }, [flushPendingTime]);

  return {
    reportsByDate,
    todayKey: getLocalDateKey(),
    flushNow,
    resetDayReport,
    resetAllReports,
  };
}
