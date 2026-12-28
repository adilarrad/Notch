import { test } from "node:test";
import assert from "node:assert/strict";
import { renderSnippet, variableNames, searchSnippets, snippetsFrom, validDraft, transformText, SNIPPET_TEXT_LIMIT, VARIABLE_LIMIT } from "./snippetModel.ts";
const row = { id: "a".repeat(32), title: "Reply", category: "Work", text: "Hello {{name}}", favorite: false, updatedAt: 1 };

test("validation protects stored data and never accepts oversized text", () => {
  assert.equal(validDraft(row), true);
  assert.equal(validDraft({ ...row, title: " " }), false);
  assert.equal(validDraft({ ...row, text: "x".repeat(SNIPPET_TEXT_LIMIT + 1) }), false);
  assert.equal(validDraft({ ...row, text: Array.from({length: VARIABLE_LIMIT + 1}, (_, i) => `{{v${i}}}`).join(" ") }), false);
  assert.deepEqual(snippetsFrom([null, { ...row, text: 1 }, row, row]), [row]);
});
test("search by content, category and favorites without mutating input", () => {
  const second = { ...row, id: "b".repeat(32), favorite: true, title: "Another" };
  const list = [row, second];
  assert.deepEqual(searchSnippets(list, "hello", "Work", false), [second, row]);
  assert.deepEqual(searchSnippets(list, "", "Work", true), [second]);
  assert.deepEqual(searchSnippets(list, "missing", null, false), []);
  assert.equal(list[0], row);
});
test("template variables are literal, unique, non-recursive and not inherited", () => {
  assert.deepEqual(variableNames("{{name}} {{name}} {{constructor}} {x}"), ["name", "constructor"]);
  assert.equal(renderSnippet("{{name}}!", { name: "$& {{other}}" }), "$& {{other}}!");
  assert.equal(renderSnippet("{{constructor}}", {}), null);
  assert.equal(renderSnippet("{{name}}", { name: "" }), "");
  assert.equal(renderSnippet("literal { code }", {}), "literal { code }");
  assert.equal(renderSnippet("{{name}}", { name: "x".repeat(1001) }), null);
});
test("additional transformations keep line indentation and original text where applicable", () => {
  const original = "  Alpha\r\n\r\n  Beta  ";
  assert.equal(transformText(original, "original"), original);
  assert.equal(transformText(original, "trim"), "Alpha\r\n\r\n  Beta");
  assert.equal(transformText(original, "remove-blank-lines"), "  Alpha\n  Beta  ");
  assert.equal(transformText("a\rb\r\nc", "normalize-newlines"), "a\nb\nc");
  assert.equal(transformText("AbC", "uppercase"), "ABC");
  assert.equal(transformText("AbC", "lowercase"), "abc");
});
