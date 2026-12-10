// Plan 88 (Matthew, call of 2026-12-11: "these longevity reports are not a replacement for a health assessment with a
// health professional … ask AI to kind of word it properly"): the terms say what the free check's tick says.
// DRAFT WORDS: legal wording is Matthew's; this does not merge before his written yes to the exact words.
// Run: node --test tests/  (tests/ is not copied into _site, so it is never served).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "terms.html"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
const text = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const PARAGRAPH = "Not a health assessment. The longevity check and the longevity reports are not a health assessment and do not " +
  "replace one with a health professional. We do not examine you, and we do not check your answers for signs of illness. " +
  "Before you start, you confirm that you understand this. If you have any health concern, or any of the warning signs we " +
  "list for information, please contact a health professional, or make sure you are already under the care of one. " +
  "In an emergency, call your local emergency number.";

test('"Not Medical Advice Disclaimer" ends with the "Not a health assessment" paragraph, and the page says it once', () => {
  const from = html.indexOf("Not Medical Advice Disclaimer</h2>");
  assert.ok(from > 0, "the section is there");
  const section = html.slice(from, html.indexOf("<h2", from));
  const paragraphs = [...section.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]));
  assert.equal(paragraphs.at(-1), PARAGRAPH);
  assert.equal(text(html).split("Not a health assessment.").length - 1, 1);
});

// Story 2, its own commit so Matthew can refuse it alone: the terms stop calling the product a health assessment.
test("the service description calls the product longevity and health tracking, not a health assessment", () => {
  const page = text(html);
  assert.ok(page.includes("HealthDataLab is a longevity and health-tracking platform"));
  assert.ok(page.includes("Consumer-facing longevity reports"));
  assert.ok(!page.includes("a health assessment and tracking platform"));
  assert.ok(!page.includes("Consumer-facing health assessment reports"));
});
