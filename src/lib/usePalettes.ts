import { useMemo } from 'react';
import { useStore } from '../store';
import { mergePalettes, type Palette } from './palettes';

/** The three Mica palettes with the manager's adjustments applied; re-renders when they change. */
export function usePalettes(): Palette[] {
  const overrides = useStore((s) => s.paletteOverrides);
  return useMemo(() => mergePalettes(overrides), [overrides]);
}
