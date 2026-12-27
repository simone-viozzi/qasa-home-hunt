// Run inside a Qasa listing page (https://qasa.com/se/en/home/<id>) via chrome-devtools
// evaluate_script with sourcePath=<this file>, filePath=data/raw/<id>.json.
// Returns structured API data + the parts only visible on the page (costs, insights, stops, photos).
async () => {
  const id = location.pathname.match(/home\/(\d+)/)?.[1];
  if (!id) return { error: 'not a listing page: ' + location.href };

  // Wait for the page body to render (the listing is server-rendered, but be safe).
  for (let i = 0; i < 20 && !/Monthly cost|Public transportation/.test(document.querySelector('main')?.innerText || ''); i++)
    await new Promise(r => setTimeout(r, 250));

  const q = `{ home(id: "${id}") {
    id status type shared furnishedFlexible roomCount bedroomCount squareMeters floor buildingFloors
    rent tenantBaseFee monthlyCostCents currency tenantCount buildYear energyClass firsthand rentalType
    publishedAt title description
    traits { type }
    uploads { url type }
    location { latitude longitude route postalCode locality }
    duration { startAsap startOptimal endOptimal endUfn possibilityOfExtension }
    landlord { firstName professional }
  } }`;
  let api = null, api_error = null;
  try {
    const r = await fetch('https://api.qasa.com/graphql', {
      method: 'POST', credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: q }),
    });
    const j = await r.json();
    api = j.data?.home ?? null;
    if (j.errors) api_error = j.errors.map(e => e.message).join(' | ');
  } catch (e) { api_error = String(e); }

  const text = document.querySelector('main')?.innerText || '';
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  const between = (a, b) => {
    const i = lines.indexOf(a); if (i < 0) return [];
    const j = b ? lines.indexOf(b, i + 1) : -1;
    return lines.slice(i + 1, j < 0 ? undefined : j);
  };

  // "Rent" block: Monthly cost / Rent / Service fee / Additional costs / Deposit ...
  const costs_lines = (() => {
    const i = lines.indexOf('Monthly cost'); if (i < 0) return [];
    const end = lines.findIndex((l, k) => k > i && /^(Move in without a deposit|Location|Public transportation)$/.test(l));
    return lines.slice(i, end < 0 ? i + 30 : end);
  })();

  // Exclusive insights: label/value pairs
  const insights_lines = between('Exclusive insights', 'Show all insights');

  // Public transportation: "<stop>", "<n> meters", "<line>"...
  const stops = [];
  let tl = between('Public transportation', 'More homes you might like');
  const cut = tl.indexOf('A second look'); if (cut >= 0) tl = tl.slice(0, cut);
  for (const l of tl) {
    const m = l.match(/^([\d,]+) meters$/);
    if (m && stops.length) stops[stops.length - 1].m = +m[1].replace(',', '');
    else if (/^[0-9]{1,3}[A-Z]?$/.test(l) && stops.length) stops[stops.length - 1].lines.push(l);
    else stops.push({ name: l, m: null, lines: [] });
  }

  const rules_lines = between('House rules and accessibility', 'Dates');

  // Lines under the title: "Apartment · 3.5 rooms · 2 bedrooms · 89 m²", "Partially furnished (flexible) · 1st floor"
  const h1 = document.querySelector('main h1')?.innerText.trim();
  const hi = lines.indexOf(h1);
  const summary_lines = hi >= 0 ? lines.slice(hi + 1, hi + 3).filter(l => l.includes('·') || /furnished/i.test(l)) : [];

  // Page description is the auto-translated one; API description is the original.
  // It sits between the title/summary lines and the "automatically translated" note.
  const descEnd = text.indexOf('This description has been automatically translated');
  let page_description = null;
  if (descEnd > 0) {
    let head = text.slice(0, descEnd);
    const lastSummary = summary_lines[summary_lines.length - 1];
    const k = lastSummary ? head.lastIndexOf(lastSummary) : -1;
    if (k >= 0) head = head.slice(k + lastSummary.length);
    page_description = head.trim();
  }

  // Photos: API uploads first, then any listing image in the DOM (carousel may lazy-load).
  const fromDom = (api?.uploads?.length ? [] : [...document.querySelectorAll('main img')])
    .filter(i => !i.closest('a[href*="/profile/"]') && (i.naturalWidth || 999) > 120)
    .map(i => i.currentSrc || i.src)
    .filter(s => /qasa-static|img\.qasa\.se/.test(s) && !/\/\d{2,3}x\d{2,3}\/smart\/.*avatar|\/(32|48|64|96)x(32|48|64|96)\//.test(s));
  const key = u => (u.match(/img\/([^/?]+\.(?:jpe?g|png|webp))/i) || [, u])[1];
  const seen = new Set(), photos = [];
  for (const u of [...(api?.uploads || []).map(x => x.url), ...fromDom]) {
    if (!u) continue; const k = key(u); if (seen.has(k)) continue; seen.add(k); photos.push(u);
  }

  return {
    id, url: location.href.split('?')[0], fetched_at: new Date().toISOString(),
    api, api_error,
    page: { title: h1, summary_lines, costs_lines, insights_lines, stops, rules_lines, page_description, photos },
  };
}
