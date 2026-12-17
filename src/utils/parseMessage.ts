import type { ParsedMessage } from "../types/chat";

/**
 * Removes emoji characters so messages and spoken audio never contain emojis.
 */
export function stripEmojis(text: string): string {
  return text
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

/**
 * Splits a Professor English message into the main spoken message
 * and any [[tip]]...[[/tip]] blocks, stripping all [[tip]] tags and emojis.
 */
export function parseProfessorMessage(rawText: string): ParsedMessage {
  const tips: string[] = [];
  const tipRegex = /\[\[tip\]\]([\s\S]*?)(?:\[\[\/tip\]\]|$)/gi;

  let mainText = rawText.replace(tipRegex, (_match, inner: string) => {
    const cleaned = stripEmojis(
      inner.replace(/\[\[(?:\/?(?:t(?:i(?:p\]?)?)?)?)?$/i, "")
    );
    if (cleaned.length > 0) {
      tips.push(cleaned);
    }
    return "";
  });

  // Strip any stray or partial [[tip]] / [[/tip]] tags so users never see raw tags
  mainText = mainText
    .replace(/\[\[\/?tip\]\]/gi, "")
    .replace(/\[\[(?:\/?(?:t(?:i(?:p\]?)?)?)?)?$/i, "");

  // Collapse 3+ consecutive newlines down to 2, remove emojis, and trim
  mainText = stripEmojis(mainText.replace(/\n{3,}/g, "\n\n"));

  return {
    mainText,
    tips,
  };
}

/**
 * Strips [[tip]] blocks, simple markdown bold markers (**text**), and emojis,
 * and normalizes punctuation for natural, lifelike spoken phrasing.
 */
export function cleanForSpeech(text: string): string {
  return stripEmojis(
    text
      .replace(/\[\[tip\]\][\s\S]*?(?:\[\[\/tip\]\]|$)/gi, "")
      .replace(/\[\[\/?tip\]\]/gi, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?;:]|$)/g, "$1$2")
      .replace(/\*([^*\n]+)\*/g, "$1")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/^\s*#{1,6}\s+/gm, "")
      .replace(/^\s*[-*•]\s+/gm, "")
      .replace(/_{2,}/g, " blank ")
      .replace(/_/g, " ")
      .replace(/-{3,}/g, " blank ")
      .replace(/\s*—\s*|--/g, ", ")
      .replace(/\be\.g\.,?\s*/gi, "for example, ")
      .replace(/\bi\.e\.,?\s*/gi, "that is, ")
      .replace(/([A-Za-z0-9])\s*\/\s*(?=[A-Za-z0-9])/g, "$1 or ")
      .replace(/\s*\/\s*/g, " or ")
      .replace(/\s*&\s*/g, " and ")
      .replace(/\s*\+\s*/g, " and ")
      .replace(/\s*=\s*/g, " is ")
      .replace(/\s*->\s*|\s*=>\s*/g, ", ")
      .replace(/[“”"]/g, "")
      .replace(/\(\s*/g, ", ")
      .replace(/\s*\)/g, ", ")
      .replace(/:\s+/g, ", ")
      .replace(/;\s*/g, ", ")
      .replace(/\.{3}|…/g, ", ")
      .replace(/([A-Za-z0-9])\s*\n+/g, "$1. ")
      .replace(/\n+/g, " ")
      .replace(/,\s*,+/g, ",")
      .replace(/\s+([,.!?])/g, "$1")
      .replace(/[ \t]{2,}/g, " ")
  ).trim();
}

/**
 * Detects if a tip is written in Spanish or Portuguese so TTS uses the right accent.
 */
export function detectTipLanguage(tipText: string): string {
  const lower = tipText.trim().toLowerCase();
  if (lower.startsWith("en español:") || lower.startsWith("en espanol:")) {
    return "es-US";
  }
  if (lower.startsWith("em português:") || lower.startsWith("em portugues:")) {
    return "pt-BR";
  }
  return "en-US";
}
