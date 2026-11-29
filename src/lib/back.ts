import type { PlateContent, PlateStyle, PrintMode } from './types';

/**
 * "2 mặt" with a back of its own: the back page shows the text typed in the "Mặt sau" boxes. A box left empty takes
 * the text of the front, so for a list of people the back can be "same name, other post" or one fixed word for everybody.
 */

export const emptyContent = (): PlateContent => ({ rank: '', name: '', role: '', single: '' });

/** The content of the back page: the back boxes where something is typed, the front text everywhere else. */
export function mergeBack(front: PlateContent, back: PlateContent): PlateContent {
  const pick = (b: string, f: string) => (b.trim() ? b : f);
  return { rank: pick(back.rank, front.rank), name: pick(back.name, front.name), role: pick(back.role, front.role), single: pick(back.single, front.single) };
}

/** True when the sheet has two sides with different text. Only the Mica "2 mặt" mode has a back page. */
export const hasOwnBack = (style: Pick<PlateStyle, 'type' | 'mode' | 'backSame'>, mode: PrintMode = style.type === 'mica' ? style.mode : 'single'): boolean =>
  mode === 'duplex' && !style.backSame;
