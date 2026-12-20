import type { TranslationDictionary } from '../i18n/types'

export type CoachingCueId = keyof TranslationDictionary['cues']

export const CuePriority = {
  COUNTDOWN: 100,
  SAFETY_FRAME: 90,
  TRACKING: 80,
  CALIBRATION: 70,
  FORM_CORRECTION: 55,
  COMPLETION: 45,
  POSITIVE: 30,
  IDLE: 10,
} as const
export type CuePriority = (typeof CuePriority)[keyof typeof CuePriority]

export const EarconKind = {
  VALID_REP: 'valid',
  BELOW_PARALLEL: 'below_parallel',
  REJECTED_REP: 'rejected',
  TRACKING_PAUSE: 'pause',
  CALIBRATED: 'calibrated',
  COUNTDOWN_TICK: 'tick',
  SESSION_DONE: 'done',
} as const
export type EarconKind = (typeof EarconKind)[keyof typeof EarconKind]

export const PRECOMPUTED_AUDIO_IDS: readonly CoachingCueId[] = [
  'setup_move_back',
  'setup_move_closer',
  'setup_frame_full',
  'setup_lighting',
  'setup_ready',
  'calib_done',
  'cue_go_deeper',
  'cue_stand_tall',
  'cue_incomplete_ascent',
  'cue_slow_down',
  'cue_tracking_paused',
  'cue_second_person',
  'countdown_5',
  'countdown_4',
  'countdown_3',
  'countdown_2',
  'countdown_1',
  'session_complete',
  'situp_setup_side_view',
  'situp_calib_ready',
  'situp_calib_knees',
  'situp_calib_done',
  'cue_situp_higher',
  'cue_situp_no_bridge',
  'cue_situp_keep_feet_down',
  'cue_situp_control_momentum',
  'cue_situp_return_supine',
] as const
