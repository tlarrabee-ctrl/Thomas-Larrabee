import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import {
  AlertCircle,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ChatBubble } from "./components/ChatBubble";
import { TeacherAvatar } from "./components/TeacherAvatar";
import { TeacherSidebar } from "./components/TeacherSidebar";
import { useSpeechRecognition } from "./hooks/useSpeechRecognition";
import { useSpeechSynthesis } from "./hooks/useSpeechSynthesis";
import type { ChatMessage } from "./types/chat";
import { parseProfessorMessage } from "./utils/parseMessage";
import {
  extractStudentFactsFromMessage,
  formatStudentFactsNote,
  type StudentFacts,
} from "./utils/studentNotes";

const INITIAL_GREETING =
  "Thank you for coming to my class. I am here to help you learn and practice English. If you have any questions, please ask. Let's begin with some simple conversation. How are you? What's your name?";

const FRIENDLY_BUSY_MESSAGE =
  "Professor English is busy. Please wait 10 seconds and try again.";

function createInitialMessages(): ChatMessage[] {
  return [
    {
      id: "initial-greeting",
      role: "model",
      text: INITIAL_GREETING,
    },
  ];
}

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>(createInitialMessages);
  const [inputText, setInputText] = useState("");
  const [lastInputWasVoice, setLastInputWasVoice] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [autoRead, setAutoRead] = useState(true);

  const autoReadRef = useRef(autoRead);
  autoReadRef.current = autoRead;

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const hasAttemptedInitialSpeakRef = useRef(false);
  const pendingInitialGreetingRef = useRef(false);
  const studentFactsRef = useRef<StudentFacts>({});
  const chatSessionRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  const {
    isSupported: speechSynthesisSupported,
    speakingId,
    loadingId: loadingSpeechId,
    englishVoices,
    selectedVoiceUri,
    setSelectedVoiceUri,
    speak,
    stop: stopSpeaking,
    unlockAudio,
  } = useSpeechSynthesis();

  const {
    isSupported: speechRecognitionSupported,
    isListening,
    speechError,
    startListening,
    stopListening,
    clearSpeechError,
  } = useSpeechRecognition((transcript) => {
    setInputText(transcript);
    setLastInputWasVoice(true);
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (
      hasAttemptedInitialSpeakRef.current ||
      !speechSynthesisSupported ||
      !autoReadRef.current
    ) {
      return;
    }

    hasAttemptedInitialSpeakRef.current = true;
    pendingInitialGreetingRef.current = true;

    const handleFirstInteraction = (event: Event) => {
      if (
        event.type === "pointerdown" &&
        event.target instanceof Element &&
        event.target.closest("button")
      ) {
        return;
      }
      removeListeners();
      if (pendingInitialGreetingRef.current && autoReadRef.current) {
        pendingInitialGreetingRef.current = false;
        void speak("initial-greeting-main", INITIAL_GREETING, "en-US");
      }
    };

    const removeListeners = () => {
      window.removeEventListener("pointerdown", handleFirstInteraction, true);
      window.removeEventListener("keydown", handleFirstInteraction, true);
    };

    window.addEventListener("pointerdown", handleFirstInteraction, true);
    window.addEventListener("keydown", handleFirstInteraction, true);

    void speak("initial-greeting-main", INITIAL_GREETING, "en-US", {
      onStarted: () => {
        pendingInitialGreetingRef.current = false;
        removeListeners();
      },
      onBlocked: () => {
        pendingInitialGreetingRef.current = true;
      },
    });

    return () => {
      removeListeners();
    };
  }, [speechSynthesisSupported, speak]);

  const sendConversation = async (
    nextMessages: ChatMessage[],
    isVoiceInput: boolean,
    studentNotes: string
  ) => {
    const session = chatSessionRef.current;
    setIsLoading(true);
    setErrorMessage(null);

    const recentMessages = nextMessages.slice(-16).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const attemptRequest = async (): Promise<string> => {
      const controller = new AbortController();
      activeAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);
      const streamingId = `model-${Date.now()}`;
      let hasAddedStreamingBubble = false;

      const upsertStreamingBubble = (text: string) => {
        if (chatSessionRef.current !== session) return;
        if (!hasAddedStreamingBubble) {
          hasAddedStreamingBubble = true;
          setMessages((prev) => [
            ...prev,
            { id: streamingId, role: "model", text },
          ]);
        } else {
          setMessages((prev) =>
            prev.map((m) => (m.id === streamingId ? { ...m, text } : m))
          );
        }
      };

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
          },
          body: JSON.stringify({
            messages: recentMessages,
            isVoiceInput,
            studentNotes,
          }),
          signal: controller.signal,
        });

        const contentType = response.headers.get("content-type") ?? "";
        if (
          !response.ok ||
          !contentType.includes("text/event-stream") ||
          !response.body
        ) {
          const rawBody = await response.text();
          let data: { reply?: string; error?: string } = {};
          try {
            data = JSON.parse(rawBody) as typeof data;
          } catch {
            throw new Error(FRIENDLY_BUSY_MESSAGE);
          }

          if (!response.ok || !data.reply) {
            throw new Error(data.error || FRIENDLY_BUSY_MESSAGE);
          }

          upsertStreamingBubble(data.reply);
          return `${streamingId}::${data.reply}`;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let accumulatedText = "";
        let finalReply: string | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (chatSessionRef.current !== session) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const eventBlock of events) {
            for (const line of eventBlock.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              const payload = line.slice(6).trim();
              if (!payload) continue;

              let parsed: {
                delta?: string;
                done?: boolean;
                reply?: string;
                error?: string;
              };
              try {
                parsed = JSON.parse(payload) as typeof parsed;
              } catch {
                continue;
              }

              if (parsed.error) {
                throw new Error(parsed.error);
              }

              if (parsed.delta) {
                accumulatedText += parsed.delta;
                upsertStreamingBubble(accumulatedText);
              }

              if (parsed.done && parsed.reply) {
                finalReply = parsed.reply;
                upsertStreamingBubble(finalReply);
              }
            }
          }
        }

        const resolvedReply = (finalReply ?? accumulatedText).trim();
        if (!resolvedReply) {
          throw new Error(FRIENDLY_BUSY_MESSAGE);
        }

        return `${streamingId}::${resolvedReply}`;
      } catch (err) {
        if (hasAddedStreamingBubble && chatSessionRef.current === session) {
          setMessages((prev) => prev.filter((m) => m.id !== streamingId));
        }
        throw err;
      } finally {
        window.clearTimeout(timeoutId);
        if (activeAbortRef.current === controller) {
          activeAbortRef.current = null;
        }
      }
    };

    try {
      let result: string | null = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (chatSessionRef.current !== session) return;
        try {
          result = await attemptRequest();
          break;
        } catch {
          if (chatSessionRef.current !== session) return;
          if (attempt === 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 3000));
          } else {
            throw new Error(FRIENDLY_BUSY_MESSAGE);
          }
        }
      }

      if (chatSessionRef.current !== session || !result) return;

      const separatorIdx = result.indexOf("::");
      const messageId = result.slice(0, separatorIdx);
      const replyText = result.slice(separatorIdx + 2);

      if (autoReadRef.current && speechSynthesisSupported) {
        const { mainText } = parseProfessorMessage(replyText);
        if (mainText) {
          void speak(`${messageId}-main`, mainText, "en-US");
        }
      }
    } catch {
      if (chatSessionRef.current === session) {
        setErrorMessage(FRIENDLY_BUSY_MESSAGE);
      }
    } finally {
      if (chatSessionRef.current === session) {
        setIsLoading(false);
      }
    }
  };

  const handleSend = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (isLoading) return;
    const rawValue = inputRef.current?.value ?? inputText;
    const trimmed = rawValue.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }

    pendingInitialGreetingRef.current = false;

    if (isListening) {
      stopListening(true);
    }
    clearSpeechError();
    stopSpeaking();

    if (autoReadRef.current && speechSynthesisSupported) {
      unlockAudio();
    }

    const previousModelMsg =
      [...messages].reverse().find((m) => m.role === "model")?.text ?? "";
    studentFactsRef.current = extractStudentFactsFromMessage(
      trimmed,
      previousModelMsg,
      studentFactsRef.current
    );
    const studentNotes = formatStudentFactsNote(studentFactsRef.current);

    const usedVoice = lastInputWasVoice;
    const studentMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: trimmed,
      isVoice: usedVoice,
    };

    const nextMessages = [...messages, studentMessage];
    setMessages(nextMessages);
    setInputText("");
    setLastInputWasVoice(false);

    await sendConversation(nextMessages, usedVoice, studentNotes);
  };

  const handleRetry = async () => {
    if (isLoading) return;
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== "user") return;
    if (autoReadRef.current && speechSynthesisSupported) {
      unlockAudio();
    }
    const studentNotes = formatStudentFactsNote(studentFactsRef.current);
    await sendConversation(messages, Boolean(lastMessage.isVoice), studentNotes);
  };

  const handleStartOver = () => {
    chatSessionRef.current += 1;
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    pendingInitialGreetingRef.current = false;
    studentFactsRef.current = {};
    stopSpeaking();
    if (isListening) {
      stopListening(true);
    }
    clearSpeechError();
    setErrorMessage(null);
    setInputText("");
    setLastInputWasVoice(false);
    setIsLoading(false);
    setMessages(createInitialMessages());
    if (autoReadRef.current && speechSynthesisSupported) {
      void speak("initial-greeting-main", INITIAL_GREETING, "en-US");
    }
    inputRef.current?.focus();
  };

  const handleToggleAutoRead = () => {
    setAutoRead((prev) => {
      const next = !prev;
      if (!next) {
        pendingInitialGreetingRef.current = false;
        stopSpeaking();
      } else {
        unlockAudio();
      }
      return next;
    });
  };

  const handleToggleMicrophone = () => {
    pendingInitialGreetingRef.current = false;
    clearSpeechError();
    if (isListening) {
      stopListening(false);
    } else {
      stopSpeaking();
      startListening(inputText);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleTestVoice = () => {
    void speak(
      "voice-test",
      "Hello! I am Professor English. It is wonderful to practice with you today.",
      "en-US"
    );
  };

  return (
    <div className="h-[100dvh] w-full flex bg-slate-50 text-slate-900 overflow-hidden">
      <TeacherSidebar
        englishVoices={englishVoices}
        selectedVoiceUri={selectedVoiceUri}
        onSelectVoice={(uri) => {
          setSelectedVoiceUri(uri);
          stopSpeaking();
        }}
        onTestVoice={handleTestVoice}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Compact sticky top bar */}
        <header className="h-16 shrink-0 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <TeacherAvatar size="sm" className="lg:hidden" />
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
              Professor English
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {speechSynthesisSupported && (
              <button
                type="button"
                onClick={handleToggleAutoRead}
                aria-pressed={autoRead}
                aria-label={
                  autoRead
                    ? "Turn automatic voice off"
                    : "Turn automatic voice on"
                }
                className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl border text-[14px] sm:text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                  autoRead
                    ? "bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100"
                    : "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {autoRead ? (
                  <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{autoRead ? "Voice On" : "Voice Off"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleStartOver}
              className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[44px] px-3 sm:px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-[14px] sm:text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Start Over</span>
            </button>
          </div>
        </header>

        {/* Scrollable chat conversation area */}
        <main
          className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6"
          aria-live="polite"
        >
          <div className="max-w-3xl mx-auto space-y-5">
            {messages.map((message) => (
              <ChatBubble
                key={message.id}
                message={message}
                speakingId={speakingId}
                loadingSpeechId={loadingSpeechId}
                speechSupported={speechSynthesisSupported}
                onSpeak={(id, text, lang) => {
                  pendingInitialGreetingRef.current = false;
                  void speak(id, text, lang);
                }}
              />
            ))}

            {isLoading && messages[messages.length - 1]?.role === "user" && (
              <div className="flex items-start gap-3 sm:gap-3.5">
                <TeacherAvatar size="sm" className="mt-1 hidden sm:block" />
                <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-5 py-4 shadow-xs">
                  <p className="text-[17px] text-slate-600">
                    Professor English is thinking...
                  </p>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </main>

        {/* Error / Speech warning banner */}
        {(errorMessage || speechError || isListening) && (
          <div className="shrink-0 px-4 sm:px-6 pb-2">
            <div className="max-w-3xl mx-auto space-y-2">
              {isListening && (
                <div
                  role="status"
                  className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-[15px] text-amber-950 font-medium"
                >
                  <span>Listening in English... Tap Stop or Done when finished.</span>
                  <button
                    type="button"
                    onClick={() => stopListening(false)}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-900 text-white text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}

              {speechError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 border border-slate-300 px-4 py-2.5 text-[15px] text-slate-800"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-slate-600 shrink-0" />
                    <span>{speechError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={clearSpeechError}
                    className="text-sm font-semibold text-slate-700 hover:text-slate-900 px-2 py-1 cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-[15px] text-red-900"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-red-700 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRetry()}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom thumb-friendly composer */}
        <footer className="relative z-20 shrink-0 bg-white border-t border-slate-200 px-3 py-3 sm:px-6 sm:py-4">
          <form
            onSubmit={(e) => void handleSend(e)}
            className="max-w-3xl mx-auto flex items-end gap-2.5 sm:gap-3"
          >
            <label htmlFor="student-message-input" className="sr-only">
              Type your message to Professor English
            </label>
            <textarea
              id="student-message-input"
              ref={inputRef}
              rows={1}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                setLastInputWasVoice(false);
              }}
              onInput={(e) => {
                setInputText((e.target as HTMLTextAreaElement).value);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Type your message here..."
              disabled={isLoading}
              className="flex-1 min-w-0 min-h-[48px] sm:min-h-[52px] max-h-32 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3.5 sm:px-4 py-3 text-[17px] sm:text-[18px] leading-snug text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-blue-700 focus:outline-none disabled:opacity-60"
            />

            <button
              type="button"
              onClick={handleToggleMicrophone}
              disabled={isLoading || !speechRecognitionSupported}
              title={
                speechRecognitionSupported
                  ? "Speak in English"
                  : "Voice input not supported in this browser"
              }
              aria-label={
                isListening ? "Stop microphone" : "Speak in English"
              }
              className={`inline-flex items-center justify-center gap-2 min-h-[48px] min-w-[48px] sm:min-h-[52px] sm:px-4 rounded-xl text-[16px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 disabled:cursor-not-allowed ${
                isListening
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="w-5 h-5 shrink-0 pointer-events-none" aria-hidden="true" />
                  <span className="hidden sm:inline pointer-events-none">Stop</span>
                </>
              ) : (
                <>
                  <Mic
                    className="w-5 h-5 shrink-0 text-blue-700 pointer-events-none"
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline pointer-events-none">Speak</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={isLoading}
              aria-label="Send message"
              className={`inline-flex items-center justify-center gap-2 min-h-[48px] sm:min-h-[52px] px-4 sm:px-5 rounded-xl text-white text-[16px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 disabled:cursor-not-allowed ${
                inputText.trim()
                  ? "bg-blue-700 hover:bg-blue-800"
                  : "bg-blue-700/65 hover:bg-blue-700/85"
              }`}
            >
              <Send className="w-5 h-5 shrink-0 pointer-events-none" aria-hidden="true" />
              <span className="pointer-events-none">Send</span>
            </button>
          </form>
        </footer>
      </div>
    </div>
  );
}
