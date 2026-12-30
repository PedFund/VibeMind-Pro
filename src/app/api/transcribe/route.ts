import { NextRequest, NextResponse } from "next/server";
import { transcribeAudio, wikiVibeAudioConfigured } from "@/lib/wikivibe";

export const runtime = "nodejs";
export const maxDuration = 60;

export function GET() {
  return NextResponse.json({ available: wikiVibeAudioConfigured() }, { headers: { "Cache-Control": "no-store" } });
}

/** Заголовку content-length верить нельзя — проверяем реальный размер файла. */
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

/**
 * POST /api/transcribe (multipart: audio)
 * Распознавание речи через настроенную аудиомодель WikiVibe.
 */
export async function POST(req: NextRequest) {
  if (!wikiVibeAudioConfigured()) {
    return NextResponse.json({ error: "Голосовой ввод недоступен. Введите текст вручную." }, { status: 503 });
  }
  try {
    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) {
      return NextResponse.json(
        { error: "Аудиозапись не получена. Попробуйте еще раз или введите текст вручную." },
        { status: 400 }
      );
    }

    if (audio.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Запись слишком длинная. Попробуйте сказать короче или введите текст вручную." },
        { status: 413 }
      );
    }

    const filename =
      audio instanceof File && audio.name ? audio.name : "recording.wav";
    const text = await transcribeAudio(audio, filename);

    return NextResponse.json({ text });
  } catch (e) {
    console.error("[transcribe]", e);
    return NextResponse.json(
      {
        error:
          "Не удалось распознать речь. Пожалуйста, введите текст вручную — это займет минуту.",
      },
      { status: 502 }
    );
  }
}
