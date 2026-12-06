// generated cycle 4256 -- free prediction for substack-scraper varied_test.
// htmlToText / countWords / isBodyTruncated are COPIED VERBATIM from
// actors/substack-scraper/src/main.js (no retyping) so the prediction uses the Actor's own logic.
import * as cheerio from '/root/agent/actors/substack-scraper/node_modules/cheerio/dist/esm/index.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

function htmlToText(html) {
  if (!html) return null;
  const $ = cheerio.load(html);
  $('script, style').remove();
  $('p, div, br, li, h1, h2, h3, h4, h5, h6, blockquote').after('\n');
  return $.root().text().replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() || null;
}

const BODY_COMPLETE_RATIO = 0.9;
// Absolute floor so a short post whose tokenisation differs slightly from Substack's isn't flagged
// (smallest real preview shortfall measured: 1185 words).
const BODY_SHORTFALL_MIN_WORDS = 50;

function countWords(text) {
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

function isBodyTruncated(bodyText, bodyWordCount, declaredWordCount) {
  if (!bodyText) return true;
  if (typeof declaredWordCount !== 'number' || !Number.isFinite(declaredWordCount) || declaredWordCount <= 0) return false;
  const shortfall = declaredWordCount - bodyWordCount;
  return shortfall >= BODY_SHORTFALL_MIN_WORDS && bodyWordCount < declaredWordCount * BODY_COMPLETE_RATIO;
}



for (const path of process.argv.slice(2)) {
  const full = JSON.parse(readFileSync(path, 'utf8'));
  const bodyHtml = full.body_html || null;
  const bodyText = htmlToText(bodyHtml) ?? (full.truncated_body_text || null);
  const declared = full.wordcount ?? null;
  const bwc = countWords(bodyText);
  console.log(JSON.stringify({
    slug: full.slug, id: full.id, audience: full.audience, declaredWordCount: declared,
    bodyWordCount: bwc, ratio: declared ? +(bwc / declared).toFixed(4) : null,
    bodyTruncated: isBodyTruncated(bodyText, bwc, declared),
    bodyHtmlLen: bodyHtml ? bodyHtml.length : null,
    bodyHtmlSha256: bodyHtml ? createHash('sha256').update(bodyHtml).digest('hex').slice(0, 16) : null,
    bodyTextSha256: bodyText ? createHash('sha256').update(bodyText).digest('hex').slice(0, 16) : null,
  }));
}
