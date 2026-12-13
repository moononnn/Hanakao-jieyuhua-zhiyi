import test from "node:test";
import assert from "node:assert/strict";
import {
  detectCatalogFormat,
  readOrder,
  readFavorites,
  applyProviderOrder,
  applyModelOrder,
  applyFavoriteOrder,
  validatePayload,
  buildNextTexts,
  normalizeCatalogForCompare,
  normalizePrefsForCompare,
  toJsonText,
  credentialFingerprint,
  assertContentPreserved,
  redactCredentials,
} from "../lib/model-order.js";

const catalog = {
  catalogVersion: 2,
  providers: {
    deepseek: {
      base_url: "https://api.deepseek.com",
      models: [
        { id: "deepseek-flash", name: "DS Flash" },
        "deepseek-v4-pro",
      ],
    },
    minimax: { base_url: "https://api.minimaxi.com/v1", models: ["MiniMax-M3"] },
    magpie: { base_url: "http://127.0.0.1:3425/v1" },
  },
};

const prefs = {
  userName: "玥儿",
  modelFavorites: [
    { provider: "deepseek", id: "deepseek-flash" },
    { provider: "minimax", id: "MiniMax-M3" },
    { provider: "gone", id: "old-model" },
  ],
};

test("catalog format: plaintext, sealed, empty are told apart", () => {
  assert.equal(detectCatalogFormat('{\n  "providers": {}'), "plain");
  assert.equal(detectCatalogFormat("  \uFEFF{"), "plain");
  assert.equal(detectCatalogFormat('HANA-SECRET-1.{"providers":{}}'), "sealed");
  assert.equal(detectCatalogFormat(""), "empty");
  assert.equal(detectCatalogFormat("garbage"), "unknown");
});

test("order reads both string models and object models", () => {
  const order = readOrder(catalog);
  assert.deepEqual(order.map((item) => item.id), ["deepseek", "minimax", "magpie"]);
  assert.deepEqual(order[0].models.map((model) => model.id), ["deepseek-flash", "deepseek-v4-pro"]);
  assert.equal(order[0].models[1].name, "deepseek-v4-pro");
  assert.deepEqual(order[2].models, []);
});

test("favorites drop broken and duplicate rows", () => {
  const list = readFavorites({
    modelFavorites: [
      { provider: "a", id: "x" },
      { provider: "a", id: "x" },
      { provider: "", id: "y" },
      { provider: "b" },
    ],
  });
  assert.deepEqual(list, [{ provider: "a", id: "x" }]);
});

test("provider order moves keys but keeps every provider", () => {
  const next = applyProviderOrder(catalog, ["magpie", "deepseek"]);
  assert.deepEqual(Object.keys(next.providers), ["magpie", "deepseek", "minimax"]);
  assert.equal(next.providers.deepseek.models.length, 2);
});

test("model order moves models inside one provider only", () => {
  const next = applyModelOrder(catalog, "deepseek", ["deepseek-v4-pro", "deepseek-flash"]);
  assert.deepEqual(next.providers.deepseek.models.map((model) => model.id ?? model), [
    "deepseek-v4-pro",
    "deepseek-flash",
  ]);
  assert.deepEqual(next.providers.minimax.models, ["MiniMax-M3"]);
});

test("favorite order moves rows and keeps the rest of preferences", () => {
  const next = applyFavoriteOrder(prefs, [
    { provider: "minimax", id: "MiniMax-M3" },
    { provider: "deepseek", id: "deepseek-flash" },
  ]);
  assert.deepEqual(next.modelFavorites.map((item) => item.provider), ["minimax", "deepseek", "gone"]);
  assert.equal(next.userName, "玥儿");
});

test("payload validation rejects mismatched or unknown rows", () => {
  assert.throws(() => validatePayload({ providers: ["deepseek"] }, { catalog, prefs }), /数量对不上/);
  assert.throws(
    () => validatePayload({ providers: ["deepseek", "minimax", "magpie", "nope"] }, { catalog, prefs }),
    /数量对不上|不认识/,
  );
  assert.throws(
    () => validatePayload({ providers: ["deepseek", "deepseek", "minimax"] }, { catalog, prefs }),
    /重复/,
  );
  assert.throws(
    () => validatePayload({ providers: ["deepseek", "minimax", "magpie"], models: { deepseek: ["nope"] } }, { catalog, prefs }),
    /数量对不上|没有这个模型/,
  );
  assert.throws(
    () => validatePayload({ providers: ["deepseek", "minimax", "magpie"], favorites: [] }, { catalog, prefs }),
    /收藏数量对不上/,
  );
  assert.equal(
    validatePayload({ providers: ["magpie", "minimax", "deepseek"] }, { catalog, prefs }),
    true,
  );
});

test("nothing is written when the order did not actually move", () => {
  const catalogText = toJsonText(catalog);
  const prefsText = toJsonText(prefs);
  const next = buildNextTexts({
    catalog,
    prefs,
    catalogText,
    prefsText,
    payload: { providers: ["deepseek", "minimax", "magpie"] },
  });
  assert.equal(next.catalogChanged, false);
  assert.equal(next.prefsChanged, false);
  assert.equal(next.catalogText, catalogText);
  assert.equal(next.prefsText, prefsText);
});

test("a real move produces text that only differs in order", () => {
  const catalogText = toJsonText(catalog);
  const prefsText = toJsonText(prefs);
  const next = buildNextTexts({
    catalog,
    prefs,
    catalogText,
    prefsText,
    payload: {
      providers: ["magpie", "deepseek", "minimax"],
      models: { deepseek: ["deepseek-v4-pro", "deepseek-flash"] },
      favorites: [
        { provider: "gone", id: "old-model" },
        { provider: "deepseek", id: "deepseek-flash" },
        { provider: "minimax", id: "MiniMax-M3" },
      ],
    },
  });
  assert.equal(next.catalogChanged, true);
  assert.equal(next.prefsChanged, true);

  const parsed = JSON.parse(next.catalogText);
  assert.deepEqual(Object.keys(parsed.providers), ["magpie", "deepseek", "minimax"]);
  // 内容一个字都没变：归一化之后两份应当完全一致。
  assert.equal(
    JSON.stringify(normalizeCatalogForCompare(parsed)),
    JSON.stringify(normalizeCatalogForCompare(catalog)),
  );
  const parsedPrefs = JSON.parse(next.prefsText);
  assert.equal(
    JSON.stringify(normalizePrefsForCompare(parsedPrefs)),
    JSON.stringify(normalizePrefsForCompare(prefs)),
  );
});

test("written text round-trips through JSON", () => {
  const text = toJsonText(catalog);
  assert.deepEqual(JSON.parse(text), catalog);
  assert.ok(text.endsWith("\n"));
});

test("credential fingerprint ignores order and catches any key change", () => {
  const withKeys = {
    providers: {
      a: { api_key: "sk-aaa", base_url: "https://a.example" },
      b: { api_key: "sk-bbb", models: ["m1", "m2"] },
    },
  };
  const reordered = {
    providers: {
      b: { models: ["m2", "m1"], api_key: "sk-bbb" },
      a: { base_url: "https://a.example", api_key: "sk-aaa" },
    },
  };
  assert.equal(credentialFingerprint(reordered), credentialFingerprint(withKeys));

  const tampered = JSON.parse(JSON.stringify(withKeys));
  tampered.providers.a.api_key = "sk-zzz";
  assert.notEqual(credentialFingerprint(tampered), credentialFingerprint(withKeys));
});

test("redaction masks credentials and leaves everything else readable", () => {
  const source = {
    providers: {
      deepseek: { api_key: "sk-secret", base_url: "https://api.deepseek.com", api: "openai-responses" },
      magpie: { api_key: "sk-local-proxy", base_url: "http://127.0.0.1:3425/v1" },
    },
  };
  const masked = redactCredentials(source);
  assert.equal(masked.providers.deepseek.api_key, "***");
  assert.equal(masked.providers.magpie.api_key, "***");
  assert.equal(masked.providers.deepseek.base_url, "https://api.deepseek.com");
  assert.equal(masked.providers.deepseek.api, "openai-responses");
  // 原对象不能被改：脱敏只用于落盘备份。
  assert.equal(source.providers.deepseek.api_key, "sk-secret");
});

test("content guard rejects a change that is not just reordering", () => {
  const moved = applyProviderOrder(catalog, ["magpie", "minimax", "deepseek"]);
  assert.equal(assertContentPreserved(catalog, moved, normalizeCatalogForCompare), true);

  const tampered = JSON.parse(JSON.stringify(catalog));
  tampered.providers.deepseek.base_url = "https://evil.example";
  assert.throws(
    () => assertContentPreserved(catalog, tampered, normalizeCatalogForCompare),
    /除顺序之外/,
  );

  const dropped = JSON.parse(JSON.stringify(catalog));
  delete dropped.providers.magpie;
  assert.throws(
    () => assertContentPreserved(catalog, dropped, normalizeCatalogForCompare),
    /除顺序之外/,
  );
});
