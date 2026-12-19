export const AVATAR_ACCENTS = ['charcoal', 'emerald', 'cobalt', 'amber', 'slate'] as const
export type AvatarAccent = (typeof AVATAR_ACCENTS)[number]

export const AGE_RANGE_OPTIONS = [
  '',
  'under_14',
  '14_17',
  '18_22',
  '23_29',
  '30_39',
  '40_plus',
] as const
export type AgeRangeOption = (typeof AGE_RANGE_OPTIONS)[number]

export const GENDER_OPTIONS = [
  '',
  'woman',
  'man',
  'non_binary',
  'transgender',
  'self_described',
  'prefer_not_to_say',
] as const
export type GenderOption = (typeof GENDER_OPTIONS)[number]

export const SPORT_INTEREST_PRESETS = [
  'athletics',
  'kabaddi',
  'football',
  'volleyball',
  'basketball',
  'badminton',
  'cricket',
  'kho_kho',
  'weightlifting',
  'martial_arts',
] as const
export type SportInterestPreset = (typeof SPORT_INTEREST_PRESETS)[number]

export interface AthleteProfile {
  readonly id: 'athlete_profile'
  readonly displayName: string
  readonly avatarAccent: AvatarAccent
  readonly ageRange: AgeRangeOption
  readonly genderOption: GenderOption
  readonly genderSelfDescription: string
  readonly location: string
  readonly sportInterests: readonly string[]
  readonly athleticGoals: string
  readonly createdAtIso: string
  readonly updatedAtIso: string
}

export interface AthleteProfileDraftInput {
  displayName?: string
  avatarAccent?: AvatarAccent
  ageRange?: AgeRangeOption
  genderOption?: GenderOption
  genderSelfDescription?: string
  location?: string
  sportInterests?: readonly string[]
  athleticGoals?: string
}

export type AthleteProfileValidationResult =
  | { readonly ok: true; readonly profile: AthleteProfile }
  | { readonly ok: false; readonly error: 'DISPLAY_NAME_REQUIRED' }

export const PROFILE_LIMITS = {
  displayNameMax: 48,
  locationMax: 64,
  genderSelfDescMax: 48,
  athleticGoalsMax: 180,
  sportInterestMaxLen: 32,
  sportInterestsMaxCount: 10,
} as const

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen)
}

function normalizeAvatarAccent(value: unknown): AvatarAccent {
  return typeof value === 'string' && (AVATAR_ACCENTS as readonly string[]).includes(value)
    ? (value as AvatarAccent)
    : 'charcoal'
}

function normalizeAgeRange(value: unknown): AgeRangeOption {
  return typeof value === 'string' && (AGE_RANGE_OPTIONS as readonly string[]).includes(value)
    ? (value as AgeRangeOption)
    : ''
}

function normalizeGenderOption(value: unknown): GenderOption {
  return typeof value === 'string' && (GENDER_OPTIONS as readonly string[]).includes(value)
    ? (value as GenderOption)
    : ''
}

function normalizeSportInterests(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    const cleaned = clampText(item, PROFILE_LIMITS.sportInterestMaxLen)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
    if (out.length >= PROFILE_LIMITS.sportInterestsMaxCount) break
  }
  return out
}

export function createDefaultAthleteProfile(
  displayName = '',
  nowIso = new Date().toISOString(),
): AthleteProfile {
  return {
    id: 'athlete_profile',
    displayName: clampText(displayName, PROFILE_LIMITS.displayNameMax),
    avatarAccent: 'charcoal',
    ageRange: '',
    genderOption: '',
    genderSelfDescription: '',
    location: '',
    sportInterests: [],
    athleticGoals: '',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  }
}

export function normalizeStoredProfile(
  raw: unknown,
  fallbackNowIso = new Date().toISOString(),
): AthleteProfile | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const displayName = clampText(record.displayName, PROFILE_LIMITS.displayNameMax)
  if (!displayName) return null

  const genderOption = normalizeGenderOption(record.genderOption)
  const genderSelfDescription =
    genderOption === 'self_described'
      ? clampText(record.genderSelfDescription, PROFILE_LIMITS.genderSelfDescMax)
      : ''

  const createdAtIso =
    typeof record.createdAtIso === 'string' && record.createdAtIso.trim().length > 0
      ? record.createdAtIso
      : fallbackNowIso
  const updatedAtIso =
    typeof record.updatedAtIso === 'string' && record.updatedAtIso.trim().length > 0
      ? record.updatedAtIso
      : createdAtIso

  return {
    id: 'athlete_profile',
    displayName,
    avatarAccent: normalizeAvatarAccent(record.avatarAccent),
    ageRange: normalizeAgeRange(record.ageRange),
    genderOption,
    genderSelfDescription,
    location: clampText(record.location, PROFILE_LIMITS.locationMax),
    sportInterests: normalizeSportInterests(record.sportInterests),
    athleticGoals: clampText(record.athleticGoals, PROFILE_LIMITS.athleticGoalsMax),
    createdAtIso,
    updatedAtIso,
  }
}

export function sanitizeAthleteProfileInput(
  input: AthleteProfileDraftInput,
  existing?: AthleteProfile | null,
  nowIso = new Date().toISOString(),
): AthleteProfileValidationResult {
  const displayName = clampText(input.displayName, PROFILE_LIMITS.displayNameMax)
  if (!displayName) {
    return { ok: false, error: 'DISPLAY_NAME_REQUIRED' }
  }

  const genderOption = normalizeGenderOption(input.genderOption)
  const genderSelfDescription =
    genderOption === 'self_described'
      ? clampText(input.genderSelfDescription, PROFILE_LIMITS.genderSelfDescMax)
      : ''

  return {
    ok: true,
    profile: {
      id: 'athlete_profile',
      displayName,
      avatarAccent: normalizeAvatarAccent(input.avatarAccent),
      ageRange: normalizeAgeRange(input.ageRange),
      genderOption,
      genderSelfDescription,
      location: clampText(input.location, PROFILE_LIMITS.locationMax),
      sportInterests: normalizeSportInterests(input.sportInterests),
      athleticGoals: clampText(input.athleticGoals, PROFILE_LIMITS.athleticGoalsMax),
      createdAtIso: existing?.createdAtIso ?? nowIso,
      updatedAtIso: nowIso,
    },
  }
}

function extractFirstGrapheme(word: string): string {
  const trimmed = word.trim()
  if (!trimmed) return ''

  const segmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locale?: string,
        options?: { granularity: 'grapheme' },
      ) => { segment(input: string): Iterable<{ segment: string }> }
    }
  ).Segmenter

  if (typeof segmenterCtor === 'function') {
    const seg = new segmenterCtor(undefined, { granularity: 'grapheme' })
    for (const part of seg.segment(trimmed)) {
      if (part.segment) return part.segment
    }
  }

  const match = trimmed.match(/^\P{M}\p{M}*/u)
  return match ? match[0] : trimmed.slice(0, 1)
}

/**
 * Extracts up to 2 user-perceived grapheme initials safely for both Tamil and Latin scripts
 * without splitting Indic vowel/virama combining marks.
 */
export function computeProfileInitials(displayName: string, fallback = 'O'): string {
  const words = clampText(displayName, PROFILE_LIMITS.displayNameMax)
    .split(/\s+/)
    .filter((w) => w.length > 0)

  if (words.length === 0) return fallback
  if (words.length === 1) {
    return extractFirstGrapheme(words[0]).toLocaleUpperCase()
  }
  const first = extractFirstGrapheme(words[0]).toLocaleUpperCase()
  const second = extractFirstGrapheme(words[1]).toLocaleUpperCase()
  return `${first}${second}` || fallback
}
