import type { TranscriptionEngine, TranslationEngine } from '../types';

export type CreditTier = 'zero' | 'low' | 'medium' | 'high';

export interface EngineSpec<TId extends string> {
  id: TId;
  label: string;
  badge: string;
  creditTier: CreditTier;
  creditBadge: string;
  /** Detailed cost / token usage per word or per minute of audio */
  creditsPerWord: string;
  /** Estimated words per phrase and volume before hitting free-tier quota */
  capacityBeforeLimit: string;
  /** Measured / typical real-world latency */
  speed: string;
  speedRating: 'Ultra rápido' | 'Muy rápido' | 'Rápido' | 'Moderado';
  /** Research-backed accuracy score (COMET/BLEU for translation, WER for ASR) */
  accuracyScore: string;
  accuracyDetails: string;
  bestFor: string;
  notes: string;
  requiresKrisp?: boolean;
}

export const TRANSLATION_ENGINE_SPECS: ReadonlyArray<EngineSpec<TranslationEngine>> = [
  {
    id: 'google-translate',
    label: 'Google Translate Express',
    badge: 'Recomendado · 0 créditos Gemini',
    creditTier: 'zero',
    creditBadge: '0 créditos Gemini',
    creditsPerWord:
      '0 tokens / 0 créditos de tu cuota de Gemini API. No consume nada de tu límite diario ni por minuto de Gemini.',
    capacityBeforeLimit:
      'Sin tope de créditos Gemini. Puedes traducir frases largas (hasta ~400–600 palabras por segmento) y miles de frases al día sin disparar avisos de «créditos agotados».',
    speed: '~50 – 120 ms (el más veloz)',
    speedRating: 'Ultra rápido',
    accuracyScore: '~88 – 92% (BLEU muy alto en EN↔ES)',
    accuracyDetails:
      'Muy fiable y consistente frase por frase en inglés, español y portugués; respeta tu glosario aprobado y la regla formal de «usted». En modismos muy complejos o metáforas largas puede sonar un poco más literal que Gemini.',
    bestFor:
      'Uso diario continuo sin límites de créditos Gemini, máxima velocidad de subtítulos y estabilidad.',
    notes:
      'Es el motor ideal para evitar mensajes de créditos agotados porque no toca la cuota de Gemini.',
  },
  {
    id: 'google-gtx',
    label: 'Google Translate Clásico',
    badge: '0 créditos Gemini · Por bloque',
    creditTier: 'zero',
    creditBadge: '0 créditos Gemini',
    creditsPerWord:
      '0 tokens / 0 créditos de Gemini API. Usa el motor neuronal clásico de Google por segmentos completos.',
    capacityBeforeLimit:
      'Sin tope de créditos Gemini. Soporta párrafos completos (~400–600 palabras por bloque) durante todo el día.',
    speed: '~120 – 250 ms',
    speedRating: 'Muy rápido',
    accuracyScore: '~88 – 92% (similar a Express)',
    accuracyDetails:
      'Misma base neuronal NMT de Google Translate que Express, con segmentación de oraciones completas. Excelente fidelidad literal en consultas médicas, llamadas de soporte y entrevistas estándar.',
    bestFor: 'Alternativa sin créditos Gemini cuando prefieres traducción por oración completa.',
    notes: 'Si Express tuviera alguna pausa temporal, ambos se respaldan mutuamente automáticamente.',
  },
  {
    id: 'gemini-lite',
    label: 'Google Gemini Flash Lite',
    badge: 'Equilibrado · IA + bajo consumo',
    creditTier: 'low',
    creditBadge: 'Consumo bajo',
    creditsPerWord:
      '~1.33 tokens por palabra de entrada + ~1.33 tokens por palabra traducida + ~140 tokens fijos de instrucciones/glosario. Una frase de 15 palabras consume ~180–220 tokens totales (~$0.0001 USD en plan pago).',
    capacityBeforeLimit:
      'Vista previa en vivo gratis (0 créditos) y solo 1 llamada Gemini por frase terminada. En plan gratis: ~10–15 frases/min (RPM) y ~1,000–1,500 frases/día (~15,000–22,000 palabras/día). Una sola frase puede tener cientos de palabras sin problema (ventana de 1M tokens ≈ 750,000 palabras).',
    speed: '~350 – 700 ms (con vista previa instantánea)',
    speedRating: 'Rápido',
    accuracyScore: '~92 – 95% (COMET muy alto)',
    accuracyDetails:
      'Supera a traductores clásicos en comprensión de contexto, pronombres, homófonos de voz y terminología técnica/médica. Aplica de forma nativa el trato formal «usted» y tu glosario.',
    bestFor:
      'Mejor equilibrio si quieres traducción inteligente con contexto y glosario gastando muy pocos créditos.',
    notes:
      'Optimizado en Pro Terp: mientras hablas usa vista previa sin créditos y solo llama a Gemini 1 vez al cerrar cada frase.',
  },
  {
    id: 'gemini-flash',
    label: 'Google Gemini 4 Flash',
    badge: 'Máxima precisión · Mayor consumo',
    creditTier: 'high',
    creditBadge: 'Consumo moderado / alto',
    creditsPerWord:
      '~1.33 tokens por palabra de entrada + ~1.33 de salida + tokens de razonamiento ligero (~250–400 tokens por frase de 15 palabras). En plan pago cuesta más por millón de tokens que Flash Lite.',
    capacityBeforeLimit:
      'En plan gratuito tiene un límite por minuto (RPM) más estricto (~5–10 frases/min) y ~250–1,500 frases/día según el proyecto (~4,000–20,000 palabras/día). Si se llena la cuota, Pro Terp respalda automáticamente con Google Express.',
    speed: '~700 – 1,500 ms (con vista previa instantánea)',
    speedRating: 'Moderado',
    accuracyScore: '~95 – 97% (COMET tope de gama)',
    accuracyDetails:
      'Máxima naturalidad y precisión semántica en inglés↔español y portugués↔español: capta matices legales, médicos, tonos formales «usted» y frases ambiguas mejor que cualquier NMT tradicional.',
    bestFor:
      'Llamadas médicas o legales de alta complejidad donde prima la exactitud contextual (recomendable con clave de facturación activa).',
    notes:
      'Consume más cuota que Flash Lite. Si estás en el plan gratuito de Gemini, úsalo solo cuando realmente necesites máxima precisión.',
  },
  {
    id: 'mymemory',
    label: 'MyMemory Neural',
    badge: '0 créditos Gemini · Cuota propia',
    creditTier: 'zero',
    creditBadge: '0 créditos Gemini (tope diario)',
    creditsPerWord:
      '0 créditos de Gemini API. Usa su propia cuota pública gratuita de ~5,000 caracteres/día (~800–1,000 palabras diarias sin registro).',
    capacityBeforeLimit:
      'Divide automáticamente frases de más de ~430 caracteres (~70 palabras). Al llegar a ~800–1,000 palabras al día cambia automáticamente a Google Express.',
    speed: '~300 – 900 ms',
    speedRating: 'Moderado',
    accuracyScore: '~75 – 86% (variable según coincidencia)',
    accuracyDetails:
      'Combina memoria de traducciones humanas (UE/ONU) con motor automático. Muy bueno cuando encuentra frases exactas guardadas, pero más irregular en conversación médica espontánea.',
    bestFor: 'Respaldo alternativo puntual sin consumir Gemini.',
    notes: 'Para trabajo diario profesional, Google Translate Express o Gemini Flash Lite son más estables.',
  },
  {
    id: 'krisp',
    label: 'Krisp Voice',
    badge: 'Requiere API de Krisp',
    creditTier: 'zero',
    creditBadge: 'Cuota externa Krisp',
    creditsPerWord:
      '0 créditos de Gemini API; usa tu cuenta y créditos independientes de Krisp (requiere KRISP_API_KEY).',
    capacityBeforeLimit: 'Depende del plan configurado en tu cuenta de Krisp.',
    speed: '~150 – 350 ms',
    speedRating: 'Muy rápido',
    accuracyScore: '~90 – 93%',
    accuracyDetails:
      'Diseñado para audio de llamadas con cancelación de ruido integrada. Si no hay clave configurada, respalda con Google Express.',
    bestFor: 'Equipos que ya cuentan con licencia API de Krisp.',
    notes: 'Solo aparece activo cuando se configura KRISP_API_KEY en el servidor.',
    requiresKrisp: true,
  },
];

export const TRANSCRIPTION_ENGINE_SPECS: ReadonlyArray<EngineSpec<TranscriptionEngine>> = [
  {
    id: 'gemini-live-asr',
    label: 'Google Gemini Live Transcribe',
    badge: 'Recomendado · Subtítulos continuos sin saturar RPM',
    creditTier: 'low',
    creditBadge: 'Consumo bajo (1 sesión)',
    creditsPerWord:
      'Usa 1 sola conexión continua en streaming (~25–32 tokens de audio por segundo ≈ 1,500–1,900 tokens por minuto hablado). NO dispara 15–20 llamadas HTTP por minuto.',
    capacityBeforeLimit:
      'El mejor para sesiones largas de subtítulos (pantalla + micrófono) sin ver avisos de «créditos agotados» por límite de llamadas por minuto (RPM). Soporta ~30–60+ minutos continuos al día en plan gratis.',
    speed: '~250 – 600 ms (palabra por palabra)',
    speedRating: 'Ultra rápido',
    accuracyScore: '~92 – 95% (WER ~4 – 7%)',
    accuracyDetails:
      'Excelente reconocimiento bilingüe en vivo para pantalla y micrófono con puntuación fluida. En fechas y secuencias largas de dígitos es bueno, aunque ligeramente por debajo de Audio Precisión.',
    bestFor:
      'Evitar errores de créditos agotados manteniendo subtítulos rápidos y continuos tanto en Pantalla como en Micrófono.',
    notes:
      'Si estabas viendo muchos avisos de «créditos agotados», cambiar a este motor suele resolver el problema de inmediato.',
  },
  {
    id: 'browser-speech',
    label: 'Chrome Speech (Navegador)',
    badge: '0 créditos Gemini en Micrófono',
    creditTier: 'zero',
    creditBadge: '0 créditos en Mic',
    creditsPerWord:
      '0 tokens / 0 créditos de Gemini en el Micrófono (procesado por Chrome). Para audio de Pantalla usa Gemini Live Transcribe (1 sesión continua, consumo bajo).',
    capacityBeforeLimit:
      'Ilimitado en micrófono sin tocar tu cuota Gemini. Ideal si solo capturas micrófono o quieres reducir a la mitad el consumo cuando usas pantalla + micrófono.',
    speed: '~200 – 500 ms (en Chrome)',
    speedRating: 'Muy rápido',
    accuracyScore: '~80 – 88% (WER ~10 – 20% con ruido)',
    accuracyDetails:
      'Funciona bien en ambiente silencioso y con pronunciación clara (es el mismo motor rápido de dictado de Chrome). Baja su precisión con ruido de fondo, acentos marcados o fechas rápidas con varios números.',
    bestFor:
      'Ahorro máximo de créditos Gemini en el micrófono o cuando la cuota de Gemini del día está casi llena.',
    notes: 'Requiere Chrome o Edge. Chrome no permite capturar audio de pantalla por esta API, por eso Pantalla usa Live automáticamente.',
  },
  {
    id: 'gemini-precision-asr',
    label: 'Google Gemini Audio Precisión',
    badge: 'Mejor en fechas y números · Alto RPM',
    creditTier: 'high',
    creditBadge: 'Consumo alto (RPM)',
    creditsPerWord:
      'Envía cada pausa de voz como una petición independiente (~32 tokens/seg de audio + ~90 tokens de instrucción de dígitos). Una frase de 10 s (~25 palabras) gasta ~410 tokens y 1 llamada RPM.',
    capacityBeforeLimit:
      'En plan gratuito de Gemini el límite estricto es de ~5–15 llamadas por minuto (RPM). En una llamada fluida puede alcanzar el tope tras 2–4 minutos (cada bloque agrupa hasta 14 s ≈ 30–40 palabras). Ahora si alcanza el tope, cambia automáticamente a Live Transcribe para no cortar los subtítulos.',
    speed: '~1,200 – 2,500 ms (espera la pausa de la frase)',
    speedRating: 'Moderado',
    accuracyScore: '~95 – 97% (WER ~2.5 – 5%)',
    accuracyDetails:
      'La mayor precisión del sistema en fechas de nacimiento (ej. 21/05/2003), números de teléfono, pólizas, dosis médicas y acentos difíciles porque analiza la oración completa antes de escribirla.',
    bestFor:
      'Llamadas donde cada dígito y fecha es crítico, especialmente si activas una clave API con facturación (plan pago).',
    notes:
      'Este motor era la causa principal de los avisos frecuentes de «créditos agotados» en el plan gratuito porque envía múltiples llamadas separadas por minuto.',
  },
  {
    id: 'gemini-live-translate',
    label: 'Google Gemini Live Directo',
    badge: 'Voz a traducción en 1 paso',
    creditTier: 'medium',
    creditBadge: 'Consumo moderado / alto',
    creditsPerWord:
      'Sesión bidireccional nativa que procesa audio de entrada (~32 tokens/seg) y genera respuesta traducida de audio+texto en Gemini. Consume más tokens totales que Live Transcribe + Google Translate.',
    capacityBeforeLimit:
      'Consumo moderado-alto por minuto continuo; ideal para llamadas puntuales cortas. En sesiones largas de varias horas en plan gratuito puede agotar la cuota diaria antes que Live Transcribe.',
    speed: '~400 – 900 ms',
    speedRating: 'Rápido',
    accuracyScore: '~91 – 94%',
    accuracyDetails:
      'Traducción directa muy natural en un solo paso sin intermediarios, especialmente en conversaciones donde un canal habla un solo idioma predominante.',
    bestFor: 'Interpretación directa cuando un canal habla consistentemente en un mismo idioma.',
    notes:
      'Gasta más tokens que combinar Gemini Live Transcribe + Google Translate Express.',
  },
];

export function getTranslationSpec(id: TranslationEngine): EngineSpec<TranslationEngine> {
  return (
    TRANSLATION_ENGINE_SPECS.find((s) => s.id === id) ?? TRANSLATION_ENGINE_SPECS[0]
  );
}

export function getTranscriptionSpec(id: TranscriptionEngine): EngineSpec<TranscriptionEngine> {
  return (
    TRANSCRIPTION_ENGINE_SPECS.find((s) => s.id === id) ?? TRANSCRIPTION_ENGINE_SPECS[0]
  );
}

export function evaluateCombinedCreditRisk(
  asr: TranscriptionEngine,
  translation: TranslationEngine
): {
  level: 'optimal' | 'balanced' | 'high';
  title: string;
  summary: string;
} {
  const asrSpec = getTranscriptionSpec(asr);
  const trSpec = getTranslationSpec(translation);

  if (asrSpec.creditTier === 'high' || trSpec.creditTier === 'high') {
    return {
      level: 'high',
      title: 'Consumo alto en plan gratuito',
      summary:
        'Esta combinación ofrece máxima precisión, pero puede activar avisos de «créditos agotados» más rápido en el plan gratuito de Gemini.',
    };
  }
  if (
    (asrSpec.creditTier === 'zero' || asrSpec.creditTier === 'low') &&
    trSpec.creditTier === 'zero'
  ) {
    return {
      level: 'optimal',
      title: 'Consumo mínimo (ideal anti-créditos agotados)',
      summary:
        'La traducción usa 0 créditos Gemini y la transcripción usa sesión continua/navegador sin saturar el límite por minuto.',
    };
  }
  return {
    level: 'balanced',
    title: 'Consumo equilibrado',
    summary:
      'Buen balance entre precisión inteligente y ahorro de cuota (vistas previas en vivo sin gastar créditos Gemini).',
  };
}
