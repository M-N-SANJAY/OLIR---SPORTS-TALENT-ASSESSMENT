import { existsSync } from 'node:fs'
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

export const SARVAM_ENDPOINT = 'https://api.sarvam.ai/text-to-speech'
export const DEFAULT_MODEL = 'bulbul:v3'
export const MIN_VALID_MP3_BYTES = 256

/**
 * Resolves a verified default speaker compatible with the requested Sarvam model.
 * bulbul:v3 uses classic lowercase speaker names (e.g. 'ritu', 'shubh', 'ratan').
 * bulbul:v4-flash uses persona IDs formatted '<name>_<lang>_<style>'.
 */
export function resolveDefaultSpeaker(model = DEFAULT_MODEL) {
  if (model === 'bulbul:v4-flash') {
    return 'gokul_ta_narration'
  }
  return 'ritu'
}

/**
 * Natural spoken Tamil coaching scripts matching ALL_PRECOMPUTED_AUDIO_IDS (41 cues).
 * Only generic instruction text is ever sent to Sarvam — never athlete data, video, or scores.
 * Countdown numerals are spelled as spoken Tamil words for clear pronunciation.
 */
export const TAMIL_VOICE_PHRASES = {
  // Core 27 cues (PRECOMPUTED_AUDIO_IDS)
  setup_move_back: 'உங்கள் முழு உடலும் தெரியுமாறு கொஞ்சம் பின்னால் நில்லுங்கள்.',
  setup_move_closer: 'கேமராவுக்கு கொஞ்சம் பக்கத்தில் வாருங்கள்.',
  setup_frame_full: 'உங்கள் முழு உடலும் கேமரா ஃபிரேமில் தெரியுமாறு வாருங்கள்.',
  setup_lighting: 'வெளிச்சம் குறைவாக இருக்கு. வெளிச்சம் படுற பக்கம் திரும்புங்கள்.',
  setup_ready: 'அளவெடுக்க நேராக அசையாமல் நில்லுங்கள்.',
  calib_done: 'அளவெடுத்தாச்சு! இப்போது ஸ்குவாட் செய்ய ஆரம்பிக்கலாம்.',
  cue_go_deeper: 'இன்னும் கொஞ்சம் தாழ்வாக உட்காருங்கள்.',
  cue_stand_tall: 'முழுசா நேரா எழுந்து நில்லுங்கள்.',
  cue_incomplete_ascent: 'ஒவ்வொரு முறையும் முழுசா எழுந்து நில்லுங்கள்.',
  cue_slow_down: 'மெதுவா, கட்டுப்பாட்டோட செய்யுங்கள்.',
  cue_tracking_paused: 'கண்காணிப்பு நின்றுவிட்டது. ஃபிரேமிற்குள்ளேயே இருங்கள்.',
  cue_second_person: 'ஃபிரேமிற்குள் ஒருவர் மட்டும் இருங்கள்.',
  countdown_5: 'ஐந்து',
  countdown_4: 'நான்கு',
  countdown_3: 'மூன்று',
  countdown_2: 'இரண்டு',
  countdown_1: 'ஒன்று',
  session_complete: 'பயிற்சி முடிந்தது! முடிவுகள் இந்த சாதனத்திலேயே சேமிக்கப்பட்டுள்ளது.',
  situp_setup_side_view: 'கேமராவை பக்கவாட்டில் அல்லது சாய்வாக வையுங்கள்; நேரா எதிரே வைக்க வேண்டாம்.',
  situp_calib_ready: 'அளவெடுக்க முழங்கால்களை மடித்து மல்லாந்து படுங்கள்.',
  situp_calib_knees: 'முழங்கால்களை மடித்து பாதங்களைத் தரையில் பதிய வையுங்கள்.',
  situp_calib_done: 'தயார்! கட்டுப்பாட்டோட சிட்-அப் செய்ய ஆரம்பிக்கலாம்.',
  cue_situp_higher: 'தோள்களை முழங்கால்கள் பக்கம் இன்னும் உயர்த்துங்கள்.',
  cue_situp_no_bridge: 'இடுப்பைத் தூக்காமல் தரையிலேயே வையுங்கள்.',
  cue_situp_keep_feet_down: 'பாதங்களைத் தரையில் உறுதியா வையுங்கள்.',
  cue_situp_control_momentum: 'வேகமா உந்தாம, கட்டுப்பாட்டோட எழுந்திருங்க.',
  cue_situp_return_supine: 'ஒவ்வொரு முறையும் தோள்களைத் தரையில் முழுசா படுக்க வையுங்கள்.',
  // Extended 14 cues (EXTENDED_PRECOMPUTED_AUDIO_IDS)
  valid_parallel: 'சூப்பர்! சரியான ஸ்குவாட் எண்ணப்பட்டது.',
  valid_below_parallel: 'அருமை! முழு ஆழ ஸ்குவாட் எண்ணப்பட்டது.',
  onboard_welcome:
    'வணக்கம்! ஒளிர் விளையாட்டுத் திறன் மதிப்பீட்டிற்கு வரவேற்கிறோம். இது உங்கள் உடற்பயிற்சி அசைவுகளைக் கேமரா மூலம் நேரடியாகக் கணிக்கும்.',
  onboard_camera_guide:
    'போனை சுமார் இரண்டு மீட்டர் தூரத்தில் நல்ல வெளிச்சத்தில் வையுங்கள். தலை முதல் கால் வரை முழு உடலும் ஃபிரேமில் தெரிய வேண்டும்.',
  setup_permission_guide:
    'கேமரா அனுமதி கேட்டால் அனுமதி கொடுங்கள். உங்கள் வீடியோ இந்தச் சாதனத்திலேயே பாதுகாப்பா இருக்கும்; எங்கும் பதிவேற்றப்படாது.',
  setup_all_gates_ready: 'கேமரா அமைப்பு சரியா இருக்கு. அளவெடுக்கத் தயார்.',
  prep_squat_intro:
    'ஸ்குவாட் மதிப்பீடு. சுமார் இரண்டு மீட்டர் பின்னால், லேசான சாய்வில் முழு உடலும் தெரிய நில்லுங்கள்.',
  prep_situp_intro:
    'சிட்-அப் மதிப்பீடு. கேமராவை பக்கவாட்டில் தாழ்வாக வைத்து, முழங்கால்களை மடித்து மல்லாந்து படுங்கள்.',
  squat_encourage_steady: 'நல்ல வேகம்! இதே கட்டுப்பாட்டோட தொடருங்கள்.',
  situp_valid_rep: 'நல்லது! சரியான சிட்-அப் எண்ணப்பட்டது.',
  situp_encourage_steady: 'அருமையான கட்டுப்பாடு! இடுப்பும் பாதமும் தரையிலேயே இருக்கட்டும்.',
  results_review_clean:
    'அருமையான சுத்தமான பயிற்சி! திரையில் உள்ள உங்கள் சரியான முறைகளையும் மதிப்பீட்டு அட்டையையும் பாருங்கள்.',
  results_review_mixed:
    'பயிற்சி முடிந்தது. சரியான மற்றும் நிராகரிக்கப்பட்ட முயற்சிகளைப் பார்த்து வடிவத்தை இன்னும் மேம்படுத்தலாம்.',
  results_review_retry:
    'முடிவுகள் சேமிக்கப்பட்டது. வழிகாட்டுதலைப் பார்த்து, தயாராகும் போது மீண்டும் முயற்சி செய்யுங்கள்.',
}

export const ENGLISH_VOICE_PHRASES = {
  setup_move_back: 'Step back so your full body is visible.',
  setup_move_closer: 'Move a little closer to the camera.',
  setup_frame_full: 'Move fully into the camera frame.',
  setup_lighting: 'Lighting is low. Face a brighter light source.',
  setup_ready: 'Stand still to calibrate.',
  calib_done: 'Calibrated. Start squatting.',
  cue_go_deeper: 'Go a little deeper.',
  cue_stand_tall: 'Return fully to standing.',
  cue_incomplete_ascent: 'Stand all the way up between reps.',
  cue_slow_down: 'Control the tempo.',
  cue_tracking_paused: 'Tracking paused. Stay inside the frame.',
  cue_second_person: 'One athlete at a time inside the frame.',
  countdown_5: 'Five',
  countdown_4: 'Four',
  countdown_3: 'Three',
  countdown_2: 'Two',
  countdown_1: 'One',
  session_complete: 'Workout complete. Results saved on this device.',
  situp_setup_side_view: 'Place the camera to your side or diagonal angle — not head-on.',
  situp_calib_ready: 'Lie flat on your back with knees bent to calibrate.',
  situp_calib_knees: 'Bend your knees and keep both feet flat on the floor.',
  situp_calib_done: 'Calibrated. Begin controlled sit-ups.',
  cue_situp_higher: 'Lift your torso higher toward your knees.',
  cue_situp_no_bridge: 'Keep your hips grounded — avoid bridging.',
  cue_situp_keep_feet_down: 'Keep your feet planted on the floor.',
  cue_situp_control_momentum: 'Control the rise without kipping.',
  cue_situp_return_supine: 'Lower your shoulders back down between reps.',
  valid_parallel: 'Valid rep counted.',
  valid_below_parallel: 'Valid full-depth rep counted.',
  onboard_welcome:
    'Welcome to OLIR sports assessment. Movements are tracked locally on your device.',
  onboard_camera_guide:
    'Place your phone about two meters away in good light and keep your full body in frame.',
  setup_permission_guide:
    'Allow camera access when prompted. Your video stays private on this device.',
  setup_all_gates_ready: 'Camera framing looks good. Ready to calibrate.',
  prep_squat_intro: 'Squat setup. Stand diagonally about two meters back with full body visible.',
  prep_situp_intro:
    'Sit-up setup. Place the camera low at your side and lie flat with knees bent.',
  squat_encourage_steady: 'Nice rhythm. Keep going with controlled depth.',
  situp_valid_rep: 'Valid sit-up counted.',
  situp_encourage_steady: 'Strong control. Keep your hips and feet grounded.',
  results_review_clean:
    'Great clean set. Review your valid rep timeline and scorecard on screen.',
  results_review_mixed:
    'Set complete. Check your valid and rejected attempts to fine-tune your form.',
  results_review_retry:
    'Session saved. Review the feedback notes and try another set whenever ready.',
}

/**
 * Validates that a synthesized buffer is a plausible MP3 file (not empty, not WAV RIFF).
 */
export function validateMp3Buffer(buffer) {
  if (!buffer || buffer.length <= MIN_VALID_MP3_BYTES) {
    return { ok: false, reason: 'MP3 buffer is too small or empty.' }
  }
  const asciiHeader = buffer.subarray(0, 4).toString('ascii')
  if (asciiHeader === 'RIFF') {
    return { ok: false, reason: 'Received WAV RIFF container instead of MP3.' }
  }
  const isId3 = buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33
  const isMpegSync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0
  if (!isId3 && !isMpegSync) {
    return { ok: false, reason: 'Buffer does not start with an ID3 tag or MPEG frame sync.' }
  }
  return { ok: true }
}

/**
 * Builds the Sarvam AI REST TTS request body without including any secrets.
 */
export function buildSarvamRequestBody({
  text,
  languageCode = 'ta-IN',
  model = DEFAULT_MODEL,
  speaker,
  useLanguageCodeField = false,
}) {
  const resolvedSpeaker = speaker || resolveDefaultSpeaker(model)
  const langKey = useLanguageCodeField ? 'language_code' : 'target_language_code'
  return {
    text,
    [langKey]: languageCode,
    model,
    speaker: resolvedSpeaker,
    output_audio_codec: 'mp3',
    speech_sample_rate: 22050,
    pace: 0.98,
  }
}

function scrubSecret(message, apiKey) {
  if (!apiKey) return message
  return message.split(apiKey).join('[REDACTED]')
}

function loadOptionalLocalEnv() {
  if (process.env.SARVAM_API_KEY?.trim()) return
  if (typeof process.loadEnvFile !== 'function') return
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(rootDir, filename)
    if (!existsSync(filePath)) continue
    try {
      process.loadEnvFile(filePath)
      if (process.env.SARVAM_API_KEY?.trim()) return
    } catch {
      // Ignore unreadable optional env files; missing key is handled explicitly below.
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function synthesizePhrase({ apiKey, languageCode, model, speaker, text }) {
  const retryDelaysMs = [800, 1600]
  let useLanguageCodeField = false

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    const body = buildSarvamRequestBody({
      text,
      languageCode,
      model,
      speaker,
      useLanguageCodeField,
    })

    const res = await fetch(SARVAM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify(body),
    })

    if (res.ok) {
      const data = await res.json()
      const base64Audio = Array.isArray(data?.audios) ? data.audios[0] : data?.audio
      if (typeof base64Audio !== 'string' || base64Audio.length === 0) {
        throw new Error('Sarvam response did not contain base64 audio.')
      }
      const buffer = Buffer.from(base64Audio, 'base64')
      const check = validateMp3Buffer(buffer)
      if (!check.ok) {
        throw new Error(`Invalid MP3 output: ${check.reason}`)
      }
      return buffer
    }

    const rawError = await res.text()
    const safeError = scrubSecret(rawError.slice(0, 300), apiKey)

    // Auto-switch REST language field name once if the endpoint requests 'language_code'.
    if (
      !useLanguageCodeField &&
      (res.status === 400 || res.status === 422) &&
      /language_code/i.test(safeError)
    ) {
      useLanguageCodeField = true
      continue
    }

    if ((res.status === 429 || res.status >= 500) && attempt < retryDelaysMs.length) {
      await sleep(retryDelaysMs[attempt])
      continue
    }

    throw new Error(`Sarvam HTTP ${res.status}: ${safeError}`)
  }

  throw new Error('Sarvam synthesis failed after retries.')
}

async function listExistingMp3Ids(dirPath) {
  if (!existsSync(dirPath)) return []
  const entries = await readdir(dirPath)
  const ids = []
  for (const name of entries) {
    if (!name.endsWith('.mp3')) continue
    const info = await stat(path.join(dirPath, name))
    if (info.size > MIN_VALID_MP3_BYTES) {
      ids.push(name.slice(0, -4))
    }
  }
  return ids.sort()
}

async function main() {
  loadOptionalLocalEnv()
  const apiKey = process.env.SARVAM_API_KEY?.trim()
  if (!apiKey) {
    console.error(
      '[generate:audio] ERROR: SARVAM_API_KEY is not set.\n' +
        'Set it only in your local terminal (or gitignored .env.local), never in VITE_* or client code:\n' +
        '  PowerShell: $env:SARVAM_API_KEY="YOUR_KEY"; npm run generate:audio\n' +
        'Existing manifest and offline audio files were left unchanged.',
    )
    process.exit(1)
  }

  const includeEn = process.argv.includes('--include-en')
  const model = process.env.SARVAM_MODEL?.trim() || DEFAULT_MODEL
  const speakerTa = process.env.SARVAM_SPEAKER_TA?.trim() || resolveDefaultSpeaker(model)
  const speakerEn = process.env.SARVAM_SPEAKER_EN?.trim() || resolveDefaultSpeaker(model)

  const taDir = path.join(rootDir, 'public', 'audio', 'ta')
  await mkdir(taDir, { recursive: true })

  const taIds = Object.keys(TAMIL_VOICE_PHRASES)
  for (const id of taIds) {
    const outPath = path.join(taDir, `${id}.mp3`)
    console.log(`[generate:audio] ta/${id}.mp3 (${model}, ${speakerTa}) ...`)
    const bytes = await synthesizePhrase({
      apiKey,
      languageCode: 'ta-IN',
      model,
      speaker: speakerTa,
      text: TAMIL_VOICE_PHRASES[id],
    })
    await writeFile(outPath, bytes)
  }

  const enDir = path.join(rootDir, 'public', 'audio', 'en')
  if (includeEn) {
    await mkdir(enDir, { recursive: true })
    for (const id of Object.keys(ENGLISH_VOICE_PHRASES)) {
      const outPath = path.join(enDir, `${id}.mp3`)
      console.log(`[generate:audio] en/${id}.mp3 (${model}, ${speakerEn}) ...`)
      const bytes = await synthesizePhrase({
        apiKey,
        languageCode: 'en-IN',
        model,
        speaker: speakerEn,
        text: ENGLISH_VOICE_PHRASES[id],
      })
      await writeFile(outPath, bytes)
    }
  }

  // Verify every written Tamil clip exists on disk with valid size before writing manifest.
  const verifiedTaIds = []
  for (const id of taIds) {
    const filePath = path.join(taDir, `${id}.mp3`)
    const info = await stat(filePath)
    if (info.size <= MIN_VALID_MP3_BYTES) {
      throw new Error(`Generated clip failed size verification: ta/${id}.mp3`)
    }
    verifiedTaIds.push(id)
  }
  const verifiedEnIds = await listExistingMp3Ids(enDir)

  const manifest = {
    version: 1,
    generated: true,
    model,
    speakerTa,
    clips: {
      en: verifiedEnIds,
      ta: verifiedTaIds,
    },
  }

  await writeFile(
    path.join(rootDir, 'public', 'audio', 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  )

  console.log(
    `[generate:audio] Done. Verified ${verifiedTaIds.length} Tamil clips and ${verifiedEnIds.length} English clips in public/audio/manifest.json.`,
  )
}

const isCliEntry =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isCliEntry) {
  main().catch((err) => {
    const rawMsg = err instanceof Error ? err.message : String(err)
    console.error('[generate:audio] ERROR:', scrubSecret(rawMsg, process.env.SARVAM_API_KEY?.trim()))
    process.exit(1)
  })
}
