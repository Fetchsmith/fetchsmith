// Verifies the run's depth-cap truncation claim is TRUE, not a false alarm: are there
// trio-matching reviews DEEPER than position 100 in com.todoist's NEWEST feed?
import gplay from '/root/agent/actors/google-play-reviews-scraper/node_modules/google-play-scraper/index.js';
const { data } = await gplay.reviews({ appId: 'com.todoist', lang: 'en', country: 'us', sort: gplay.sort.NEWEST, num: 300 });
const ok = (r) => !!r.replyText && Number(r.thumbsUp ?? 0) >= 3 && String(r.text ?? '').length >= 200;
console.log('fetched', data.length);
console.log('matches in positions 1-100 :', data.slice(0, 100).filter(ok).length);
console.log('matches in positions 101+  :', data.slice(100).filter(ok).length);
