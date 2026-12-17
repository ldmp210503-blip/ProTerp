import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getPairMeta } from './languagePairs';
import { loadAppLocale, saveAppLocale } from './storage';
import type { AppLocale, DetectedLanguage, LanguagePair } from '../types';

export interface AppLocaleOption {
  id: AppLocale;
  label: string;
  short: string;
}

export const APP_LOCALE_OPTIONS: ReadonlyArray<AppLocaleOption> = [
  { id: 'es', label: 'Español', short: 'ES' },
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'pt', label: 'Português', short: 'PT' },
  { id: 'it', label: 'Italiano', short: 'IT' },
];

const LOCALIZED_LANG_NAMES: Record<AppLocale, Record<DetectedLanguage, string>> = {
  es: { en: 'Inglés', es: 'Español', pt: 'Portugués', it: 'Italiano' },
  en: { en: 'English', es: 'Spanish', pt: 'Portuguese', it: 'Italian' },
  pt: { en: 'Inglês', es: 'Espanhol', pt: 'Português', it: 'Italiano' },
  it: { en: 'Inglese', es: 'Spagnolo', pt: 'Portoghese', it: 'Italiano' },
};

export function getLocalizedLangName(lang: DetectedLanguage, locale: AppLocale): string {
  return LOCALIZED_LANG_NAMES[locale]?.[lang] ?? LOCALIZED_LANG_NAMES.es[lang];
}

export function getLocalizedPairLabel(pair: LanguagePair, locale: AppLocale): string {
  const meta = getPairMeta(pair);
  return `${getLocalizedLangName(meta.langA, locale)} ↔ ${getLocalizedLangName(meta.langB, locale)}`;
}

const ES_MESSAGES = {
  // Navigation & TopBar
  'nav.translator': 'Traductor',
  'nav.glossary': 'Glosario',
  'nav.practice': 'Modo Práctica',
  'nav.reports': 'Reportes',
  'nav.accounts': 'Cuentas',
  'nav.logout': 'Salir',
  'nav.logoutTitle': 'Cerrar sesión',
  'nav.adminRole': 'Administrador',
  'nav.userRole': 'Usuario',
  'nav.themeTitle': 'Tema actual: {theme} (más temas en Ajustes)',

  // LoginView
  'login.privateAccess': 'Acceso privado por cuenta',
  'login.bootstrapTitle': 'Activación inicial de cuentas',
  'login.verifyingAccess': 'Verificando acceso…',
  'login.username': 'Nombre de usuario',
  'login.usernamePlaceholder': 'Ej. Lucas',
  'login.password': 'Contraseña',
  'login.passwordPlaceholder': 'Ingresa tu contraseña',
  'login.signIn': 'Iniciar sesión',
  'login.verifying': 'Verificando…',
  'login.adminManagedNote': 'Las cuentas y permisos son administrados únicamente por el administrador.',
  'login.missingCredentials': 'Ingresa tu nombre de usuario y contraseña.',
  'login.invalidCredentials': 'Usuario o contraseña incorrectos.',
  'login.connectionError': 'No se pudo conectar con el servidor. Intenta de nuevo.',
  'login.appLanguage': 'Lenguaje de la aplicación',
  'login.sessionReplaced':
    'Tu sesión se cerró porque esta cuenta inició sesión en otro dispositivo. Solo se permite una sesión activa a la vez.',

  // AudioControlBar
  'audio.screen': 'Pantalla',
  'audio.screenActive': 'Pantalla activa',
  'audio.mic': 'Micrófono',
  'audio.micActive': 'Micrófono activo',
  'audio.connecting': 'Conectando…',
  'audio.stop': 'Detener',
  'audio.dualLanguage': 'Doble lenguaje',
  'audio.dualLanguageTitle': 'Doble columna · Doble lenguaje (un idioma por columna)',
  'audio.origTrans': 'Original / Trad.',
  'audio.origTransTitle': 'Original (ambos idiomas) en una columna y Traducción en la otra',
  'audio.availableLanguages': 'Idiomas disponibles',
  'audio.clearTranscript': 'Limpiar transcripción actual',
  'audio.settings': 'Ajustes',
  'audio.openSettings': 'Abrir ajustes',
  'audio.screenErrorPrefix': 'Audio de pantalla: ',
  'audio.micErrorPrefix': 'Micrófono: ',

  // ParallelTranscript
  'transcript.original': 'Original',
  'transcript.translation': 'Traducción',
  'transcript.autoSubtitle': 'Automática ({pair})',
  'transcript.andLangs': '{a} y {b} ({pair})',
  'transcript.swapSide': 'Cambiar lado',
  'transcript.swapOrigTransTitle': 'Intercambiar lado de columnas (Original ↔ Traducción)',
  'transcript.swapDualTitle': 'Intercambiar lado de columnas ({pair})',
  'transcript.translateAll': 'Traducir todo',
  'transcript.translating': 'Traduciendo…',
  'transcript.processing': 'Procesando…',
  'transcript.processingTranslation': 'Procesando traducción…',
  'transcript.listening': 'Escuchando…',
  'transcript.copy': 'Copiar',
  'transcript.copied': 'Copiado',
  'transcript.top': 'Arriba',
  'transcript.bottom': 'Abajo',
  'transcript.backToTop': 'Volver arriba (en vivo)',
  'transcript.live': 'En vivo',
  'transcript.emptyListeningTitle': 'Escuchando en tiempo real',
  'transcript.emptyIdleTitle': 'Traduce tu pantalla y tu micrófono en paralelo',
  'transcript.emptyOrigTransDesc':
    'Modo Original / Traducción activo ({pair}). La columna Original reúne lo que se habla en ambos idiomas con líneas divisoras al cambiar de voz o idioma, y la otra columna muestra la traducción.',
  'transcript.emptyDualListeningDesc':
    'Escuchando {pair} en Doble columna · Doble lenguaje. La mitad superior se mantiene nítida arriba para lectura rápida.',
  'transcript.emptyDualIdleDesc':
    'Activa el audio de tu pantalla, tu micrófono o ambos a la vez en {pair}. Puedes ajustar el tamaño de letra, activar o desactivar el borroso y elegir el formato en Ajustes.',
  'transcript.startScreen': 'Escuchar pantalla',
  'transcript.startMic': 'Escuchar micrófono',
  'transcript.shareAudioHint':
    'Al compartir pantalla o pestaña, marca «Compartir audio» en el diálogo del navegador.',

  // SettingsDrawer
  'settings.title': 'Ajustes del traductor',
  'settings.subtitle': 'Idioma de la app, pares, motores, audio, lectura y tema visual',
  'settings.close': 'Cerrar ajustes',
  'settings.sectionAppLanguage': 'Lenguaje de la aplicación',
  'settings.appLanguageDesc':
    'Cambia el idioma de los menús, botones y también el idioma en que el agente de práctica te da feedback.',
  'settings.sectionLanguages': 'Lenguajes disponibles',
  'settings.availableLanguages': 'Idiomas disponibles',
  'settings.direction': 'Dirección de traducción',
  'settings.columnMode': 'Modo de columnas',
  'settings.dualColumnTitle': 'Doble columna · Doble lenguaje',
  'settings.dualColumnDesc': '{a} en una columna y {b} en la otra.',
  'settings.origTransTitle': 'Original ({pair}) · Traducción',
  'settings.origTransDesc':
    'Original mixto en una columna con líneas al cambiar de voz o idioma, y traducción al lado.',
  'settings.origTransAdminControlled': 'Original / Trad. controlado por admin',
  'settings.columnOrder': 'Orden de columnas',
  'settings.current': 'Actual: {value}',
  'settings.invertColumns': 'Invertir columnas',
  'settings.activeEngines': 'Motores activos',
  'settings.syncedAllUsers': 'Sincronizado para todos los usuarios',
  'settings.translationEngine': 'Motor de traducción',
  'settings.translationEngineAdminDesc':
    'Al cambiar este motor, se aplica automáticamente a todas las cuentas.',
  'settings.translationEngineUserDesc':
    'Elige entre respuesta instantánea o máxima precisión contextual.',
  'settings.transcriptionEngine': 'Motor de transcripción',
  'settings.transcriptionEngineUserDesc':
    'Controla cómo se convierte la voz de Pantalla y Micrófono en texto.',
  'settings.adminControlled': 'Controlado por admin',
  'settings.audioAndSources': 'Audio y fuentes',
  'settings.defaultMic': 'Micrófono predeterminado',
  'settings.systemDefaultMic': 'Micrófono predeterminado del sistema',
  'settings.stopMicToChange': 'Detén el micrófono activo para cambiar el dispositivo de entrada.',
  'settings.filterBySource': 'Filtrar transcripción por fuente',
  'settings.all': 'Todas',
  'settings.readingAndContext': 'Lectura y contexto en vivo',
  'settings.readingFormat': 'Formato de lectura',
  'settings.readingFormatDesc': 'Texto seguido continuo o separado por bloques.',
  'settings.continuous': 'Continuo',
  'settings.blocks': 'Bloques',
  'settings.fontSize': 'Tamaño de letra',
  'settings.fontSizeDesc': 'Escala el texto traducido sin alterar la estructura.',
  'settings.focusBlur': 'Efecto borroso del historial',
  'settings.focusBlurDesc': 'Atenúa líneas anteriores y deja espacio de lectura claro.',
  'settings.liveContext': 'Contexto en vivo',
  'settings.liveContextDesc': 'Usa la conversación actual y muestra la hoja inferior de contexto.',
  'settings.yes': 'Sí',
  'settings.no': 'No',
  'settings.visualTheme': 'Tema visual',
  'settings.visualThemeDesc': 'Personaliza los colores de la interfaz.',
  'settings.done': 'Listo',

  // LiveContextSheet
  'context.title': 'Contexto en vivo',
  'context.active': 'Activo',
  'context.reset': 'Reiniciar',
  'context.open': 'Abrir',
  'context.minimize': 'Minimizar',
  'context.listeningDesc':
    'Escuchando la transcripción en vivo para captar tema, roles y términos clave automáticamente.',
  'context.idleDesc':
    'Activa Pantalla o Micrófono. Esta hoja irá resumiendo el tema y los términos clave en vivo.',
  'context.gathering':
    'Recopilando contexto de la conversación en vivo para mantener coherencia en términos y pronombres…',
  'context.keyTerms': 'Términos clave',
  'context.onePhrase': '1 frase',
  'context.manyPhrases': '{count} frases',

  // TrainingView & PracticeCoach
  'practice.title': 'Modo Práctica',
  'practice.subtitle':
    'Practica interpretación en vivo con un agente de voz IA que te guía, te escucha y te da feedback al final.',
  'practice.tabCoach': 'Agente IA',
  'practice.tabVocab': 'Vocabulario ({count})',
  'practice.tabVideos': 'Videos YouTube ({count})',
  'practice.availableLanguages': 'Idiomas disponibles',
  'practice.direction': 'Dirección',
  'practice.alternating': 'Alterno',
  'practice.level': 'Nivel',
  'practice.levelBasic': 'Básico',
  'practice.levelMedium': 'Medio',
  'practice.levelAdvanced': 'Avanzado',
  'practice.agentVoice': 'Voz del agente',
  'practice.whatScenario': '¿Qué escenario quieres practicar?',
  'practice.scenarioPlaceholder':
    'Escribe o dicta el escenario (ej. consulta dental, fraude bancario, entrevista escolar…)',
  'practice.dictate': 'Dictar',
  'practice.voiceAskHint':
    'Si inicias sin escribir tema, el agente te preguntará por voz qué escenario deseas practicar.',
  'practice.startVoice': 'Iniciar práctica por voz',
  'practice.presetHeading': 'Escenarios rápidos',
  'practice.hidePresets': 'Ocultar escenarios',
  'practice.showPresets': 'Mostrar escenarios ({count})',
  'practice.allCategories': 'Todos',
  'practice.preparingFeedback': 'Preparando tu feedback final…',
  'practice.preparingFeedbackDesc':
    'Revisando precisión, terminología y oportunidades de mejora de tu sesión.',
  'practice.finalFeedback': 'Feedback final',
  'practice.summaryTitle': 'Resumen de tu interpretación',
  'practice.repeatScenario': 'Repetir escenario',
  'practice.newPractice': 'Nueva práctica',
  'practice.briefEval': 'Evaluación breve',
  'practice.strengths': 'Lo que hiciste bien',
  'practice.strengthsEmpty':
    'Completa al menos 2 turnos de voz para recibir observaciones detalladas.',
  'practice.improvements': 'Ajustes recomendados',
  'practice.yourPhrase': 'Tu frase',
  'practice.betterOption': 'Opción más precisa',
  'practice.usefulTerms': 'Términos útiles de esta sesión',
  'practice.saved': 'Guardada',
  'practice.saveToVocab': 'Guardar en vocabulario',
  'practice.sessionTranscript': 'Transcripción de la sesión ({count} intervenciones)',
  'practice.aiAgent': 'Agente IA',
  'practice.you': 'Tú',
  'practice.yourInterpretation': 'Tu interpretación',
  'practice.connectingAgent': 'Conectando con agente de voz…',
  'practice.agentSpeaking': 'Agente hablando…',
  'practice.micMuted': 'Micrófono silenciado',
  'practice.yourTurn': 'Tu turno · Escuchando tu interpretación',
  'practice.agentStarting': 'El agente está iniciando el escenario…',
  'practice.agentStartingDesc':
    'Escucha la primera frase y luego interprétala en voz alta. El agente te dará un breve feedback y pasará a la siguiente parte.',
  'practice.micLevel': 'Nivel mic',
  'practice.autoPauseYes': 'Auto-pausa mic: Sí',
  'practice.handsFree': 'Manos libres (audífonos)',
  'practice.speakNow': 'Hablar ahora',
  'practice.unmuteMic': 'Activar micrófono',
  'practice.muteMic': 'Silenciar mic',
  'practice.repeat': 'Repetir',
  'practice.nextPhrase': 'Siguiente frase',
  'practice.finishAndFeedback': 'Terminar y ver feedback',
  'practice.voiceLabel': 'Voz {voice}',
  'practice.responsesCount': '{done}/{total} respuestas',

  // ReportsView
  'reports.title': 'Reportes de uso',
  'reports.subtitle': 'Tiempo de uso, escucha de pantalla, micrófono y palabras traducidas.',
  'reports.recordingLive': 'Registrando en vivo',
  'reports.daily': 'Diario',
  'reports.weekly': 'Semanal',
  'reports.monthly': 'Mensual',
  'reports.exportCsv': 'Exportar CSV',
  'reports.reset': 'Reiniciar',
  'reports.goToTranslator': 'Ir al traductor',
  'reports.detectedLanguages': 'Idiomas detectados',
  'reports.wordsByLanguage': 'Volumen de palabras captadas por idioma',
  'reports.dailyLog': 'Registro diario',

  // GlossaryView
  'glossary.title': 'Glosario compartido',
  'glossary.testTitle': 'Probar reglas del glosario y trato de «usted»',
  'glossary.testButton': 'Probar frase',
} as const;

export type I18nKey = keyof typeof ES_MESSAGES;

const EN_MESSAGES: Record<I18nKey, string> = {
  'nav.translator': 'Translator',
  'nav.glossary': 'Glossary',
  'nav.practice': 'Practice Mode',
  'nav.reports': 'Reports',
  'nav.accounts': 'Accounts',
  'nav.logout': 'Sign out',
  'nav.logoutTitle': 'Sign out',
  'nav.adminRole': 'Administrator',
  'nav.userRole': 'User',
  'nav.themeTitle': 'Current theme: {theme} (more themes in Settings)',

  'login.privateAccess': 'Private account sign-in',
  'login.bootstrapTitle': 'Initial account setup',
  'login.verifyingAccess': 'Checking access…',
  'login.username': 'Username',
  'login.usernamePlaceholder': 'e.g. Lucas',
  'login.password': 'Password',
  'login.passwordPlaceholder': 'Enter your password',
  'login.signIn': 'Sign in',
  'login.verifying': 'Signing in…',
  'login.adminManagedNote': 'Accounts and permissions are managed exclusively by the administrator.',
  'login.missingCredentials': 'Enter your username and password.',
  'login.invalidCredentials': 'Incorrect username or password.',
  'login.connectionError': 'Could not connect to the server. Please try again.',
  'login.appLanguage': 'App language',
  'login.sessionReplaced':
    'Your session was closed because this account signed in on another device. Only one active session is allowed at a time.',

  'audio.screen': 'Screen',
  'audio.screenActive': 'Screen active',
  'audio.mic': 'Microphone',
  'audio.micActive': 'Mic active',
  'audio.connecting': 'Connecting…',
  'audio.stop': 'Stop',
  'audio.dualLanguage': 'Dual language',
  'audio.dualLanguageTitle': 'Dual column · Dual language (one language per column)',
  'audio.origTrans': 'Original / Transl.',
  'audio.origTransTitle': 'Original (both languages) in one column and Translation in the other',
  'audio.availableLanguages': 'Available languages',
  'audio.clearTranscript': 'Clear current transcript',
  'audio.settings': 'Settings',
  'audio.openSettings': 'Open settings',
  'audio.screenErrorPrefix': 'Screen audio: ',
  'audio.micErrorPrefix': 'Microphone: ',

  'transcript.original': 'Original',
  'transcript.translation': 'Translation',
  'transcript.autoSubtitle': 'Automatic ({pair})',
  'transcript.andLangs': '{a} & {b} ({pair})',
  'transcript.swapSide': 'Swap sides',
  'transcript.swapOrigTransTitle': 'Swap column sides (Original ↔ Translation)',
  'transcript.swapDualTitle': 'Swap column sides ({pair})',
  'transcript.translateAll': 'Translate all',
  'transcript.translating': 'Translating…',
  'transcript.processing': 'Processing…',
  'transcript.processingTranslation': 'Processing translation…',
  'transcript.listening': 'Listening…',
  'transcript.copy': 'Copy',
  'transcript.copied': 'Copied',
  'transcript.top': 'Top',
  'transcript.bottom': 'Bottom',
  'transcript.backToTop': 'Back to top (live)',
  'transcript.live': 'Live',
  'transcript.emptyListeningTitle': 'Listening in real time',
  'transcript.emptyIdleTitle': 'Translate your screen and microphone side by side',
  'transcript.emptyOrigTransDesc':
    'Original / Translation mode active ({pair}). The Original column shows both spoken languages separated by divider lines whenever the voice or language changes, with the translation alongside.',
  'transcript.emptyDualListeningDesc':
    'Listening to {pair} in Dual column · Dual language mode. The top half stays crisp for quick reading.',
  'transcript.emptyDualIdleDesc':
    'Enable your screen audio, microphone, or both simultaneously for {pair}. Adjust font size, blur, and reading format anytime in Settings.',
  'transcript.startScreen': 'Listen to screen',
  'transcript.startMic': 'Listen to microphone',
  'transcript.shareAudioHint':
    'When sharing a screen or tab, check "Share audio" in the browser dialog.',

  'settings.title': 'Translator settings',
  'settings.subtitle': 'App language, pairs, engines, audio, reading, and visual theme',
  'settings.close': 'Close settings',
  'settings.sectionAppLanguage': 'App language',
  'settings.appLanguageDesc':
    'Changes the language of menus, buttons, and the language used by the Practice AI coach for feedback.',
  'settings.sectionLanguages': 'Available languages',
  'settings.availableLanguages': 'Available languages',
  'settings.direction': 'Translation direction',
  'settings.columnMode': 'Column mode',
  'settings.dualColumnTitle': 'Dual column · Dual language',
  'settings.dualColumnDesc': '{a} in one column and {b} in the other.',
  'settings.origTransTitle': 'Original ({pair}) · Translation',
  'settings.origTransDesc':
    'Mixed original speech in one column with divider lines on speaker or language changes, and translation beside it.',
  'settings.origTransAdminControlled': 'Original / Transl. controlled by admin',
  'settings.columnOrder': 'Column order',
  'settings.current': 'Current: {value}',
  'settings.invertColumns': 'Swap columns',
  'settings.activeEngines': 'Active engines',
  'settings.syncedAllUsers': 'Synced for all users',
  'settings.translationEngine': 'Translation engine',
  'settings.translationEngineAdminDesc':
    'Changing this engine automatically applies to all user accounts.',
  'settings.translationEngineUserDesc':
    'Choose between instant speed or higher contextual accuracy.',
  'settings.transcriptionEngine': 'Transcription engine',
  'settings.transcriptionEngineUserDesc':
    'Controls how Screen and Microphone speech is converted to text.',
  'settings.adminControlled': 'Controlled by admin',
  'settings.audioAndSources': 'Audio & sources',
  'settings.defaultMic': 'Default microphone',
  'settings.systemDefaultMic': 'System default microphone',
  'settings.stopMicToChange': 'Stop the active microphone to change the input device.',
  'settings.filterBySource': 'Filter transcript by source',
  'settings.all': 'All',
  'settings.readingAndContext': 'Reading & live context',
  'settings.readingFormat': 'Reading format',
  'settings.readingFormatDesc': 'Continuous flowing text or separate statement blocks.',
  'settings.continuous': 'Continuous',
  'settings.blocks': 'Blocks',
  'settings.fontSize': 'Font size',
  'settings.fontSizeDesc': 'Scales translated text without changing the layout.',
  'settings.focusBlur': 'History focus blur',
  'settings.focusBlurDesc': 'Softens older lines while keeping the active reading zone sharp.',
  'settings.liveContext': 'Live context',
  'settings.liveContextDesc': 'Uses current conversation context and shows the bottom context sheet.',
  'settings.yes': 'Yes',
  'settings.no': 'No',
  'settings.visualTheme': 'Visual theme',
  'settings.visualThemeDesc': 'Customize interface colors.',
  'settings.done': 'Done',

  'context.title': 'Live context',
  'context.active': 'Active',
  'context.reset': 'Reset',
  'context.open': 'Open',
  'context.minimize': 'Minimize',
  'context.listeningDesc':
    'Listening to the live transcript to detect topic, roles, and key terms automatically.',
  'context.idleDesc':
    'Turn on Screen or Microphone. This sheet summarizes the topic and key terms live.',
  'context.gathering':
    'Gathering live conversation context to keep terminology and pronouns consistent…',
  'context.keyTerms': 'Key terms',
  'context.onePhrase': '1 phrase',
  'context.manyPhrases': '{count} phrases',

  'practice.title': 'Practice Mode',
  'practice.subtitle':
    'Practice live interpreting with an AI voice coach that guides you, listens, and gives feedback at the end.',
  'practice.tabCoach': 'AI Coach',
  'practice.tabVocab': 'Vocabulary ({count})',
  'practice.tabVideos': 'YouTube Videos ({count})',
  'practice.availableLanguages': 'Available languages',
  'practice.direction': 'Direction',
  'practice.alternating': 'Alternating',
  'practice.level': 'Level',
  'practice.levelBasic': 'Basic',
  'practice.levelMedium': 'Medium',
  'practice.levelAdvanced': 'Advanced',
  'practice.agentVoice': 'Coach voice',
  'practice.whatScenario': 'Which scenario do you want to practice?',
  'practice.scenarioPlaceholder':
    'Type or dictate a scenario (e.g. dental visit, bank fraud, school meeting…)',
  'practice.dictate': 'Dictate',
  'practice.voiceAskHint':
    'If you start without typing a topic, the coach will ask you by voice which scenario you want to practice.',
  'practice.startVoice': 'Start voice practice',
  'practice.presetHeading': 'Quick scenarios',
  'practice.hidePresets': 'Hide scenarios',
  'practice.showPresets': 'Show scenarios ({count})',
  'practice.allCategories': 'All',
  'practice.preparingFeedback': 'Preparing your final feedback…',
  'practice.preparingFeedbackDesc':
    'Reviewing accuracy, terminology, and improvement opportunities from your session.',
  'practice.finalFeedback': 'Final feedback',
  'practice.summaryTitle': 'Interpretation summary',
  'practice.repeatScenario': 'Repeat scenario',
  'practice.newPractice': 'New practice',
  'practice.briefEval': 'Brief evaluation',
  'practice.strengths': 'What you did well',
  'practice.strengthsEmpty':
    'Complete at least 2 spoken turns to receive detailed observations.',
  'practice.improvements': 'Recommended adjustments',
  'practice.yourPhrase': 'Your phrase',
  'practice.betterOption': 'More precise option',
  'practice.usefulTerms': 'Useful terms from this session',
  'practice.saved': 'Saved',
  'practice.saveToVocab': 'Save to vocabulary',
  'practice.sessionTranscript': 'Session transcript ({count} turns)',
  'practice.aiAgent': 'AI Coach',
  'practice.you': 'You',
  'practice.yourInterpretation': 'Your interpretation',
  'practice.connectingAgent': 'Connecting to voice coach…',
  'practice.agentSpeaking': 'Coach speaking…',
  'practice.micMuted': 'Microphone muted',
  'practice.yourTurn': 'Your turn · Listening to your interpretation',
  'practice.agentStarting': 'The coach is starting the scenario…',
  'practice.agentStartingDesc':
    'Listen to the first sentence, then interpret it aloud. The coach will give brief feedback and move to the next line.',
  'practice.micLevel': 'Mic level',
  'practice.autoPauseYes': 'Auto-pause mic: On',
  'practice.handsFree': 'Hands-free (headphones)',
  'practice.speakNow': 'Speak now',
  'practice.unmuteMic': 'Unmute mic',
  'practice.muteMic': 'Mute mic',
  'practice.repeat': 'Repeat',
  'practice.nextPhrase': 'Next phrase',
  'practice.finishAndFeedback': 'Finish & get feedback',
  'practice.voiceLabel': 'Voice {voice}',
  'practice.responsesCount': '{done}/{total} responses',

  'reports.title': 'Usage reports',
  'reports.subtitle': 'App time, screen & microphone listening, and translated words.',
  'reports.recordingLive': 'Recording live',
  'reports.daily': 'Daily',
  'reports.weekly': 'Weekly',
  'reports.monthly': 'Monthly',
  'reports.exportCsv': 'Export CSV',
  'reports.reset': 'Reset',
  'reports.goToTranslator': 'Go to translator',
  'reports.detectedLanguages': 'Detected languages',
  'reports.wordsByLanguage': 'Word volume captured per language',
  'reports.dailyLog': 'Daily log',

  'glossary.title': 'Shared glossary',
  'glossary.testTitle': 'Test glossary rules and formal register',
  'glossary.testButton': 'Test phrase',
};

const PT_MESSAGES: Record<I18nKey, string> = {
  'nav.translator': 'Tradutor',
  'nav.glossary': 'Glossário',
  'nav.practice': 'Modo Prática',
  'nav.reports': 'Relatórios',
  'nav.accounts': 'Contas',
  'nav.logout': 'Sair',
  'nav.logoutTitle': 'Encerrar sessão',
  'nav.adminRole': 'Administrador',
  'nav.userRole': 'Usuário',
  'nav.themeTitle': 'Tema atual: {theme} (mais temas em Ajustes)',

  'login.privateAccess': 'Acesso privado por conta',
  'login.bootstrapTitle': 'Ativação inicial de contas',
  'login.verifyingAccess': 'Verificando acesso…',
  'login.username': 'Nome de usuário',
  'login.usernamePlaceholder': 'Ex. Lucas',
  'login.password': 'Senha',
  'login.passwordPlaceholder': 'Digite sua senha',
  'login.signIn': 'Entrar',
  'login.verifying': 'Entrando…',
  'login.adminManagedNote': 'Contas e permissões são gerenciadas exclusivamente pelo administrador.',
  'login.missingCredentials': 'Digite seu nome de usuário e senha.',
  'login.invalidCredentials': 'Usuário ou senha incorretos.',
  'login.connectionError': 'Não foi possível conectar ao servidor. Tente novamente.',
  'login.appLanguage': 'Idioma do aplicativo',
  'login.sessionReplaced':
    'Sua sessão foi encerrada porque esta conta entrou em outro dispositivo. Apenas uma sessão ativa por vez é permitida.',

  'audio.screen': 'Tela',
  'audio.screenActive': 'Tela ativa',
  'audio.mic': 'Microfone',
  'audio.micActive': 'Microfone ativo',
  'audio.connecting': 'Conectando…',
  'audio.stop': 'Parar',
  'audio.dualLanguage': 'Duplo idioma',
  'audio.dualLanguageTitle': 'Dupla coluna · Duplo idioma (um idioma por coluna)',
  'audio.origTrans': 'Original / Trad.',
  'audio.origTransTitle': 'Original (ambos os idiomas) em uma coluna e Tradução na outra',
  'audio.availableLanguages': 'Idiomas disponíveis',
  'audio.clearTranscript': 'Limpar transcrição atual',
  'audio.settings': 'Ajustes',
  'audio.openSettings': 'Abrir ajustes',
  'audio.screenErrorPrefix': 'Áudio da tela: ',
  'audio.micErrorPrefix': 'Microfone: ',

  'transcript.original': 'Original',
  'transcript.translation': 'Tradução',
  'transcript.autoSubtitle': 'Automática ({pair})',
  'transcript.andLangs': '{a} e {b} ({pair})',
  'transcript.swapSide': 'Trocar lado',
  'transcript.swapOrigTransTitle': 'Trocar lado das colunas (Original ↔ Tradução)',
  'transcript.swapDualTitle': 'Trocar lado das colunas ({pair})',
  'transcript.translateAll': 'Traduzir tudo',
  'transcript.translating': 'Traduzindo…',
  'transcript.processing': 'Processando…',
  'transcript.processingTranslation': 'Processando tradução…',
  'transcript.listening': 'Ouvindo…',
  'transcript.copy': 'Copiar',
  'transcript.copied': 'Copiado',
  'transcript.top': 'Topo',
  'transcript.bottom': 'Fim',
  'transcript.backToTop': 'Voltar ao topo (ao vivo)',
  'transcript.live': 'Ao vivo',
  'transcript.emptyListeningTitle': 'Ouvindo em tempo real',
  'transcript.emptyIdleTitle': 'Traduza sua tela e microfone em paralelo',
  'transcript.emptyOrigTransDesc':
    'Modo Original / Tradução ativo ({pair}). A coluna Original reúne o que é falado em ambos os idiomas com linhas divisórias ao mudar de voz ou idioma, e a tradução aparece ao lado.',
  'transcript.emptyDualListeningDesc':
    'Ouvindo {pair} em Dupla coluna · Duplo idioma. A metade superior permanece nítida para leitura rápida.',
  'transcript.emptyDualIdleDesc':
    'Ative o áudio da tela, seu microfone ou ambos ao mesmo tempo em {pair}. Ajuste o tamanho da fonte, o desfoque e o formato em Ajustes.',
  'transcript.startScreen': 'Ouvir tela',
  'transcript.startMic': 'Ouvir microfone',
  'transcript.shareAudioHint':
    'Ao compartilhar a tela ou guia, marque «Compartilhar áudio» na janela do navegador.',

  'settings.title': 'Ajustes do tradutor',
  'settings.subtitle': 'Idioma do app, pares, motores, áudio, leitura e tema visual',
  'settings.close': 'Fechar ajustes',
  'settings.sectionAppLanguage': 'Idioma do aplicativo',
  'settings.appLanguageDesc':
    'Altera o idioma dos menus, botões e o idioma em que o agente de prática fornece feedback.',
  'settings.sectionLanguages': 'Idiomas disponíveis',
  'settings.availableLanguages': 'Idiomas disponíveis',
  'settings.direction': 'Direção da tradução',
  'settings.columnMode': 'Modo de colunas',
  'settings.dualColumnTitle': 'Dupla coluna · Duplo idioma',
  'settings.dualColumnDesc': '{a} em uma coluna e {b} na outra.',
  'settings.origTransTitle': 'Original ({pair}) · Tradução',
  'settings.origTransDesc':
    'Original misto em uma coluna com linhas ao mudar de voz ou idioma, e tradução ao lado.',
  'settings.origTransAdminControlled': 'Original / Trad. controlado pelo admin',
  'settings.columnOrder': 'Ordem das colunas',
  'settings.current': 'Atual: {value}',
  'settings.invertColumns': 'Inverter colunas',
  'settings.activeEngines': 'Motores ativos',
  'settings.syncedAllUsers': 'Sincronizado para todos os usuários',
  'settings.translationEngine': 'Motor de tradução',
  'settings.translationEngineAdminDesc':
    'Ao alterar este motor, aplica-se automaticamente a todas as contas.',
  'settings.translationEngineUserDesc':
    'Escolha entre resposta instantânea ou maior precisão contextual.',
  'settings.transcriptionEngine': 'Motor de transcrição',
  'settings.transcriptionEngineUserDesc':
    'Controla como a voz da Tela e do Microfone é convertida em texto.',
  'settings.adminControlled': 'Controlado pelo admin',
  'settings.audioAndSources': 'Áudio e fontes',
  'settings.defaultMic': 'Microfone padrão',
  'settings.systemDefaultMic': 'Microfone padrão do sistema',
  'settings.stopMicToChange': 'Pare o microfone ativo para trocar o dispositivo de entrada.',
  'settings.filterBySource': 'Filtrar transcrição por fonte',
  'settings.all': 'Todas',
  'settings.readingAndContext': 'Leitura e contexto ao vivo',
  'settings.readingFormat': 'Formato de leitura',
  'settings.readingFormatDesc': 'Texto corrido contínuo ou separado em blocos.',
  'settings.continuous': 'Contínuo',
  'settings.blocks': 'Blocos',
  'settings.fontSize': 'Tamanho da fonte',
  'settings.fontSizeDesc': 'Ajusta o texto traduzido sem alterar a estrutura.',
  'settings.focusBlur': 'Desfoque do histórico',
  'settings.focusBlurDesc': 'Suaviza linhas anteriores e mantém a zona de leitura nítida.',
  'settings.liveContext': 'Contexto ao vivo',
  'settings.liveContextDesc': 'Usa a conversa atual e exibe a barra inferior de contexto.',
  'settings.yes': 'Sim',
  'settings.no': 'Não',
  'settings.visualTheme': 'Tema visual',
  'settings.visualThemeDesc': 'Personalize as cores da interface.',
  'settings.done': 'Concluído',

  'context.title': 'Contexto ao vivo',
  'context.active': 'Ativo',
  'context.reset': 'Reiniciar',
  'context.open': 'Abrir',
  'context.minimize': 'Minimizar',
  'context.listeningDesc':
    'Ouvindo a transcrição ao vivo para captar tema, papéis e termos-chave automaticamente.',
  'context.idleDesc':
    'Ative Tela ou Microfone. Este painel resumirá o tema e os termos-chave ao vivo.',
  'context.gathering':
    'Reunindo contexto da conversa ao vivo para manter coerência nos termos…',
  'context.keyTerms': 'Termos-chave',
  'context.onePhrase': '1 frase',
  'context.manyPhrases': '{count} frases',

  'practice.title': 'Modo Prática',
  'practice.subtitle':
    'Pratique interpretação ao vivo com um agente de voz IA que guia você, ouve e dá feedback no final.',
  'practice.tabCoach': 'Agente IA',
  'practice.tabVocab': 'Vocabulário ({count})',
  'practice.tabVideos': 'Vídeos YouTube ({count})',
  'practice.availableLanguages': 'Idiomas disponíveis',
  'practice.direction': 'Direção',
  'practice.alternating': 'Alternado',
  'practice.level': 'Nível',
  'practice.levelBasic': 'Básico',
  'practice.levelMedium': 'Médio',
  'practice.levelAdvanced': 'Avançado',
  'practice.agentVoice': 'Voz do agente',
  'practice.whatScenario': 'Qual cenário você quer praticar?',
  'practice.scenarioPlaceholder':
    'Digite ou dite o cenário (ex. consulta odontológica, fraude bancária, reunião escolar…)',
  'practice.dictate': 'Ditar',
  'practice.voiceAskHint':
    'Se iniciar sem digitar um tema, o agente perguntará por voz qual cenário você deseja praticar.',
  'practice.startVoice': 'Iniciar prática por voz',
  'practice.presetHeading': 'Cenários rápidos',
  'practice.hidePresets': 'Ocultar cenários',
  'practice.showPresets': 'Mostrar cenários ({count})',
  'practice.allCategories': 'Todos',
  'practice.preparingFeedback': 'Preparando seu feedback final…',
  'practice.preparingFeedbackDesc':
    'Revisando precisão, terminologia e oportunidades de melhoria da sua sessão.',
  'practice.finalFeedback': 'Feedback final',
  'practice.summaryTitle': 'Resumo da sua interpretação',
  'practice.repeatScenario': 'Repetir cenário',
  'practice.newPractice': 'Nova prática',
  'practice.briefEval': 'Avaliação breve',
  'practice.strengths': 'O que você fez bem',
  'practice.strengthsEmpty':
    'Complete pelo menos 2 turnos de voz para receber observações detalhadas.',
  'practice.improvements': 'Ajustes recomendados',
  'practice.yourPhrase': 'Sua frase',
  'practice.betterOption': 'Opção mais precisa',
  'practice.usefulTerms': 'Termos úteis desta sessão',
  'practice.saved': 'Salva',
  'practice.saveToVocab': 'Salvar no vocabulário',
  'practice.sessionTranscript': 'Transcrição da sessão ({count} intervenções)',
  'practice.aiAgent': 'Agente IA',
  'practice.you': 'Você',
  'practice.yourInterpretation': 'Sua interpretação',
  'practice.connectingAgent': 'Conectando ao agente de voz…',
  'practice.agentSpeaking': 'Agente falando…',
  'practice.micMuted': 'Microfone silenciado',
  'practice.yourTurn': 'Sua vez · Ouvindo sua interpretação',
  'practice.agentStarting': 'O agente está iniciando o cenário…',
  'practice.agentStartingDesc':
    'Ouça a primeira frase e interprete-a em voz alta. O agente dará um feedback breve e passará para a próxima parte.',
  'practice.micLevel': 'Nível mic',
  'practice.autoPauseYes': 'Auto-pausa mic: Sim',
  'practice.handsFree': 'Mãos livres (fones)',
  'practice.speakNow': 'Falar agora',
  'practice.unmuteMic': 'Ativar microfone',
  'practice.muteMic': 'Silenciar mic',
  'practice.repeat': 'Repetir',
  'practice.nextPhrase': 'Próxima frase',
  'practice.finishAndFeedback': 'Terminar e ver feedback',
  'practice.voiceLabel': 'Voz {voice}',
  'practice.responsesCount': '{done}/{total} respostas',

  'reports.title': 'Relatórios de uso',
  'reports.subtitle': 'Tempo de uso, escuta da tela, microfone e palavras traduzidas.',
  'reports.recordingLive': 'Registrando ao vivo',
  'reports.daily': 'Diário',
  'reports.weekly': 'Semanal',
  'reports.monthly': 'Mensal',
  'reports.exportCsv': 'Exportar CSV',
  'reports.reset': 'Reiniciar',
  'reports.goToTranslator': 'Ir ao tradutor',
  'reports.detectedLanguages': 'Idiomas detectados',
  'reports.wordsByLanguage': 'Volume de palavras captadas por idioma',
  'reports.dailyLog': 'Registro diário',

  'glossary.title': 'Glossário compartilhado',
  'glossary.testTitle': 'Testar regras do glossário e registro formal',
  'glossary.testButton': 'Testar frase',
};

const IT_MESSAGES: Record<I18nKey, string> = {
  'nav.translator': 'Traduttore',
  'nav.glossary': 'Glossario',
  'nav.practice': 'Modalità Pratica',
  'nav.reports': 'Report',
  'nav.accounts': 'Account',
  'nav.logout': 'Esci',
  'nav.logoutTitle': 'Disconnetti',
  'nav.adminRole': 'Amministratore',
  'nav.userRole': 'Utente',
  'nav.themeTitle': 'Tema attuale: {theme} (altri temi in Impostazioni)',

  'login.privateAccess': 'Accesso privato per account',
  'login.bootstrapTitle': 'Attivazione iniziale account',
  'login.verifyingAccess': 'Verifica accesso…',
  'login.username': 'Nome utente',
  'login.usernamePlaceholder': 'Es. Lucas',
  'login.password': 'Password',
  'login.passwordPlaceholder': 'Inserisci la password',
  'login.signIn': 'Accedi',
  'login.verifying': 'Accesso in corso…',
  'login.adminManagedNote': "Gli account e i permessi sono gestiti esclusivamente dall'amministratore.",
  'login.missingCredentials': 'Inserisci nome utente e password.',
  'login.invalidCredentials': 'Nome utente o password errati.',
  'login.connectionError': 'Impossibile connettersi al server. Riprova.',
  'login.appLanguage': "Lingua dell'applicazione",
  'login.sessionReplaced':
    'La tua sessione è stata chiusa perché questo account ha effettuato l’accesso da un altro dispositivo. È consentita una sola sessione attiva alla volta.',

  'audio.screen': 'Schermo',
  'audio.screenActive': 'Schermo attivo',
  'audio.mic': 'Microfono',
  'audio.micActive': 'Microfono attivo',
  'audio.connecting': 'Connessione…',
  'audio.stop': 'Ferma',
  'audio.dualLanguage': 'Doppia lingua',
  'audio.dualLanguageTitle': 'Doppia colonna · Doppia lingua (una lingua per colonna)',
  'audio.origTrans': 'Originale / Trad.',
  'audio.origTransTitle': 'Originale (entrambe le lingue) in una colonna e Traduzione nell’altra',
  'audio.availableLanguages': 'Lingue disponibili',
  'audio.clearTranscript': 'Pulisci trascrizione corrente',
  'audio.settings': 'Impostazioni',
  'audio.openSettings': 'Apri impostazioni',
  'audio.screenErrorPrefix': 'Audio schermo: ',
  'audio.micErrorPrefix': 'Microfono: ',

  'transcript.original': 'Originale',
  'transcript.translation': 'Traduzione',
  'transcript.autoSubtitle': 'Automatica ({pair})',
  'transcript.andLangs': '{a} e {b} ({pair})',
  'transcript.swapSide': 'Inverti lato',
  'transcript.swapOrigTransTitle': 'Inverti lato delle colonne (Originale ↔ Traduzione)',
  'transcript.swapDualTitle': 'Inverti lato delle colonne ({pair})',
  'transcript.translateAll': 'Traduci tutto',
  'transcript.translating': 'Traduzione…',
  'transcript.processing': 'Elaborazione…',
  'transcript.processingTranslation': 'Elaborazione traduzione…',
  'transcript.listening': 'In ascolto…',
  'transcript.copy': 'Copia',
  'transcript.copied': 'Copiato',
  'transcript.top': 'Su',
  'transcript.bottom': 'Giù',
  'transcript.backToTop': 'Torna su (live)',
  'transcript.live': 'Live',
  'transcript.emptyListeningTitle': 'In ascolto in tempo reale',
  'transcript.emptyIdleTitle': 'Traduci schermo e microfono in parallelo',
  'transcript.emptyOrigTransDesc':
    'Modalità Originale / Traduzione attiva ({pair}). La colonna Originale mostra entrambe le lingue con linee divisorie al cambio di voce o lingua, e la traduzione accanto.',
  'transcript.emptyDualListeningDesc':
    'In ascolto {pair} in modalità Doppia colonna · Doppia lingua. La metà superiore resta nitida per una lettura rapida.',
  'transcript.emptyDualIdleDesc':
    'Attiva audio dello schermo, microfono o entrambi contemporaneamente in {pair}. Regola dimensione testo, sfocatura e formato in Impostazioni.',
  'transcript.startScreen': 'Ascolta schermo',
  'transcript.startMic': 'Ascolta microfono',
  'transcript.shareAudioHint':
    'Quando condividi schermo o scheda, seleziona «Condividi audio» nella finestra del browser.',

  'settings.title': 'Impostazioni del traduttore',
  'settings.subtitle': 'Lingua app, coppie, motori, audio, lettura e tema visivo',
  'settings.close': 'Chiudi impostazioni',
  'settings.sectionAppLanguage': "Lingua dell'applicazione",
  'settings.appLanguageDesc':
    'Cambia la lingua dei menu, dei pulsanti e la lingua in cui il coach IA fornisce il feedback.',
  'settings.sectionLanguages': 'Lingue disponibili',
  'settings.availableLanguages': 'Lingue disponibili',
  'settings.direction': 'Direzione di traduzione',
  'settings.columnMode': 'Modalità colonne',
  'settings.dualColumnTitle': 'Doppia colonna · Doppia lingua',
  'settings.dualColumnDesc': '{a} in una colonna e {b} nell’altra.',
  'settings.origTransTitle': 'Originale ({pair}) · Traduzione',
  'settings.origTransDesc':
    'Originale misto in una colonna con linee al cambio di voce o lingua, e traduzione accanto.',
  'settings.origTransAdminControlled': 'Originale / Trad. gestito dall’admin',
  'settings.columnOrder': 'Ordine colonne',
  'settings.current': 'Attuale: {value}',
  'settings.invertColumns': 'Inverti colonne',
  'settings.activeEngines': 'Motori attivi',
  'settings.syncedAllUsers': 'Sincronizzato per tutti gli utenti',
  'settings.translationEngine': 'Motore di traduzione',
  'settings.translationEngineAdminDesc':
    'Cambiando questo motore, si applica automaticamente a tutti gli account.',
  'settings.translationEngineUserDesc':
    'Scegli tra risposta istantanea o massima precisione contestuale.',
  'settings.transcriptionEngine': 'Motore di trascrizione',
  'settings.transcriptionEngineUserDesc':
    'Controlla come la voce di Schermo e Microfono viene convertita in testo.',
  'settings.adminControlled': 'Gestito dall’admin',
  'settings.audioAndSources': 'Audio e sorgenti',
  'settings.defaultMic': 'Microfono predefinito',
  'settings.systemDefaultMic': 'Microfono predefinito di sistema',
  'settings.stopMicToChange': 'Ferma il microfono attivo per cambiare dispositivo.',
  'settings.filterBySource': 'Filtra trascrizione per sorgente',
  'settings.all': 'Tutte',
  'settings.readingAndContext': 'Lettura e contesto live',
  'settings.readingFormat': 'Formato di lettura',
  'settings.readingFormatDesc': 'Testo continuo o separato a blocchi.',
  'settings.continuous': 'Continuo',
  'settings.blocks': 'Blocchi',
  'settings.fontSize': 'Dimensione testo',
  'settings.fontSizeDesc': 'Scala il testo tradotto senza alterare la struttura.',
  'settings.focusBlur': 'Sfocatura cronologia',
  'settings.focusBlurDesc': 'Attenua le righe precedenti mantenendo nitida la zona di lettura.',
  'settings.liveContext': 'Contesto live',
  'settings.liveContextDesc': 'Usa la conversazione attiva e mostra la barra inferiore del contesto.',
  'settings.yes': 'Sì',
  'settings.no': 'No',
  'settings.visualTheme': 'Tema visivo',
  'settings.visualThemeDesc': "Personalizza i colori dell'interfaccia.",
  'settings.done': 'Fatto',

  'context.title': 'Contesto live',
  'context.active': 'Attivo',
  'context.reset': 'Azzera',
  'context.open': 'Apri',
  'context.minimize': 'Riduci',
  'context.listeningDesc':
    'In ascolto della trascrizione live per rilevare argomento, ruoli e termini chiave.',
  'context.idleDesc':
    'Attiva Schermo o Microfono. Questo pannello riassumerà argomento e termini chiave dal vivo.',
  'context.gathering':
    'Raccolta del contesto della conversazione per mantenere coerenza terminologica…',
  'context.keyTerms': 'Termini chiave',
  'context.onePhrase': '1 frase',
  'context.manyPhrases': '{count} frasi',

  'practice.title': 'Modalità Pratica',
  'practice.subtitle':
    'Esercitati nell’interpretazione dal vivo con un coach vocale IA che ti guida, ti ascolta e ti dà feedback alla fine.',
  'practice.tabCoach': 'Coach IA',
  'practice.tabVocab': 'Vocabolario ({count})',
  'practice.tabVideos': 'Video YouTube ({count})',
  'practice.availableLanguages': 'Lingue disponibili',
  'practice.direction': 'Direzione',
  'practice.alternating': 'Alternato',
  'practice.level': 'Livello',
  'practice.levelBasic': 'Base',
  'practice.levelMedium': 'Intermedio',
  'practice.levelAdvanced': 'Avanzato',
  'practice.agentVoice': 'Voce del coach',
  'practice.whatScenario': 'Quale scenario vuoi praticare?',
  'practice.scenarioPlaceholder':
    'Scrivi o detta lo scenario (es. visita dentistica, frode bancaria, colloquio scolastico…)',
  'practice.dictate': 'Detta',
  'practice.voiceAskHint':
    'Se inizi senza scrivere un tema, il coach ti chiederà a voce quale scenario vuoi praticare.',
  'practice.startVoice': 'Inizia pratica vocale',
  'practice.presetHeading': 'Scenari rapidi',
  'practice.hidePresets': 'Nascondi scenari',
  'practice.showPresets': 'Mostra scenari ({count})',
  'practice.allCategories': 'Tutti',
  'practice.preparingFeedback': 'Preparazione del feedback finale…',
  'practice.preparingFeedbackDesc':
    'Analisi di precisione, terminologia e margini di miglioramento della tua sessione.',
  'practice.finalFeedback': 'Feedback finale',
  'practice.summaryTitle': 'Riepilogo della tua interpretazione',
  'practice.repeatScenario': 'Ripeti scenario',
  'practice.newPractice': 'Nuova pratica',
  'practice.briefEval': 'Valutazione breve',
  'practice.strengths': 'Cosa hai fatto bene',
  'practice.strengthsEmpty':
    'Completa almeno 2 turni vocali per ricevere osservazioni dettagliate.',
  'practice.improvements': 'Miglioramenti consigliati',
  'practice.yourPhrase': 'La tua frase',
  'practice.betterOption': 'Opzione più precisa',
  'practice.usefulTerms': 'Termini utili di questa sessione',
  'practice.saved': 'Salvato',
  'practice.saveToVocab': 'Salva nel vocabolario',
  'practice.sessionTranscript': 'Trascrizione sessione ({count} interventi)',
  'practice.aiAgent': 'Coach IA',
  'practice.you': 'Tu',
  'practice.yourInterpretation': 'La tua interpretazione',
  'practice.connectingAgent': 'Connessione al coach vocale…',
  'practice.agentSpeaking': 'Coach in parola…',
  'practice.micMuted': 'Microfono disattivato',
  'practice.yourTurn': 'Tocca a te · Ascolto la tua interpretazione',
  'practice.agentStarting': 'Il coach sta avviando lo scenario…',
  'practice.agentStartingDesc':
    'Ascolta la prima frase e interpretala ad alta voce. Il coach darà un breve feedback e passerà alla frase successiva.',
  'practice.micLevel': 'Livello mic',
  'practice.autoPauseYes': 'Auto-pausa mic: Sì',
  'practice.handsFree': 'Vivavoce (cuffie)',
  'practice.speakNow': 'Parla ora',
  'practice.unmuteMic': 'Attiva microfono',
  'practice.muteMic': 'Silenzia mic',
  'practice.repeat': 'Ripeti',
  'practice.nextPhrase': 'Prossima frase',
  'practice.finishAndFeedback': 'Termina e vedi feedback',
  'practice.voiceLabel': 'Voce {voice}',
  'practice.responsesCount': '{done}/{total} risposte',

  'reports.title': 'Report di utilizzo',
  'reports.subtitle': 'Tempo nell’app, ascolto schermo, microfono e parole tradotte.',
  'reports.recordingLive': 'Registrazione live',
  'reports.daily': 'Giornaliero',
  'reports.weekly': 'Settimanale',
  'reports.monthly': 'Mensile',
  'reports.exportCsv': 'Esporta CSV',
  'reports.reset': 'Azzera',
  'reports.goToTranslator': 'Vai al traduttore',
  'reports.detectedLanguages': 'Lingue rilevate',
  'reports.wordsByLanguage': 'Volume di parole rilevate per lingua',
  'reports.dailyLog': 'Registro giornaliero',

  'glossary.title': 'Glossario condiviso',
  'glossary.testTitle': 'Verifica regole del glossario e registro formale',
  'glossary.testButton': 'Prova frase',
};

const DICTIONARIES: Record<AppLocale, Record<I18nKey, string>> = {
  es: ES_MESSAGES,
  en: EN_MESSAGES,
  pt: PT_MESSAGES,
  it: IT_MESSAGES,
};

interface I18nContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  t: (key: I18nKey, vars?: Record<string, string | number>) => string;
  langName: (lang: DetectedLanguage) => string;
  pairLabel: (pair: LanguagePair) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => loadAppLocale());

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    saveAppLocale(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const t = useCallback(
    (key: I18nKey, vars?: Record<string, string | number>) => {
      const dict = DICTIONARIES[locale] ?? ES_MESSAGES;
      let text = dict[key] ?? ES_MESSAGES[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [locale]
  );

  const langName = useCallback(
    (lang: DetectedLanguage) => getLocalizedLangName(lang, locale),
    [locale]
  );

  const pairLabel = useCallback(
    (pair: LanguagePair) => getLocalizedPairLabel(pair, locale),
    [locale]
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, t, langName, pairLabel }),
    [locale, setLocale, t, langName, pairLabel]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
