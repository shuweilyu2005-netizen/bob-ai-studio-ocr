"use strict";

// Unit tests for the Bob runtime's pure logic. No network or real token is
// used. Run with: node --test tests/test_plugin.js

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "plugin", "main.js"), "utf8");

function loadPlugin(options = {}) {
  const context = {
    $option: options,
    $file: { read: () => ({ mockProbeImage: true }) },
  };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: "main.js" });
  return context;
}

test("cleanToken accepts pasted tokens and strips common wrappers", () => {
  const plugin = loadPlugin();
  const token = "example-token-value";
  assert.equal(plugin.cleanToken(token), token);
  assert.equal(plugin.cleanToken("  " + token + "\n"), token);
  assert.equal(plugin.cleanToken("Bearer " + token), token);
  assert.equal(plugin.cleanToken("token " + token), token);
  assert.equal(plugin.cleanToken('"' + token + '"'), token);
  assert.equal(plugin.cleanToken('Bearer "' + token + '"'), token);
  assert.equal(plugin.cleanToken("   "), "");
});

test("getSelectedModel only accepts built-in compatible models", () => {
  assert.equal(loadPlugin().getSelectedModel(), "PP-OCRv6");
  assert.equal(loadPlugin({ model: "PP-OCRv5" }).getSelectedModel(), "PP-OCRv5");
  assert.equal(loadPlugin({ model: "UnknownModel" }).getSelectedModel(), "PP-OCRv6");
  assert.equal(loadPlugin({ model: " PP-OCRv5 " }).getSelectedModel(), "PP-OCRv5");
});

test("supportLanguages follows the selected model", () => {
  const v6 = loadPlugin({ model: "PP-OCRv6" });
  const v5 = loadPlugin({ model: "PP-OCRv5" });
  assert.ok(v6.supportLanguages().includes("zh-Hans"));
  assert.ok(v6.supportLanguages().includes("en"));
  assert.deepEqual(Array.from(v5.supportLanguages()), ["auto", "zh-Hans", "zh-Hant", "en", "ja"]);
});

test("extractTexts handles single-object and multi-line JSONL responses", () => {
  const plugin = loadPlugin();
  const one = {
    result: {
      ocrResults: [
        { prunedResult: { rec_texts: [" first ", "second", ""] } },
        { prunedResult: { rec_texts: ["third"] } },
      ],
    },
  };
  assert.deepEqual(Array.from(plugin.extractTexts(one)), ["first", "second", "third"]);

  const lines = [
    JSON.stringify(one),
    JSON.stringify({ result: { ocrResults: [{ rec_texts: [" fourth "] }] } }),
  ].join("\n");
  assert.deepEqual(Array.from(plugin.extractTexts(lines)), ["first", "second", "third", "fourth"]);
});

test("extractTexts rejects responses with an unknown shape", () => {
  const plugin = loadPlugin();
  assert.equal(plugin.extractTexts({ result: { layoutParsingResults: [] } }), null);
  assert.equal(plugin.extractTexts("not json"), null);
  assert.equal(plugin.extractTexts(null), null);
});

test("finishSuccess returns only text lines and reports empty results", () => {
  const plugin = loadPlugin();
  let result;
  const state = { settled: false, timerId: null };
  plugin.finishSuccess(state, (value) => { result = value; }, { detectFrom: "en" }, ["hello"]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    result: { from: "en", texts: [{ text: "hello" }] },
  });

  let empty;
  plugin.finishSuccess(
    { settled: false, timerId: null },
    (value) => { empty = value; },
    {},
    []
  );
  assert.equal(empty.error.type, "notFound");
});

test("pluginValidate refuses to run without a user token", () => {
  const plugin = loadPlugin({ apiToken: "" });
  let result;
  plugin.pluginValidate((value) => { result = value; });
  assert.equal(result.result, false);
  assert.equal(result.error.type, "secretKey");
});

test("a retired model falls back to testing the other built-in model without switching automatically", () => {
  const plugin = loadPlugin({ apiToken: "not-a-real-token", model: "PP-OCRv6" });
  const calls = [];
  plugin.runOCRWithModel = (query, completion, model) => {
    calls.push(model);
    if (model === "PP-OCRv6") {
      completion({ error: { modelUnavailable: true, type: "api", message: "model gone" } });
    } else {
      completion({ result: { from: "auto", texts: [{ text: "probe" }] } });
    }
  };
  let result;
  plugin.verifySelectedModel("PP-OCRv6", "not-a-real-token", (value) => { result = value; });
  assert.deepEqual(calls, ["PP-OCRv6", "PP-OCRv5"]);
  assert.equal(result.result, false);
  assert.match(result.error.message, /手动改选为 PP-OCRv5/);
  assert.equal(plugin.getSelectedModel(), "PP-OCRv6");
});

test("non-model errors are reported without probing alternatives", () => {
  const plugin = loadPlugin({ apiToken: "not-a-real-token", model: "PP-OCRv5" });
  const calls = [];
  plugin.runOCRWithModel = (query, completion, model) => {
    calls.push(model);
    completion({ error: { type: "network", message: "offline" } });
  };
  let result;
  plugin.verifySelectedModel("PP-OCRv5", "not-a-real-token", (value) => { result = value; });
  assert.deepEqual(calls, ["PP-OCRv5"]);
  assert.equal(result.result, false);
  assert.equal(result.error.message, "offline");
});
