export type MessageRole = "user" | "model";

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  isVoice?: boolean;
}

export interface ParsedMessage {
  mainText: string;
  tips: string[];
}
