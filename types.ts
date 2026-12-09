export type Role = "user" | "assistant";

export interface ImageBlock {
  type: "image";
  source: { type: "base64"; media_type: string; data: string };
}

export interface TextBlock {
  type: "text";
  text: string;
}

export type ContentBlock = ImageBlock | TextBlock;

export interface ChatMessage {
  role: Role;
  content: string | ContentBlock[];
}

export interface AnalysisResult {
  language: "en" | "ar";
  docType: string;
  summary: string;
  details: string[];
  medicalCaution: boolean;
}

export interface DisplayMessage {
  role: Role;
  text: string;
}
