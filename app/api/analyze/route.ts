import { NextRequest, NextResponse } from "next/server";
import { callClaude } from "@/lib/anthropic";
import { SYSTEM_PROMPT } from "@/lib/prompt";
import type { ChatMessage, AnalysisResult } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const { imageBase64, mediaType } = (await req.json()) as {
      imageBase64?: string;
      mediaType?: string;
    };

    if (!imageBase64 || !mediaType) {
      return NextResponse.json(
        { error: "Missing imageBase64 or mediaType" },
        { status: 400 }
      );
    }

    // Turn 1: single-pass multimodal inference — joint OCR, language detection,
    // and plain-language summarization in one Claude call (no separate OCR step).
    const history: ChatMessage[] = [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: mediaType, data: imageBase64 },
          },
          { type: "text", text: "Please read and summarize this photo for me." },
        ],
      },
    ];

    const raw = await callClaude(SYSTEM_PROMPT, history);

    // Keep the raw assistant turn in history so /api/ask can retain image
    // context across calls, even though the Anthropic API itself is stateless.
    history.push({ role: "assistant", content: raw });

    let result: AnalysisResult;
    try {
      const cleaned = raw.replace(/```json|```/g, "").trim();
      result = JSON.parse(cleaned) as AnalysisResult;
    } catch {
      // Fallback handling for malformed/non-JSON model output.
      result = {
        language: "en",
        docType: "Document",
        summary: raw,
        details: [],
        medicalCaution: false,
      };
    }

    return NextResponse.json({ result, history });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
