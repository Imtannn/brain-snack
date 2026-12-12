import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  hasPremiumVoices,
  loadVoices,
  pickDeviceVoice,
  resetSpeechEngineForTests,
  sanitizeSpeechText,
  speakWord,
} from '../speak'
import { isSpeechLang, readSpeechLang, SPEECH_LANGS, writeSpeechLang } from '../speechLang'

describe('speech voices', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    resetSpeechEngineForTests()
  })

  it('strips markdown and punctuation before speaking', () => {
    expect(sanitizeSpeechText('**Entschuldigung** (excuse / me)')).toBe('Entschuldigung excuse me')
    expect(sanitizeSpeechText("l'éclair")).toBe("l'éclair")
    expect(sanitizeSpeechText('来られる /こられる/')).toBe('来られる')
    expect(sanitizeSpeechText('hello /həˈloʊ/ there /ðeə/')).toBe('hello there')
  })

  it('ranks Google, premium, and cloud voices above the first local voice', () => {
    const french = pickDeviceVoice(
      [
        { name: 'Thomas', lang: 'fr-FR', localService: true, voiceURI: 'thomas' },
        { name: 'Amélie', lang: 'fr-CA', localService: true, voiceURI: 'amelie' },
        { name: 'Google français', lang: 'fr-FR', localService: false, voiceURI: 'google-fr' },
      ] as SpeechSynthesisVoice[],
      'fr-FR',
    )
    const german = pickDeviceVoice(
      [
        { name: 'Anna', lang: 'de-DE', localService: true, voiceURI: 'anna' },
        { name: 'Microsoft Hedda', lang: 'de-DE', localService: false, voiceURI: 'hedda' },
      ] as SpeechSynthesisVoice[],
      'de-DE',
    )
    const premium = pickDeviceVoice(
      [
        { name: 'Thomas', lang: 'fr-FR', localService: true, voiceURI: 'com.apple.voice.compact.fr-FR.Thomas' },
        { name: 'Thomas Premium', lang: 'fr-FR', localService: true, voiceURI: 'com.apple.voice.premium.fr-FR.Thomas' },
      ] as SpeechSynthesisVoice[],
      'fr-FR',
    )
    const japanese = pickDeviceVoice(
      [
        { name: 'Kyoko', lang: 'ja-JP', localService: true, voiceURI: 'kyoko' },
        { name: 'Google 日本語', lang: 'ja-JP', localService: false, voiceURI: 'google-ja' },
      ] as SpeechSynthesisVoice[],
      'ja-JP',
    )
    const localGerman = pickDeviceVoice(
      [
        { name: 'Anna', lang: 'de-DE', localService: true, voiceURI: 'Anna' },
        { name: 'Eddy (German (Germany))', lang: 'de-DE', localService: true, voiceURI: 'Eddy (German (Germany))' },
      ] as SpeechSynthesisVoice[],
      'de-DE',
    )
    expect(french?.name).toBe('Google français')
    expect(german?.name).toBe('Microsoft Hedda')
    expect(localGerman?.name).toBe('Eddy (German (Germany))')
    expect(premium?.name).toBe('Thomas Premium')
    expect(japanese?.name).toBe('Google 日本語')
    const compactDefault = pickDeviceVoice(
      [
        { name: 'Thomas', lang: 'fr-FR', localService: true, voiceURI: 'com.apple.voice.compact.fr-FR.Thomas', default: true },
        { name: 'Thomas', lang: 'fr-FR', localService: true, voiceURI: 'com.apple.voice.premium.fr-FR.Thomas', default: false },
      ] as SpeechSynthesisVoice[],
      'fr-FR',
    )
    expect(compactDefault?.voiceURI).toContain('premium')
  })

  it('waits for voiceschanged instead of locking the first local list', async () => {
    resetSpeechEngineForTests()
    const listeners = new Set<() => void>()
    let voices: SpeechSynthesisVoice[] = [
      { name: 'Thomas', lang: 'fr-FR', localService: true, voiceURI: 'thomas' } as SpeechSynthesisVoice,
    ]
    vi.stubGlobal('speechSynthesis', {
      speaking: false,
      pending: false,
      getVoices: () => voices,
      addEventListener: (_type: string, fn: () => void) => {
        listeners.add(fn)
      },
      removeEventListener: (_type: string, fn: () => void) => {
        listeners.delete(fn)
      },
      cancel: () => {},
      speak: () => {},
      set onvoiceschanged(_fn: (() => void) | null) {},
    })
    const pending = loadVoices()
    voices = [
      ...voices,
      { name: 'Google français', lang: 'fr-FR', localService: false, voiceURI: 'google-fr' } as SpeechSynthesisVoice,
    ]
    listeners.forEach((fn) => fn())
    const loaded = await pending
    expect(hasPremiumVoices(loaded)).toBe(true)
    expect(pickDeviceVoice(loaded, 'fr-FR')?.name).toBe('Google français')
  })

  it('switches to each bite’s language on iPhone instead of keeping the previous voice', () => {
    const spoken: SpeechSynthesisUtterance[] = []
    class Utterance {
      text: string
      lang = ''
      rate = 1
      voice: SpeechSynthesisVoice | null = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    const french = {
      name: 'Thomas',
      lang: 'fr-FR',
      localService: true,
      voiceURI: 'com.apple.voice.compact.fr-FR.Thomas',
      default: true,
    } as SpeechSynthesisVoice
    const japanese = {
      name: 'Kyoko',
      lang: 'ja-JP',
      localService: true,
      voiceURI: 'com.apple.voice.compact.ja-JP.Kyoko',
      default: false,
    } as SpeechSynthesisVoice
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('speechSynthesis', {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [french, japanese],
      addEventListener: () => {},
      removeEventListener: () => {},
      cancel: () => {},
      resume: () => {},
      speak: (utterance: SpeechSynthesisUtterance) => {
        spoken.push(utterance)
      },
      set onvoiceschanged(_fn: (() => void) | null) {},
    })
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    })

    speakWord('bonjour', { lang: 'fr-FR' })
    speakWord('ねこ', { lang: 'ja-JP' })

    expect(spoken).toHaveLength(2)
    expect(spoken[0]?.voice).toBeNull()
    expect(spoken[0]?.lang).toBe('fr-FR')
    expect(spoken[1]?.voice).toBeNull()
    expect(spoken[1]?.lang).toBe('ja-JP')
  })

  it('keeps a downloaded Apple premium voice on iPhone and still switches language', () => {
    const spoken: SpeechSynthesisUtterance[] = []
    class Utterance {
      text: string
      lang = ''
      rate = 1
      voice: SpeechSynthesisVoice | null = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    const frenchCompact = {
      name: 'Thomas',
      lang: 'fr-FR',
      localService: true,
      voiceURI: 'com.apple.voice.compact.fr-FR.Thomas',
      default: true,
    } as SpeechSynthesisVoice
    const frenchPremium = {
      name: 'Thomas',
      lang: 'fr-FR',
      localService: true,
      voiceURI: 'com.apple.voice.premium.fr-FR.Thomas',
      default: false,
    } as SpeechSynthesisVoice
    const japanesePremium = {
      name: 'Kyoko',
      lang: 'ja-JP',
      localService: true,
      voiceURI: 'com.apple.voice.premium.ja-JP.Kyoko',
      default: false,
    } as SpeechSynthesisVoice
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('speechSynthesis', {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [frenchCompact, frenchPremium, japanesePremium],
      addEventListener: () => {},
      removeEventListener: () => {},
      cancel: () => {},
      resume: () => {},
      speak: (utterance: SpeechSynthesisUtterance) => {
        spoken.push(utterance)
      },
      set onvoiceschanged(_fn: (() => void) | null) {},
    })
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    })

    speakWord('bonjour', { lang: 'fr-FR' })
    speakWord('ねこ', { lang: 'ja-JP' })

    expect(spoken[0]?.voice?.voiceURI).toBe('com.apple.voice.premium.fr-FR.Thomas')
    expect(spoken[1]?.voice?.voiceURI).toBe('com.apple.voice.premium.ja-JP.Kyoko')
  })

  it('treats an interrupted voice as finished instead of a playback error', () => {
    const spoken: Array<{ onend: (() => void) | null; onerror: ((event: { error: string }) => void) | null }> = []
    class Utterance {
      text: string
      lang = ''
      rate = 1
      voice: SpeechSynthesisVoice | null = null
      onend: (() => void) | null = null
      onerror: ((event: { error: string }) => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('speechSynthesis', {
      speaking: false,
      pending: false,
      getVoices: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
      cancel: () => {},
      speak: (utterance: (typeof spoken)[number]) => {
        spoken.push(utterance)
      },
      set onvoiceschanged(_fn: (() => void) | null) {},
    })
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    })

    let ended = 0
    let errors = 0
    speakWord('bonjour', {
      lang: 'fr-FR',
      onEnd: () => {
        ended += 1
      },
      onError: () => {
        errors += 1
      },
    })
    spoken[0]?.onerror?.({ error: 'interrupted' })
    expect(ended).toBe(1)
    expect(errors).toBe(0)
    spoken[0]?.onerror?.({ error: 'network' })
    expect(errors).toBe(1)
  })

  it('remembers the header language and defaults to English', () => {
    localStorage.clear()
    expect(readSpeechLang()).toBe('en-US')
    writeSpeechLang('ja-JP')
    expect(readSpeechLang()).toBe('ja-JP')
    writeSpeechLang('pt-BR')
    expect(readSpeechLang()).toBe('pt-BR')
    localStorage.setItem('brain-snack.speechLang', 'xx-XX')
    expect(readSpeechLang()).toBe('en-US')
    expect(isSpeechLang('es-MX')).toBe(true)
    expect(isSpeechLang('ar-SA')).toBe(true)
    expect(SPEECH_LANGS.find((item) => item.id === 'el-GR')?.label).toBe('Greek')
    expect(SPEECH_LANGS.find((item) => item.id === 'pt-BR')?.label).toBe('Portuguese (Brazil)')
  })
})
