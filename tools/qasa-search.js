// Run on a Qasa results page (/find-home?...) via chrome-devtools evaluate_script with
// sourcePath=<this file>, filePath=data/search/<name>.json. Reads the cards already on the page; loads nothing.
async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 40 && !/[\d,]+ homes?\b/.test(document.querySelector('main')?.innerText || ''); i++) await wait(300);
  const text = document.querySelector('main')?.innerText || '';
  const num = s => +(s || '').replace(/[^\d.]/g, '') || null;
  const seen = new Set(), cards = [];
  for (const a of document.querySelectorAll('main a[href*="/home/"]')) {
    const id = a.href.match(/\/home\/(\d+)/)?.[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const lines = a.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    const info = lines.find(l => /\brooms?\b/.test(l) && l.includes('·')) || '';
    const at = lines.indexOf(info);
    cards.push({
      id, url: `https://qasa.com/se/en/home/${id}`,
      title: lines[at - 1] || null,
      type: info.split('·')[0]?.trim() || null,
      rooms: num(info.match(/([\d.]+) rooms?/)?.[1]),
      m2: num(info.match(/([\d.]+) m²/)?.[1]),
      start: lines[at + 1] || null, end: lines[at + 2] || null,
      monthly: num(lines.find(l => /^SEK/.test(l))),
    });
  }
  const pages = [...document.querySelectorAll('main a[href*="page="]')].map(a => +new URL(a.href).searchParams.get('page'));
  return {
    url: location.href, fetched_at: new Date().toISOString(),
    total: num(text.match(/([\d,]+) homes?\b/)?.[1]),
    page: +(new URL(location.href).searchParams.get('page') || 1), pages: Math.max(1, ...pages), cards,
  };
}
