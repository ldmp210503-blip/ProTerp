export type AudioChannel = 'screen' | 'mic';

export type LanguagePair = 'en-es' | 'pt-es' | 'pt-en' | 'it-es' | 'it-en';

export type TranslationDirection =
  | 'auto'
  | 'en-es'
  | 'es-en'
  | 'pt-es'
  | 'es-pt'
  | 'pt-en'
  | 'en-pt'
  | 'it-es'
  | 'es-it'
  | 'it-en'
  | 'en-it';

export type DetectedLanguage = 'en' | 'pt' | 'es' | 'it';

export type AppLocale = 'es' | 'en' | 'pt' | 'it';

export type ColumnOrder = 'foreign-es' | 'es-foreign';

export type SourceFilter = 'all' | AudioChannel;

export type DisplayMode = 'continuous' | 'blocks';

export type LayoutMode = 'dual-language' | 'original-translation';

export type TranslationEngine =
  | 'google-translate'
  | 'google-gtx'
  | 'gemini-lite'
  | 'gemini-flash'
  | 'mymemory'
  | 'krisp';

export type TranscriptionEngine =
  | 'gemini-live-asr'
  | 'gemini-precision-asr'
  | 'gemini-live-translate'
  | 'browser-speech';

export type ThemeMode =
  | 'light'
  | 'dark'
  | 'spotify'
  | 'rose'
  | 'gamer'
  | 'ocean'
  | 'sunset';

export type UserRole = 'admin' | 'user';

export type AccountNotificationKind =
  | 'asr_changed'
  | 'translation_changed'
  | 'permission_practice'
  | 'permission_asr_engine'
  | 'permission_translation_engine'
  | 'permission_original_translation'
  | 'password_updated'
  | 'account_status_changed'
  | 'profile_updated';

export interface AccountNotification {
  id: string;
  kind: AccountNotificationKind;
  engineId?: string;
  enabled?: boolean;
  updatedBy: string;
  createdAt: string;
  read: boolean;
}

export interface AppUser {
  id: string;
  username: string;
  displayName?: string;
  avatarDataUrl?: string;
  role: UserRole;
  canUsePractice: boolean;
  canChangeAsrEngine: boolean;
  canChangeTranslationEngine: boolean;
  canUseOriginalTranslationMode: boolean;
  active: boolean;
  hasPassword: boolean;
  notifications?: AccountNotification[];
  createdAt: string;
  updatedAt: string;
}

export interface GlobalEngineSettings {
  translationEngine: TranslationEngine;
  transcriptionEngine: TranscriptionEngine;
  updatedAt: string;
  updatedBy: string;
}

export interface AuthStatus {
  bootstrapRequired: boolean;
  adminUsername: string;
  hasSeededMarco: boolean;
  marcoNeedsPassword: boolean;
}

export interface AdminUserSummary {
  user: AppUser;
  dailyReports: Record<string, DailyUsageReport>;
  isOnline: boolean;
  lastSeenAt?: string;
}

export interface DailyLanguageWords {
  en: number;
  pt: number;
  es: number;
  it?: number;
}

export interface DailyUsageReport {
  /** Local date key in YYYY-MM-DD format */
  date: string;
  /** Active visible seconds spent using the app */
  appSeconds: number;
  /** Seconds actively listening to Screen audio */
  screenSeconds: number;
  /** Seconds actively listening to Microphone audio */
  micSeconds: number;
  /** Total words successfully translated */
  translatedWords: number;
  /** Total words that failed translation or stayed untranslated */
  untranslatedWords: number;
  /** Finalized utterances processed */
  segmentsCount: number;
  /** Words captured from Screen audio */
  screenWords: number;
  /** Words captured from Microphone audio */
  micWords: number;
  /** Words grouped by detected language */
  langWords: DailyLanguageWords;
  /** Active listening seconds per hour of day (0..23) */
  hourlySeconds: number[];
  /** Translated + untranslated words per hour of day (0..23) */
  hourlyWords: number[];
}

export type GlossaryStatus = 'approved' | 'pending';

export interface GlossaryTerm {
  id: string;
  term: string;
  /** Empty string means keep exact original spelling untranslated. */
  translation: string;
  keepOriginal: boolean;
  notes: string;
  enabled: boolean;
  status: GlossaryStatus;
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface VocabItem {
  id: string;
  word: string;
  language: DetectedLanguage;
  pronunciation: string;
  meaning: string;
  example: string;
}

export interface PracticeScenario {
  id: string;
  title: string;
  youtubeUrl: string;
  videoId: string;
  pair: LanguagePair;
  notes: string;
  createdAt: string;
}

export interface TranscriptEntry {
  id: string;
  source: AudioChannel;
  pair: LanguagePair;
  status: 'interim' | 'translating' | 'final';
  rawText: string;
  detectedLanguage?: DetectedLanguage;
  /** Text in the non-Spanish language of the active pair (English for en-es, Portuguese for pt-es) */
  foreignText: string;
  /** Spanish text */
  spanish: string;
  timestamp: string;
  /** True when the translation request hit a temporary error and can be retried */
  translationFailed?: boolean;
}

export type ChannelConnectionState = 'idle' | 'connecting' | 'listening' | 'error';

export interface LiveContextTurn {
  source: AudioChannel;
  detectedLanguage: DetectedLanguage;
  foreignText: string;
  spanish: string;
}

export interface LiveConversationContext {
  topic: string;
  summary: string;
  keyTerms: string[];
  turnCount: number;
}

export type ClientWsMessage =
  | {
      type: 'auth';
      token: string;
    }
  | {
      type: 'config';
      pair: LanguagePair;
      direction: TranslationDirection;
      engine: TranslationEngine;
      asrEngine?: TranscriptionEngine;
      useLiveContext: boolean;
      glossary: GlossaryTerm[];
    }
  | {
      type: 'sync_context';
      turns: LiveContextTurn[];
    }
  | {
      type: 'record_turn';
      turn: LiveContextTurn;
    }
  | {
      type: 'clear_context';
    }
  | {
      type: 'start_channel';
      channel: AudioChannel;
    }
  | {
      type: 'stop_channel';
      channel: AudioChannel;
    }
  | {
      type: 'audio';
      channel: AudioChannel;
      data: string;
    };

export type ServerWsMessage =
  | {
      type: 'channel_ready';
      channel: AudioChannel;
    }
  | {
      type: 'channel_stopped';
      channel: AudioChannel;
    }
  | {
      type: 'channel_error';
      channel: AudioChannel;
      message: string;
      retryAfterSeconds?: number;
    }
  | {
      type: 'notice';
      level: 'warning' | 'info';
      message: string;
      retryAfterSeconds?: number;
    }
  | {
      type: 'context_update';
      context: LiveConversationContext;
    }
  | {
      type: 'global_engines_updated';
      settings: GlobalEngineSettings;
    }
  | {
      type: 'user_updated';
      user: AppUser;
    }
  | {
      type: 'presence_updated';
      onlineUserIds: string[];
    }
  | {
      type: 'session_revoked';
      reason: 'signed_in_elsewhere' | 'account_disabled' | 'expired';
    }
  | {
      type: 'interim';
      channel: AudioChannel;
      pair: LanguagePair;
      entryId: string;
      rawText: string;
      detectedLanguage?: DetectedLanguage;
      foreignText?: string;
      spanish?: string;
      timestamp: string;
    }
  | {
      type: 'final_pending';
      channel: AudioChannel;
      pair: LanguagePair;
      entryId: string;
      rawText: string;
      detectedLanguage?: DetectedLanguage;
      foreignText?: string;
      spanish?: string;
      timestamp: string;
    }
  | {
      type: 'final';
      channel: AudioChannel;
      pair: LanguagePair;
      entryId: string;
      rawText: string;
      detectedLanguage: DetectedLanguage;
      foreignText: string;
      spanish: string;
      timestamp: string;
      translationFailed?: boolean;
    };

export type PracticeDirection = 'alternating' | 'foreign-to-es' | 'es-to-foreign';

export type PracticeLevel = 'basic' | 'intermediate' | 'advanced';

export type PracticeModeKind = 'scenario' | 'drills';

export type PracticeVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon';

export interface PracticeSessionConfig {
  pair: LanguagePair;
  direction: PracticeDirection;
  mode: PracticeModeKind;
  scenarioTitle: string;
  scenarioPrompt: string;
  level: PracticeLevel;
  voiceName: PracticeVoiceName;
  totalTurns: number;
  appLocale?: AppLocale;
}

export interface PracticeTurn {
  id: string;
  role: 'agent' | 'user';
  text: string;
  timestamp: string;
  isFinal: boolean;
}

export interface PracticeCorrection {
  original: string;
  better: string;
  tip: string;
}

export interface PracticeSuggestedVocab {
  word: string;
  language: DetectedLanguage;
  pronunciation: string;
  meaning: string;
  example: string;
}

export interface PracticeFeedbackReport {
  summary: string;
  strengths: string[];
  improvements: PracticeCorrection[];
  suggestedVocab: PracticeSuggestedVocab[];
}

export type PracticeClientWsMessage =
  | {
      type: 'auth';
      token: string;
    }
  | {
      type: 'start';
      config: PracticeSessionConfig;
    }
  | {
      type: 'audio';
      data: string;
    }
  | {
      type: 'prompt';
      text: string;
    }
  | {
      type: 'stop';
    };

export type PracticeServerWsMessage =
  | {
      type: 'ready';
    }
  | {
      type: 'audio';
      data: string;
    }
  | {
      type: 'input_transcript';
      text: string;
    }
  | {
      type: 'output_transcript';
      text: string;
    }
  | {
      type: 'turn_complete';
    }
  | {
      type: 'interrupted';
    }
  | {
      type: 'error';
      message: string;
      retryAfterSeconds?: number;
    }
  | {
      type: 'closed';
    }
  | {
      type: 'session_revoked';
      reason: 'signed_in_elsewhere' | 'account_disabled' | 'expired';
    };

