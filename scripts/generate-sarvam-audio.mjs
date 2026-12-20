import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

/**
 * Phrase catalog kept in sync with src/coaching/phraseCatalog.ts.
 * Run locally with your own environment variable:
 *   PowerShell: $env:SARVAM_API_KEY="your_key"; npm run generate:audio
 * Never commit keys or prefix them with VITE_.
 */
const PHRASES = {
  en: {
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
  },
  ta: {
    setup_move_back: 'உங்கள் முழு உடலும் தெரிய சற்று பின்னால் நகருங்கள்.',
    setup_move_closer: 'கேமராவுக்கு சற்று அருகில் வாருங்கள்.',
    setup_frame_full: 'கேமரா சட்டத்திற்குள் முழுமையாக வாருங்கள்.',
    setup_lighting: 'வெளிச்சம் குறைவாக உள்ளது. வெளிச்சம் உள்ள திசையைப் பாருங்கள்.',
    setup_ready: 'அளவீட்டிற்காக நேராக அசையாமல் நில்லுங்கள்.',
    calib_done: 'தயார். இப்போது ஸ்குவாட் செய்யத் தொடங்குங்கள்.',
    cue_go_deeper: 'இன்னும் சற்று தாழ்வாக உட்காருங்கள்.',
    cue_stand_tall: 'முழுமையாக நேராக எழுந்து நில்லுங்கள்.',
    cue_incomplete_ascent: 'ஒவ்வொரு முறைக்கு இடையிலும் முழுமையாக எழுந்து நில்லுங்கள்.',
    cue_slow_down: 'மெதுவாகவும் கட்டுப்பாட்டுடனும் செய்யுங்கள்.',
    cue_tracking_paused: 'கண்காணிப்பு நிறுத்தப்பட்டுள்ளது. சட்டத்திற்குள் வாருங்கள்.',
    cue_second_person: 'சட்டத்திற்குள் ஒரு வீரர் மட்டும் இருக்கவும்.',
    countdown_5: 'ஐந்து',
    countdown_4: 'நான்கு',
    countdown_3: 'மூன்று',
    countdown_2: 'இரண்டு',
    countdown_1: 'ஒன்று',
    session_complete: 'பயிற்சி முடிந்தது. முடிவுகள் இந்த சாதனத்தில் சேமிக்கப்பட்டுள்ளன.',
    situp_setup_side_view: 'கேமராவை பக்கவாட்டில் அல்லது சாய்வாக வைக்கவும் — நேர்முன் கோணம் வேண்டாம்.',
    situp_calib_ready: 'அளவீட்டிற்கு முழங்கால்களை மடித்து மல்லாந்து படுக்கவும்.',
    situp_calib_knees: 'முழங்கால்களை மடித்து பாதங்களைத் தரையில் வைக்கவும்.',
    situp_calib_done: 'தயார். கட்டுப்பாட்டுடன் சிட்-அப் தொடங்குங்கள்.',
    cue_situp_higher: 'தோள்களை முழங்கால்கள் நோக்கி மேலும் உயர்த்தவும்.',
    cue_situp_no_bridge: 'இடுப்பைத் தரையிலேயே வைத்திருக்கவும்.',
    cue_situp_keep_feet_down: 'பாதங்களைத் தரையில் உறுதியாக வைக்கவும்.',
    cue_situp_control_momentum: 'உந்துதல் இன்றி கட்டுப்பாட்டுடன் எழவும்.',
    cue_situp_return_supine: 'ஒவ்வொரு முறைக்கும் தோள்களைத் தரையில் திரும்ப இறக்கவும்.',
  },
}

const SARVAM_ENDPOINT = 'https://api.sarvam.ai/text-to-speech'
const MODEL = 'bulbul:v4-flash'

async function synthesizePhrase({ apiKey, lang, speaker, text }) {
  const res = await fetch(SARVAM_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-subscription-key': apiKey,
    },
    body: JSON.stringify({
      text,
      target_language_code: lang === 'ta' ? 'ta-IN' : 'en-IN',
      model: MODEL,
      speaker,
      audio_format: 'mp3',
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`Sarvam HTTP ${res.status}: ${errText.slice(0, 300)}`)
  }

  const data = await res.json()
  const base64Audio = Array.isArray(data?.audios) ? data.audios[0] : data?.audio
  if (typeof base64Audio !== 'string' || base64Audio.length === 0) {
    throw new Error('Sarvam response did not contain base64 audio.')
  }
  return Buffer.from(base64Audio, 'base64')
}

async function main() {
  const apiKey = process.env.SARVAM_API_KEY?.trim()
  if (!apiKey) {
    console.log(
      '[generate:audio] SARVAM_API_KEY is not set in your local environment.\n' +
        'ஒளிர் (OLIR) works offline using Web Audio earcons, guarded browser TTS, and captions.\n' +
        'To pre-generate Sarvam Bulbul v4 Flash clips locally (never commit your key):\n' +
        '  $env:SARVAM_API_KEY="YOUR_KEY"; npm run generate:audio',
    )
    process.exit(0)
  }

  const speakerEn = process.env.SARVAM_SPEAKER_EN?.trim() || 'anushka'
  const speakerTa = process.env.SARVAM_SPEAKER_TA?.trim() || 'anushka'

  for (const [lang, entries] of Object.entries(PHRASES)) {
    const outDir = path.join(rootDir, 'public', 'audio', lang)
    await mkdir(outDir, { recursive: true })
    const speaker = lang === 'ta' ? speakerTa : speakerEn

    for (const [id, text] of Object.entries(entries)) {
      const outPath = path.join(outDir, `${id}.mp3`)
      console.log(`[generate:audio] ${lang}/${id}.mp3 ...`)
      const bytes = await synthesizePhrase({ apiKey, lang, speaker, text })
      await writeFile(outPath, bytes)
    }
  }

  await writeFile(
    path.join(rootDir, 'public', 'audio', 'manifest.json'),
    `${JSON.stringify(
      {
        version: 1,
        generated: true,
        model: MODEL,
        clips: {
          en: Object.keys(PHRASES.en),
          ta: Object.keys(PHRASES.ta),
        },
      },
      null,
      2,
    )}\n`,
  )

  console.log('[generate:audio] Done. Local coaching clips and manifest saved under public/audio/.')
}

main().catch((err) => {
  console.error('[generate:audio] ERROR:', err instanceof Error ? err.message : err)
  process.exit(1)
})
