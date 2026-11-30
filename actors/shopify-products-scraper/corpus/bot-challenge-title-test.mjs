// c3968 unit test for BOT_CHALLENGE_TITLE_RE. Extracts the regex from src/main.js (never a copy,
// so it cannot drift from what ships) and asserts both directions: every measured/known
// interstitial title matches, and plausible REAL product titles that merely start with one of
// the phrases do not. The false-positive half is the half that matters most and the half no
// billing check can see -- an over-broad pattern silently DROPS legitimate productDetail charges
// instead of mischarging. Run from the actor dir: node corpus/bot-challenge-title-test.mjs
import { readFileSync } from 'fs';
// Pull the LIVE regex out of src/main.js so this test can never drift from what ships.
const src = readFileSync('src/main.js', 'utf8');
const m = src.match(/^const BOT_CHALLENGE_TITLE_RE = (\/.*\/i);$/m);
if (!m) { console.log('FAIL: could not extract BOT_CHALLENGE_TITLE_RE from src/main.js'); process.exit(1); }
const RE = eval(m[1]);
const must = ['Just a moment...','Just a moment','Verify your browser','Verifying your connection...','Verification of your browser','Verify your identity','Attention Required! | Cloudflare','Access denied','Access to this page has been denied','Checking your browser before accessing','Are you human?','One more step','Please wait...','Verifying your browser'];
const mustNot = ['Magic Spoon Cereal - Magic Mystery Bundle','Just A Moment Candle | Soy Wax','Access All Areas Backpack','Please Wait Here Doormat','Human Made Tee','Allbirds Wool Runner','One More Step Hiking Boot','Wool Runner Mizzle | Allbirds'];
let bad = 0;
for (const t of must) if (!RE.test(t)) { console.log('MISS (should match):', JSON.stringify(t)); bad++; }
for (const t of mustNot) if (RE.test(t)) { console.log('FALSE POSITIVE (should NOT match):', JSON.stringify(t)); bad++; }
console.log(bad === 0 ? `OK: ${must.length}/${must.length} interstitial titles matched, ${mustNot.length}/${mustNot.length} plausible real product titles correctly NOT matched` : `${bad} FAILURE(S)`);
process.exit(bad === 0 ? 0 : 1);
