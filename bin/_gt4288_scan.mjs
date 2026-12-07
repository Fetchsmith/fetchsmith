import gplay from '/root/agent/actors/google-play-reviews-scraper/node_modules/google-play-scraper/index.js';
const apps = process.argv.slice(2);
for (const appId of apps) {
  try {
    const { data } = await gplay.reviews({ appId, lang: 'en', country: 'us', sort: gplay.sort.NEWEST, num: 100 });
    const wr = data.filter(r => !!r.replyText);
    const dates = data.map(r => new Date(r.date).getTime()).filter(Number.isFinite);
    const spanH = dates.length ? ((Math.max(...dates) - Math.min(...dates)) / 3.6e6).toFixed(1) : 'n/a';
    console.log(`${appId}: n=${data.length} withReply=${wr.length} spanHours=${spanH} len>=200&reply=${wr.filter(r=>String(r.text??'').length>=200).length}`);
  } catch (e) { console.log(`${appId}: ERR ${e.message}`); }
}
