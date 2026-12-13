import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  modelEntry,
  providersFromCatalog,
  applyProviderNames,
  mergePlan,
  validatePlan,
  buildPlanRecord,
  describePlan,
  handoffMessage,
  planFilePath,
  chatOnlyFavorites,
  payloadOf,
} from "../lib/model-order.js";

const rows = [
  { provider: "deepseek", providerName: "DeepSeek", id: "deepseek-flash", name: "DS Flash" },
  { provider: "deepseek", providerName: "DeepSeek", id: "deepseek-v4-pro", name: "DS Pro" },
  { provider: "minimax", id: "MiniMax-M3" },
  { provider: "openai-codex-oauth", providerName: "OpenAI", id: "gpt-6-luna", name: "GPT-6 Luna" },
];

test("catalog rows group by provider and keep first-seen order", () => {
  const providers = providersFromCatalog(rows);
  assert.deepEqual(providers.map((item) => item.id), ["deepseek", "minimax", "openai-codex-oauth"]);
  assert.deepEqual(providers[0].models.map((model) => model.id), ["deepseek-flash", "deepseek-v4-pro"]);
  // 同一家同一个模型重复出现只算一次。
  assert.equal(providersFromCatalog([...rows, rows[0]])[0].models.length, 2);
});

test("rows without a provider or an id are skipped", () => {
  const providers = providersFromCatalog([
    { provider: "", id: "orphan" },
    { provider: "deepseek" },
    { provider: "deepseek", id: "ok" },
  ]);
  assert.deepEqual(providers.map((item) => item.id), ["deepseek"]);
  assert.deepEqual(providers[0].models.map((model) => model.id), ["ok"]);
});

test("host provider names win over the built-in table", () => {
  const providers = applyProviderNames(providersFromCatalog(rows), rows);
  assert.equal(providers[0].label, "DeepSeek");
  assert.equal(providers[2].label, "OpenAI");
  // 宿主没给名字的，回退到知意自己的通道名表。
  assert.equal(providers[1].label, "MiniMax");
});

test("a saved plan reorders and drops entries that no longer exist", () => {
  const providers = providersFromCatalog(rows);
  const merged = mergePlan(providers, {
    providers: ["minimax", "gone-provider", "deepseek"],
    models: { deepseek: ["deepseek-v4-pro"], minimax: ["gone-model"] },
  });
  // 存过的先按存的来，没存过的接尾巴。
  assert.deepEqual(merged.map((item) => item.id), ["minimax", "deepseek", "openai-codex-oauth"]);
  assert.deepEqual(merged[1].models.map((model) => model.id), ["deepseek-v4-pro", "deepseek-flash"]);
  // 存过的模型全都不在了，就保持目录原样，不能把列表清空。
  assert.deepEqual(merged[0].models.map((model) => model.id), ["MiniMax-M3"]);
});

test("no saved plan means the host order is used as-is", () => {
  const providers = providersFromCatalog(rows);
  const merged = mergePlan(providers, null);
  assert.deepEqual(merged.map((item) => item.id), providers.map((item) => item.id));
});

test("plan validation rejects mismatched, unknown and duplicated entries", () => {
  const providers = providersFromCatalog(rows);
  assert.throws(() => validatePlan({ providers: ["deepseek"] }, providers), /数量对不上/);
  assert.throws(
    () => validatePlan({ providers: ["deepseek", "minimax", "openai-codex-oauth", "nope"] }, providers),
    /数量对不上/,
  );
  assert.throws(
    () => validatePlan({ providers: ["deepseek", "deepseek", "minimax"] }, providers),
    /重复/,
  );
  assert.throws(
    () => validatePlan({ providers: ["deepseek", "minimax", "openai-codex-oauth"], models: { deepseek: ["nope"] } }, providers),
    /数量对不上|没有这个模型/,
  );
  assert.equal(validatePlan({ providers: ["minimax", "deepseek", "openai-codex-oauth"] }, providers), true);
});

test("plan record keeps every provider and its model order", () => {
  const providers = providersFromCatalog(rows);
  const record = buildPlanRecord(providers, {
    providers: ["minimax", "deepseek", "openai-codex-oauth"],
    models: { deepseek: ["deepseek-v4-pro", "deepseek-flash"] },
  }, { savedAt: "2026-12-13T00:00:00.000Z" });

  assert.equal(record.schemaVersion, 1);
  assert.equal(record.savedAt, "2026-12-13T00:00:00.000Z");
  assert.deepEqual(record.providers, ["minimax", "deepseek", "openai-codex-oauth"]);
  assert.deepEqual(record.models.deepseek, ["deepseek-v4-pro", "deepseek-flash"]);
  // 没提交的供应商用目录里的原顺序补上，不能缺。
  assert.deepEqual(record.models.minimax, ["MiniMax-M3"]);
  // 清单里要带能看懂的名字：provider id 与配置文件里的键未必一致。
  assert.equal(record.details.deepseek.label, "DeepSeek");
  assert.deepEqual(Object.keys(record.details), record.providers);
});

test("favorites are validated and carried into the plan record", () => {
  const providers = providersFromCatalog(rows);
  const favorites = [
    { provider: "deepseek", id: "deepseek-flash" },
    { provider: "minimax", id: "MiniMax-M3" },
  ];

  assert.throws(
    () => validatePlan({ providers: ["deepseek", "minimax", "openai-codex-oauth"], favorites: [] }, providers, favorites),
    /收藏数量对不上/,
  );
  assert.throws(
    () => validatePlan(
      { providers: ["deepseek", "minimax", "openai-codex-oauth"], favorites: [{ provider: "nope", id: "x" }, favorites[0]] },
      providers,
      favorites,
    ),
    /收藏里没有这一条/,
  );

  const moved = [favorites[1], favorites[0]];
  assert.equal(validatePlan({ providers: ["deepseek", "minimax", "openai-codex-oauth"], favorites: moved }, providers, favorites), true);

  const record = buildPlanRecord(providers, {
    providers: ["deepseek", "minimax", "openai-codex-oauth"],
    favorites: moved,
  }, { favorites });
  assert.deepEqual(record.favorites, moved);
  assert.match(describePlan(record, providers), /收藏先后/);
});

test("voice, asr and embedding models are kept out of the sortable list", () => {
  const items = [
    { provider: "deepseek", id: "deepseek-flash" },
    { provider: "volcengine-speech", id: "seed-asr-2.0-streaming" },
    { provider: "minimax-voice", id: "speech-2.8-hd" },
    { provider: "siliconflow", id: "BAAI/bge-m3" },
    { provider: "openai", id: "gpt-6-luna" },
  ];
  assert.deepEqual(chatOnlyFavorites(items).map((item) => item.id), ["deepseek-flash", "gpt-6-luna"]);
});

test("non-chat favorites keep their place after the sortable ones", () => {
  const providers = providersFromCatalog(rows);
  const all = [
    { provider: "deepseek", id: "deepseek-flash" },
    { provider: "volcengine-speech", id: "seed-asr-2.0-streaming" },
    { provider: "minimax", id: "MiniMax-M3" },
  ];
  // 页面只提交对话模型的新顺序。
  const record = buildPlanRecord(providers, {
    providers: ["deepseek", "minimax", "openai-codex-oauth"],
    favorites: [all[2], all[0]],
  }, { favorites: all });

  assert.deepEqual(record.favorites.map((item) => item.id), ["MiniMax-M3", "deepseek-flash", "seed-asr-2.0-streaming"]);
});

test("description lists providers and only the providers with several models", () => {
  const providers = providersFromCatalog(rows);
  const record = buildPlanRecord(providers, {
    providers: ["minimax", "deepseek", "openai-codex-oauth"],
    models: { deepseek: ["deepseek-v4-pro", "deepseek-flash"] },
  });
  const text = describePlan(record, providers);
  assert.match(text, /1\. MiniMax/);
  assert.match(text, /DeepSeek: DS Pro \(deepseek-v4-pro\) > DS Flash \(deepseek-flash\)/);
  // 只有一个模型的供应商不单独列一行。
  assert.doesNotMatch(text, /MiniMax: MiniMax-M3/);
});

test("handoff message names the file and forbids touching credentials", () => {
  const providers = providersFromCatalog(rows);
  const record = buildPlanRecord(providers, { providers: ["minimax", "deepseek", "openai-codex-oauth"] });
  const text = handoffMessage(record, providers, "D:/HanaHome/.hanako/app-data/jiegehua-zhiyi/model-order-plan.json");
  assert.match(text, /model-order-plan\.json/);
  assert.match(text, /providers 的键序/);
  assert.match(text, /Key/);
  assert.ok(text.length < 500, "发送通道有 500 字上限");
});

test("plan file path is built from the app data dir", () => {
  assert.equal(planFilePath("D:/data"), path.join("D:/data", "model-order-plan.json"));
  assert.equal(planFilePath(""), "");
});

// 保存成功的回包里没带 favorites（当时拿不到），页面以前就是在这里炸的。
test("payload survives a missing favorites block", () => {
  const providers = providersFromCatalog(rows);
  const payload = payloadOf({ providers, saved: null, planPath: "" });
  assert.equal(payload.ok, true);
  assert.deepEqual(payload.favorites, []);
  assert.equal(payload.favoritesError, "");
  assert.equal(payload.providers.length, 3);
});

test("payload hides voice-only providers and non-chat models", () => {
  const providers = providersFromCatalog([
    ...rows,
    { provider: "volcengine-speech", id: "seed-asr-2.0-streaming" },
    { provider: "siliconflow", id: "BAAI/bge-m3" },
    { provider: "siliconflow", id: "qwen4-max" },
  ]);
  const payload = payloadOf({
    providers,
    favorites: { items: [], chatItems: [{ provider: "deepseek", id: "deepseek-flash" }], error: "" },
  });
  assert.deepEqual(payload.providers.map((item) => item.id), ["deepseek", "minimax", "openai-codex-oauth", "siliconflow"]);
  assert.deepEqual(payload.providers.at(-1).models.map((model) => model.id), ["qwen4-max"]);
  assert.deepEqual(payload.favorites.map((item) => item.id), ["deepseek-flash"]);
});
