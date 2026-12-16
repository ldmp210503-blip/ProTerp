import type { ThemeMode } from '../types';

export interface ThemePresetDefinition {
  id: ThemeMode;
  name: string;
  subtitle: string;
  isDark: boolean;
  swatches: {
    canvas: string;
    surface: string;
    accent: string;
    secondary: string;
  };
}

export const THEME_PRESETS: ReadonlyArray<ThemePresetDefinition> = [
  {
    id: 'light',
    name: 'Claro',
    subtitle: 'Minimalista limpio y neutral',
    isDark: false,
    swatches: {
      canvas: '#FAFAFA',
      surface: '#FFFFFF',
      accent: '#1D4ED8',
      secondary: '#10B981',
    },
  },
  {
    id: 'dark',
    name: 'Oscuro',
    subtitle: 'Estudio oscuro profesional',
    isDark: true,
    swatches: {
      canvas: '#0B0D10',
      surface: '#13161B',
      accent: '#3B82F6',
      secondary: '#34D399',
    },
  },
  {
    id: 'spotify',
    name: 'Verde',
    subtitle: 'Carbón profundo y verde vibrante',
    isDark: true,
    swatches: {
      canvas: '#121212',
      surface: '#181818',
      accent: '#1DB954',
      secondary: '#1ED760',
    },
  },
  {
    id: 'rose',
    name: 'Rosado',
    subtitle: 'Rosa editorial suave y luminoso',
    isDark: false,
    swatches: {
      canvas: '#FFF5F8',
      surface: '#FFFFFF',
      accent: '#DB2777',
      secondary: '#F472B6',
    },
  },
  {
    id: 'gamer',
    name: 'Gamer',
    subtitle: 'Obsidiana neón cian y violeta',
    isDark: true,
    swatches: {
      canvas: '#090B14',
      surface: '#111526',
      accent: '#8B5CF6',
      secondary: '#00F5D4',
    },
  },
  {
    id: 'ocean',
    name: 'Océano',
    subtitle: 'Azul profundo nocturno y turquesa',
    isDark: true,
    swatches: {
      canvas: '#071320',
      surface: '#0D1E31',
      accent: '#0EA5E9',
      secondary: '#38BDF8',
    },
  },
  {
    id: 'sunset',
    name: 'Atardecer',
    subtitle: 'Crema cálido con acento ámbar',
    isDark: false,
    swatches: {
      canvas: '#FFFBF5',
      surface: '#FFFFFF',
      accent: '#EA580C',
      secondary: '#F59E0B',
    },
  },
];

export const VALID_THEME_IDS: ReadonlySet<string> = new Set(
  THEME_PRESETS.map((preset) => preset.id)
);

export function getThemeDefinition(theme: ThemeMode): ThemePresetDefinition {
  return THEME_PRESETS.find((preset) => preset.id === theme) ?? THEME_PRESETS[0];
}

export function isDarkTheme(theme: ThemeMode): boolean {
  return getThemeDefinition(theme).isDark;
}
