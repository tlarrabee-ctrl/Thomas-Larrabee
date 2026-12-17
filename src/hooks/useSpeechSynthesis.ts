import { useCallback, useEffect, useRef, useState } from "react";
import { cleanForSpeech } from "../utils/parseMessage";

const VOICE_STORAGE_KEY = "professor-english-voice-uri";

const NATURAL_US_MALE_VOICES = [
  "andrew",
  "guy",
  "brian",
  "christopher",
  "davis",
  "steffan",
  "alex",
  "aaron",
  "matthew",
  "eric",
  "tony",
  "roger",
  "stephen",
  "paul",
  "michael",
  "james",
  "john",
  "robert",
  "william",
  "jason",
  "brandon",
  "jacob",
  "ryan",
  "liam",
  "nathan",
  "evan",
  "joey",
  "justin",
  "kevin",
];

const STANDARD_US_MALE_VOICES = ["mark", "tom", "david"];

const ANDROID_US_MALE_VOICE_CODES = [
  "en-us-x-iol",
  "en-us-x-iom",
  "en-us-x-tpd",
  "en-us-x-tpf",
];

const ROBOTIC_OR_NOVELTY_VOICES = [
  "reed",
  "eddy",
  "flo",
  "grandma",
  "grandpa",
  "rocko",
  "sandy",
  "shelley",
  "fred",
  "ralph",
  "albert",
  "bruce",
  "junior",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "deranged",
  "good news",
  "hysterical",
  "organ",
  "princess",
  "trinoids",
  "whisper",
  "zarvox",
  "espeak",
];

const KNOWN_FEMALE_VOICES = [
  "samantha",
  "victoria",
  "karen",
  "kathy",
  "allison",
  "ava",
  "susan",
  "zoe",
  "aria",
  "jenny",
  "michelle",
  "ana",
  "emma",
  "zira",
  "hazel",
  "libby",
  "sonia",
  "serena",
  "kate",
  "moira",
  "tessa",
  "fiona",
  "nicky",
  "joanna",
  "kendra",
  "kimberly",
  "salli",
  "ivy",
  "ruth",
  "stephanie",
  "amy",
  "claire",
  "emily",
  "helen",
  "julia",
  "laura",
  "lisa",
  "mary",
  "natalie",
  "olivia",
  "rachel",
  "sarah",
  "google us english",
  "google uk english female",
];

function isNeuralOrNaturalVoice(v: SpeechSynthesisVoice): boolean {
  const name = v.name.toLowerCase();
  const uri = v.voiceURI.toLowerCase();
  return (
    name.includes("natural") ||
    name.includes("online") ||
    name.includes("enhanced") ||
    name.includes("premium") ||
    name.includes("neural") ||
    name.includes("wavenet") ||
    name.includes("siri") ||
    uri.includes("-network") ||
    !v.localService
  );
}

function scorePreferredUSVoice(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  const uri = v.voiceURI.toLowerCase();
  const lang = v.lang.toLowerCase().replace("_", "-");
  let score = 0;

  if (ROBOTIC_OR_NOVELTY_VOICES.some((r) => name.includes(r))) {
    return -1000;
  }

  if (lang === "en-us") score += 300;
  else if (lang.startsWith("en")) score += 20;

  // Strongly prioritize lifelike neural / natural / enhanced voices
  if (isNeuralOrNaturalVoice(v)) {
    score += 180;
  }
  if (name.includes("natural") || name.includes("online") || name.includes("neural")) {
    score += 120;
  }
  if (name.includes("siri") || name.includes("enhanced") || name.includes("premium")) {
    score += 100;
  }

  // Strictly rank male American voices above female voices
  const naturalMaleIdx = NATURAL_US_MALE_VOICES.findIndex((m) =>
    name.includes(m)
  );
  if (naturalMaleIdx !== -1) {
    score += 560 - naturalMaleIdx * 2;
  } else if (
    ANDROID_US_MALE_VOICE_CODES.some((c) => uri.includes(c) || name.includes(c))
  ) {
    score += 540;
  } else {
    const stdMaleIdx = STANDARD_US_MALE_VOICES.findIndex((m) =>
      name.includes(m)
    );
    if (stdMaleIdx !== -1) {
      score += 500 - stdMaleIdx * 8;
    } else if (name.includes("male") && !name.includes("female")) {
      score += 480;
    }
  }

  if (
    KNOWN_FEMALE_VOICES.some((f) => name.includes(f)) ||
    name.includes("female")
  ) {
    score -= 260;
  }

  return score;
}

function pickConsistentUSVoice(
  voices: SpeechSynthesisVoice[],
  preferredVoiceUri?: string | null,
  lockedAutoVoiceUri?: string | null
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  if (preferredVoiceUri) {
    const explicit = voices.find((v) => v.voiceURI === preferredVoiceUri);
    if (explicit) return explicit;
  }

  if (lockedAutoVoiceUri) {
    const locked = voices.find((v) => v.voiceURI === lockedAutoVoiceUri);
    if (locked) return locked;
  }

  const usVoices = voices.filter(
    (v) => v.lang.toLowerCase().replace("_", "-") === "en-us"
  );
  const pool =
    usVoices.length > 0
      ? usVoices
      : voices.filter((v) => v.lang.toLowerCase().startsWith("en"));

  if (pool.length === 0) return null;

  let bestVoice: SpeechSynthesisVoice = pool[0];
  let bestScore = -10000;

  for (const v of pool) {
    const score = scorePreferredUSVoice(v);
    if (score > bestScore) {
      bestScore = score;
      bestVoice = v;
    }
  }

  return bestVoice;
}

/**
 * Groups sentences into natural conversational chunks (~360 chars max)
 * so cross-sentence prosody and rising/falling intonation stay lifelike
 * while preventing browser cutoff on long utterances.
 */
function splitIntoLifelikeChunks(text: string): string[] {
  const normalized = text.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (normalized.length <= 360) return [normalized];

  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= 360) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

function readSavedVoiceUri(): string {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(VOICE_STORAGE_KEY) || "";
    }
  } catch {
    // Ignore storage access errors
  }
  return "";
}

function saveVoiceUri(uri: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      if (uri) {
        window.localStorage.setItem(VOICE_STORAGE_KEY, uri);
      } else {
        window.localStorage.removeItem(VOICE_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

export interface SpeakOptions {
  onBlocked?: () => void;
  onStarted?: () => void;
}

export function useSpeechSynthesis() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [selectedVoiceUri, setSelectedVoiceUriState] =
    useState<string>(readSavedVoiceUri);
  const selectedVoiceUriRef = useRef<string>(selectedVoiceUri);
  selectedVoiceUriRef.current = selectedVoiceUri;

  const lockedAutoVoiceUriRef = useRef<string | null>(null);
  const hasSpokenRef = useRef(false);
  const speakingIdRef = useRef<string | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speakDelayTimerRef = useRef<number | null>(null);
  const playbackSessionRef = useRef(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const isSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const setSelectedVoiceUri = useCallback((uri: string) => {
    selectedVoiceUriRef.current = uri;
    setSelectedVoiceUriState(uri);
    saveVoiceUri(uri);
  }, []);

  const updateSpeakingId = useCallback((id: string | null) => {
    speakingIdRef.current = id;
    setSpeakingId(id);
  }, []);

  useEffect(() => {
    if (!isSupported) return;

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      if (available.length > 0) {
        voicesRef.current = available;
        setVoices(available);
        // Allow upgrading the auto-picked voice if better neural voices finish
        // loading before Professor English speaks for the first time, then freeze it.
        if (!hasSpokenRef.current || !lockedAutoVoiceUriRef.current) {
          const picked = pickConsistentUSVoice(available);
          if (picked) {
            lockedAutoVoiceUriRef.current = picked.voiceURI;
          }
        }
      }
    };

    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);

    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [isSupported]);

  const englishVoices = voices
    .filter(
      (v) =>
        v.lang.toLowerCase().startsWith("en") &&
        !ROBOTIC_OR_NOVELTY_VOICES.some((r) => v.name.toLowerCase().includes(r))
    )
    .sort((a, b) => scorePreferredUSVoice(b) - scorePreferredUSVoice(a));

  const stop = useCallback(() => {
    playbackSessionRef.current += 1;

    if (speakDelayTimerRef.current !== null) {
      window.clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }

    if (isSupported) {
      utteranceRef.current = null;
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    }

    updateSpeakingId(null);
  }, [isSupported, updateSpeakingId]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  const unlockAudio = useCallback(() => {
    if (!isSupported) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  }, [isSupported]);

  const waitForVoicesIfNeeded = useCallback(async () => {
    if (!isSupported) return [] as SpeechSynthesisVoice[];

    const hasNaturalUSMaleVoice = (list: SpeechSynthesisVoice[]) =>
      list.some(
        (v) =>
          v.lang.toLowerCase().replace("_", "-") === "en-us" &&
          isNeuralOrNaturalVoice(v) &&
          NATURAL_US_MALE_VOICES.some((m) => v.name.toLowerCase().includes(m))
      );

    const current = window.speechSynthesis.getVoices();
    if (
      current.length > 0 &&
      (hasSpokenRef.current ||
        lockedAutoVoiceUriRef.current ||
        hasNaturalUSMaleVoice(current))
    ) {
      voicesRef.current = current;
      return current;
    }

    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      let pollTimer: number | null = null;
      let timeoutTimer: number | null = null;
      const startTime = Date.now();

      const finish = (loaded: SpeechSynthesisVoice[]) => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener("voiceschanged", check);
        if (pollTimer !== null) window.clearInterval(pollTimer);
        if (timeoutTimer !== null) window.clearTimeout(timeoutTimer);
        if (loaded.length > 0) {
          voicesRef.current = loaded;
          setVoices(loaded);
        }
        resolve(loaded);
      };

      const check = () => {
        const loaded = window.speechSynthesis.getVoices();
        if (loaded.length === 0) return;
        if (hasNaturalUSMaleVoice(loaded) || Date.now() - startTime >= 600) {
          finish(loaded);
        }
      };

      window.speechSynthesis.addEventListener("voiceschanged", check);
      pollTimer = window.setInterval(check, 50);
      timeoutTimer = window.setTimeout(() => {
        finish(window.speechSynthesis.getVoices());
      }, current.length > 0 ? 600 : 1200);
    });
  }, [isSupported]);

  const speak = useCallback(
    async (
      id: string,
      rawText: string,
      _lang = "en-US",
      options?: SpeakOptions
    ) => {
      if (!isSupported) return;

      if (speakingIdRef.current === id) {
        stop();
        return;
      }

      const wasActive =
        window.speechSynthesis.speaking || window.speechSynthesis.pending;
      stop();
      unlockAudio();
      const session = playbackSessionRef.current;

      const textToRead = cleanForSpeech(rawText);
      if (!textToRead) return;

      const chunks = splitIntoLifelikeChunks(textToRead);
      if (chunks.length === 0) return;

      const loadedVoices = await waitForVoicesIfNeeded();
      if (playbackSessionRef.current !== session) return;

      if ((!hasSpokenRef.current || !lockedAutoVoiceUriRef.current) && loadedVoices.length > 0) {
        const picked = pickConsistentUSVoice(loadedVoices);
        if (picked) {
          lockedAutoVoiceUriRef.current = picked.voiceURI;
        }
      }

      const pool =
        loadedVoices.length > 0
          ? loadedVoices
          : voicesRef.current.length > 0
            ? voicesRef.current
            : window.speechSynthesis.getVoices();

      const chosenVoice = pickConsistentUSVoice(
        pool,
        selectedVoiceUriRef.current || null,
        lockedAutoVoiceUriRef.current
      );

      if (chosenVoice && !selectedVoiceUriRef.current) {
        lockedAutoVoiceUriRef.current = chosenVoice.voiceURI;
      }

      const speakChunk = (index: number) => {
        if (playbackSessionRef.current !== session) return;
        if (index >= chunks.length) {
          utteranceRef.current = null;
          updateSpeakingId(null);
          return;
        }

        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }

        const utterance = new SpeechSynthesisUtterance(chunks[index]);
        utterance.lang = "en-US";
        utterance.rate = 0.92;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;

        if (chosenVoice) {
          utterance.voice = chosenVoice;
        }

        utteranceRef.current = utterance;
        let didStart = false;

        const isInactivePage =
          typeof navigator !== "undefined" &&
          "userActivation" in navigator &&
          navigator.userActivation &&
          !navigator.userActivation.hasBeenActive;

        const watchdog = window.setTimeout(
          () => {
            if (
              !didStart &&
              playbackSessionRef.current === session &&
              !window.speechSynthesis.speaking
            ) {
              utteranceRef.current = null;
              updateSpeakingId(null);
              if (index === 0) {
                options?.onBlocked?.();
              }
            }
          },
          isInactivePage ? 400 : 2500
        );

        utterance.onstart = () => {
          didStart = true;
          hasSpokenRef.current = true;
          window.clearTimeout(watchdog);
          if (playbackSessionRef.current === session) {
            updateSpeakingId(id);
            if (index === 0) {
              options?.onStarted?.();
            }
          }
        };

        utterance.onend = () => {
          window.clearTimeout(watchdog);
          if (playbackSessionRef.current !== session) return;
          if (index + 1 < chunks.length) {
            speakDelayTimerRef.current = window.setTimeout(() => {
              speakDelayTimerRef.current = null;
              speakChunk(index + 1);
            }, 90);
          } else {
            utteranceRef.current = null;
            updateSpeakingId(null);
          }
        };

        utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
          window.clearTimeout(watchdog);
          if (utteranceRef.current === utterance) {
            utteranceRef.current = null;
          }
          if (playbackSessionRef.current !== session) return;
          updateSpeakingId(null);
          if (
            !didStart &&
            (event.error === "not-allowed" || event.error === "interrupted")
          ) {
            options?.onBlocked?.();
          }
        };

        window.speechSynthesis.speak(utterance);
        window.speechSynthesis.resume();
      };

      if (wasActive) {
        speakDelayTimerRef.current = window.setTimeout(() => {
          speakDelayTimerRef.current = null;
          speakChunk(0);
        }, 50);
      } else {
        speakChunk(0);
      }
    },
    [isSupported, stop, unlockAudio, updateSpeakingId, waitForVoicesIfNeeded]
  );

  return {
    isSupported,
    speakingId,
    loadingId: null as string | null,
    englishVoices,
    selectedVoiceUri,
    setSelectedVoiceUri,
    speak,
    stop,
    unlockAudio,
  };
}
