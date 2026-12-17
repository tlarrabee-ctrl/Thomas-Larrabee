import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function joinTranscriptParts(parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function useSpeechRecognition(onTranscript: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldListenRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const committedTextRef = useRef("");
  const currentSessionTextRef = useRef("");
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const isSupported = getSpeechRecognitionCtor() !== null;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(
    (discardPending = false) => {
      shouldListenRef.current = false;
      clearRestartTimer();
      const rec = recognitionRef.current;
      if (rec) {
        if (discardPending) {
          rec.onresult = null;
          rec.onerror = null;
          rec.onend = null;
          try {
            rec.abort();
          } catch {
            // Ignore abort errors
          }
          recognitionRef.current = null;
        } else {
          try {
            rec.stop();
          } catch {
            // Ignore stop errors if already stopped
          }
        }
      }
      setIsListening(false);
    },
    [clearRestartTimer]
  );

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      clearRestartTimer();
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore abort errors on unmount
        }
      }
    };
  }, [clearRestartTimer]);

  const startSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !shouldListenRef.current) return;

    if (recognitionRef.current) {
      recognitionRef.current.onresult = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }

    currentSessionTextRef.current = "";

    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (shouldListenRef.current) {
        setIsListening(true);
        setSpeechError(null);
      }
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (!shouldListenRef.current) return;

      const sessionSegments: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        const segment = event.results[i][0]?.transcript ?? "";
        if (segment.trim()) {
          sessionSegments.push(segment);
        }
      }

      const sessionText = joinTranscriptParts(sessionSegments);
      currentSessionTextRef.current = sessionText;

      const fullText = joinTranscriptParts([
        committedTextRef.current,
        sessionText,
      ]);

      if (fullText) {
        onTranscriptRef.current(fullText);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        shouldListenRef.current = false;
        setIsListening(false);
        setSpeechError(
          "Please allow microphone access in your browser to speak."
        );
      } else if (event.error === "audio-capture") {
        shouldListenRef.current = false;
        setIsListening(false);
        setSpeechError("No microphone was found. Please check your device.");
      } else if (event.error === "no-speech") {
        // Student may simply be pausing to think; keep listening until they stop.
      } else if (event.error !== "aborted" && !shouldListenRef.current) {
        setIsListening(false);
        setSpeechError("Could not hear clearly. Please try again or type.");
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;

      if (currentSessionTextRef.current) {
        committedTextRef.current = joinTranscriptParts([
          committedTextRef.current,
          currentSessionTextRef.current,
        ]);
        currentSessionTextRef.current = "";
      }

      if (shouldListenRef.current) {
        // Browser ended continuous recognition after a pause; seamlessly keep listening
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          if (shouldListenRef.current) {
            startSession();
          }
        }, 120);
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      shouldListenRef.current = false;
      setIsListening(false);
      setSpeechError("Could not start microphone. Please try again.");
    }
  }, [clearRestartTimer]);

  const startListening = useCallback(
    (initialText = "") => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setSpeechError(
          "Voice typing is not supported in this browser. Please type your message."
        );
        return;
      }

      clearRestartTimer();
      setSpeechError(null);
      committedTextRef.current = initialText.trim();
      currentSessionTextRef.current = "";
      shouldListenRef.current = true;
      setIsListening(true);
      startSession();
    },
    [clearRestartTimer, startSession]
  );

  const clearSpeechError = useCallback(() => {
    setSpeechError(null);
  }, []);

  return {
    isSupported,
    isListening,
    speechError,
    startListening,
    stopListening,
    clearSpeechError,
  };
}
