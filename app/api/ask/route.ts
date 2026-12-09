import { NextRequest, NextResponse } from "next/server";
import { callClaude } from "@/lib/anthropic";
import { SYSTEM_PROMPT } from "@/lib/prompt";
import type { ChatMessage } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const { history, question } = (await req.json()) as {
      history?: ChatMessage[];
      question?: string;
    };

    if (!history || !question) {
      return NextResponse.json(
        { error: "Missing history or question" },
        { status: 400 }
      );
    }

    // The route itself holds no session state — the client resends the full
    // conversation (including the original image block from turn 1) on every
    // request, since the Anthropic API forgets everything between calls.
    const updatedHistory: ChatMessage[] = [
      ...history,
      { role: "user", content: question },
    ];

    const reply = await callClaude(SYSTEM_PROMPT, updatedHistory);
    updatedHistory.push({ role: "assistant", content: reply });

    return NextResponse.json({ reply, history: updatedHistory });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
