import type { ReactNode } from "react";
import { Lightbulb, Loader2, Square, Volume2 } from "lucide-react";
import type { ChatMessage } from "../types/chat";
import {
  detectTipLanguage,
  parseProfessorMessage,
} from "../utils/parseMessage";
import { TeacherAvatar } from "./TeacherAvatar";

interface ChatBubbleProps {
  message: ChatMessage;
  speakingId: string | null;
  loadingSpeechId: string | null;
  speechSupported: boolean;
  onSpeak: (id: string, text: string, lang?: string) => void;
}

function renderFormattedText(text: string): ReactNode[] {
  // Safely render **bold** spans without innerHTML
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-slate-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

export function ChatBubble({
  message,
  speakingId,
  loadingSpeechId,
  speechSupported,
  onSpeak,
}: ChatBubbleProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-blue-700 text-white px-5 py-3.5 shadow-xs">
          <p className="text-[18px] leading-[1.55] whitespace-pre-line break-words">
            {message.text}
          </p>
        </div>
      </div>
    );
  }

  const { mainText, tips } = parseProfessorMessage(message.text);
  const mainSpeechId = `${message.id}-main`;
  const isSpeakingMain = speakingId === mainSpeechId;
  const isLoadingMain = loadingSpeechId === mainSpeechId;

  return (
    <div className="flex items-start gap-3 sm:gap-3.5">
      <TeacherAvatar size="sm" className="mt-1 hidden sm:block" />

      <div className="max-w-[92%] sm:max-w-[82%] rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-5 py-4 shadow-xs">
        <div className="flex items-center gap-2.5 mb-2 sm:hidden">
          <TeacherAvatar size="sm" />
          <span className="text-sm font-semibold text-slate-700">
            Professor English
          </span>
        </div>

        <p className="text-[18px] leading-[1.6] text-slate-900 whitespace-pre-line break-words">
          {renderFormattedText(mainText)}
        </p>

        {speechSupported && mainText && (
          <div className="mt-3.5">
            <button
              type="button"
              onClick={() => onSpeak(mainSpeechId, mainText, "en-US")}
              aria-label={
                isSpeakingMain || isLoadingMain
                  ? "Stop reading message"
                  : "Listen to Professor English"
              }
              className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl text-[15px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                isSpeakingMain
                  ? "bg-blue-700 text-white hover:bg-blue-800"
                  : "bg-slate-100 text-slate-800 hover:bg-slate-200 border border-slate-200"
              }`}
            >
              {isLoadingMain ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 text-blue-700" />
                  <span>Loading...</span>
                </>
              ) : isSpeakingMain ? (
                <>
                  <Square className="w-4 h-4 fill-current shrink-0" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-5 h-5 shrink-0 text-blue-700" />
                  <span>Listen</span>
                </>
              )}
            </button>
          </div>
        )}

        {tips.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100 space-y-3">
            {tips.map((tip, index) => {
              const tipSpeechId = `${message.id}-tip-${index}`;
              const isSpeakingTip = speakingId === tipSpeechId;
              const isLoadingTip = loadingSpeechId === tipSpeechId;
              const tipLang = detectTipLanguage(tip);

              return (
                <div
                  key={tipSpeechId}
                  className="flex flex-col gap-2"
                >
                  <div className="flex items-start gap-2 text-[15px] text-slate-500 italic leading-relaxed">
                    <Lightbulb
                      className="w-4 h-4 text-amber-500 shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <span className="whitespace-pre-line break-words">
                      {tip}
                    </span>
                  </div>

                  {speechSupported && (
                    <div>
                      <button
                        type="button"
                        onClick={() => onSpeak(tipSpeechId, tip, tipLang)}
                        aria-label={
                          isSpeakingTip || isLoadingTip
                            ? "Stop reading tip"
                            : "Listen to tip"
                        }
                        className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                          isSpeakingTip
                            ? "bg-slate-800 text-white"
                            : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200"
                        }`}
                      >
                        {isLoadingTip ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-slate-500" />
                            <span>Loading...</span>
                          </>
                        ) : isSpeakingTip ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                            <span>Stop tip</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-4 h-4 shrink-0 text-slate-500" />
                            <span>Listen to tip</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
