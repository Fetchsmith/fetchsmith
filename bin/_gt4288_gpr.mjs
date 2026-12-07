// cycle 4288 varied_test ground truth for google-play-reviews-scraper.
// Replicates the Actor's single gplay.reviews() fetch (src/main.js:733) and re-applies the
// never-live-exercised filter trio (replyFilter + minThumbsUp + minReviewLength, main.js:251-254)
// independently, BEFORE any billable Apify run. Usage: node _gt4288_gpr.mjs <appId> [num]
import gplay from '/root/agent/actors/google-play-reviews-scraper/node_modules/google-play-scraper/index.js';

const appId = process.argv[2];
const num = Number(process.argv[3] ?? 100);
const { data } = await gplay.reviews({ appId, lang: 'en', country: 'us', sort: gplay.sort.NEWEST, num });

const withReply = data.filter((r) => !!r.replyText);
console.log(`${appId}: fetched=${data.length} withReply=${withReply.length}`);
const thumbs = {};
for (const r of withReply) {
  const t = Number(r.thumbsUp ?? 0);
  thumbs[t] = (thumbs[t] ?? 0) + 1;
}
console.log('  replyText rows by thumbsUp:', JSON.stringify(thumbs));
for (const minThumbsUp of [1, 2, 3, 5]) {
  for (const minReviewLength of [100, 200, 300]) {
    const keep = withReply.filter((r) => Number(r.thumbsUp ?? 0) >= minThumbsUp
      && String(r.text ?? '').length >= minReviewLength);
    console.log(`  hasReply + minThumbsUp>=${minThumbsUp} + len>=${minReviewLength} -> ${keep.length}`);
  }
}
if (process.argv[4] === '--dump') {
  const minThumbsUp = Number(process.argv[5]);
  const minReviewLength = Number(process.argv[6]);
  const keep = withReply.filter((r) => Number(r.thumbsUp ?? 0) >= minThumbsUp
    && String(r.text ?? '').length >= minReviewLength);
  console.log(`DUMP hasReply + thumbs>=${minThumbsUp} + len>=${minReviewLength}: ${keep.length} row(s)`);
  for (const r of keep.sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    console.log(JSON.stringify({ id: r.id, score: r.score, thumbsUp: r.thumbsUp, len: String(r.text ?? '').length, date: r.date, version: r.version, user: r.userName }));
  }
}
