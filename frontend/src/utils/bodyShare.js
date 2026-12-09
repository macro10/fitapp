// Body Weight Share (Bodyweight Exercise: % of body weight a move lifts, 10..100 in steps of 10).
// Captions give a familiar reference move; a step without one takes the nearest lower caption.
export const SHARE_MIN = 10;
export const SHARE_MAX = 100;
export const SHARE_STEP = 10;
export const SHARE_DEFAULT = 100;

const CAPTIONS = [
  [100, 'like pull-ups'],
  [90, 'like squats'],
  [70, 'like push-ups'],
  [50, 'like sit-ups'],
  [30, 'like leg raises'],
];

/** "like push-ups" for 70 and 80; '' below 30 or for a missing share. */
export function shareCaption(share) {
  const n = Number(share);
  if (!Number.isFinite(n)) return '';
  const hit = CAPTIONS.find(([at]) => n >= at);
  return hit ? hit[1] : '';
}
