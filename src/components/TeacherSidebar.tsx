import { BookOpen, Mic, Volume2 } from "lucide-react";
import { TeacherAvatar } from "./TeacherAvatar";

interface TeacherSidebarProps {
  englishVoices: SpeechSynthesisVoice[];
  selectedVoiceUri: string;
  onSelectVoice: (uri: string) => void;
  onTestVoice: () => void;
}

export function TeacherSidebar({
  englishVoices,
  selectedVoiceUri,
  onSelectVoice,
  onTestVoice,
}: TeacherSidebarProps) {
  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-80 xl:w-96 shrink-0 bg-white border-r border-slate-200 p-6 justify-between overflow-y-auto">
      <div className="space-y-7">
        <div className="flex flex-col items-start gap-4">
          <TeacherAvatar size="lg" />
          <div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Professor English
            </h2>
            <p className="mt-1 text-[15px] text-slate-600 leading-snug">
              Beginner English Conversation · A1 Level
            </p>
            <p className="mt-1 text-[14px] text-slate-500">
              Español and Português welcome
            </p>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5 space-y-4">
          <h3 className="text-[15px] font-semibold text-slate-900">
            How to practice
          </h3>

          <ul className="space-y-4 text-[15px] text-slate-700 leading-relaxed">
            <li className="flex items-start gap-3">
              <Mic
                className="w-5 h-5 text-blue-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Type below or tap <strong>Speak</strong> to talk in English.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <Volume2
                className="w-5 h-5 text-blue-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Professor English reads replies aloud slowly. Tap{" "}
                <strong>Listen</strong> anytime to hear again.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <BookOpen
                className="w-5 h-5 text-blue-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Ask questions about grammar, words, or pronunciation anytime.
              </span>
            </li>
          </ul>
        </div>

        {englishVoices.length > 0 && (
          <div className="border-t border-slate-200 pt-5 space-y-2.5">
            <label
              htmlFor="teacher-voice-select"
              className="block text-[15px] font-semibold text-slate-900"
            >
              Voice
            </label>
            <div className="flex items-center gap-2">
              <select
                id="teacher-voice-select"
                value={selectedVoiceUri}
                onChange={(e) => onSelectVoice(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[14px] text-slate-800 focus:bg-white focus:border-blue-700 focus:outline-none"
              >
                <option value="">Best warm voice (Auto)</option>
                {englishVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onTestVoice}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-[14px] font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Test
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="pt-6 text-[13px] text-slate-500">
        Take your time. Mistakes help you learn.
      </p>
    </aside>
  );
}
