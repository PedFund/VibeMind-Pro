import assert from "node:assert/strict";
import { test } from "node:test";
import { chatJsonWithWikiVibe, chatWithWikiVibe, transcribeAudio, wikiVibeAudioConfigured, wikiVibeConfigured } from "../src/lib/wikivibe.ts";

const messages = [{ role: "user", content: "Как проходит обучение?" }];
const system = "Отвечай по материалам ВайбМайнд.";

function configure(t, model = "test-chat-model") {
  const keyBefore = process.env.WIKIVIBE_API_KEY;
  const modelBefore = process.env.WIKIVIBE_CHAT_MODEL;
  process.env.WIKIVIBE_API_KEY = "mock-wikivibe-key";
  process.env.WIKIVIBE_CHAT_MODEL = model;
  t.after(() => {
    if (keyBefore === undefined) delete process.env.WIKIVIBE_API_KEY;
    else process.env.WIKIVIBE_API_KEY = keyBefore;
    if (modelBefore === undefined) delete process.env.WIKIVIBE_CHAT_MODEL;
    else process.env.WIKIVIBE_CHAT_MODEL = modelBefore;
  });
}

test("the widget sends only the configured model to the WikiVibe endpoint", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.wikivibe.dev/v1/chat/completions");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer mock-wikivibe-key");
    assert.deepEqual(JSON.parse(init.body), {
      model: "test-chat-model",
      messages: [{ role: "system", content: system }, ...messages],
      max_tokens: 650,
      stream: false,
    });
    return Response.json({ choices: [{ message: { content: " Очно или онлайн. " } }] });
  });
  assert.equal(wikiVibeConfigured(), true);
  assert.equal(await chatWithWikiVibe(messages, system), "Очно или онлайн.");
  assert.equal(fetch.mock.callCount(), 1);
});

test("missing model keeps the widget closed without sending a request", async (t) => {
  configure(t, "");
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected request"));
  assert.equal(wikiVibeConfigured(), false);
  await assert.rejects(chatWithWikiVibe(messages, system), /not configured/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("an upstream rejection exposes only the status and triggers no fallback", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("mock-wikivibe-key", { status: 429 }));
  await assert.rejects(chatWithWikiVibe(messages, system), { message: "WikiVibe: HTTP 429" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("an empty upstream reply triggers the widget's unavailable state", async (t) => {
  configure(t);
  t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content: " " } }] }));
  await assert.rejects(chatWithWikiVibe(messages, system), /returned no text/);
});

test("diagnostics uses the selected model and its token limit on the JSON retry", async (t) => {
  configure(t, "diagnostics-model");
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.wikivibe.dev/v1/chat/completions");
    bodies.push(JSON.parse(init.body));
    const content = bodies.length === 1 ? '{"ok":false}' : '{"ok":true}';
    return Response.json({ choices: [{ message: { content } }] });
  });
  const result = await chatJsonWithWikiVibe(messages, system, (value) => {
    assert.equal(value.ok, true);
    return value;
  }, { maxTokens: 3000 });
  assert.deepEqual(result, { ok: true });
  assert.equal(bodies.length, 2);
  for (const body of bodies) {
    assert.equal(body.model, "diagnostics-model");
    assert.equal(body.max_tokens, 3000);
    assert.deepEqual(body.response_format, { type: "json_object" });
  }
});

test("audio is opt-in and uses its manually selected WikiVibe model", async (t) => {
  configure(t);
  const before = process.env.WIKIVIBE_AUDIO_MODEL;
  delete process.env.WIKIVIBE_AUDIO_MODEL;
  t.after(() => {
    if (before === undefined) delete process.env.WIKIVIBE_AUDIO_MODEL;
    else process.env.WIKIVIBE_AUDIO_MODEL = before;
  });
  const audio = new Blob([new Uint8Array([1, 2])], { type: "audio/wav" });
  const fetch = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.wikivibe.dev/v1/chat/completions");
    const request = JSON.parse(init.body);
    assert.equal(request.model, "selected-audio-model");
    assert.deepEqual(request.messages[0].content[1], {
      type: "input_audio", input_audio: { data: "AQI=", format: "wav" },
    });
    return Response.json({ choices: [{ message: { content: "Текст записи" } }] });
  });
  assert.equal(wikiVibeAudioConfigured(), false);
  await assert.rejects(transcribeAudio(audio, "speech.wav"), /not configured/);
  assert.equal(fetch.mock.callCount(), 0);
  process.env.WIKIVIBE_AUDIO_MODEL = "selected-audio-model";
  assert.equal(wikiVibeAudioConfigured(), true);
  assert.equal(await transcribeAudio(audio, "speech.wav"), "Текст записи");
  assert.equal(fetch.mock.callCount(), 1);
});
