// Run on https://qasa.com/se/en/messages via chrome-devtools evaluate_script with sourcePath=<this file>,
// filePath=data/messages/<date>.json. Reads every conversation that has text and is NOT unread (opening an unread
// one marks it as read; those are listed under "unread" instead). Types and sends nothing.
async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rows = () => [...document.querySelectorAll('button')].filter(b => /rooms? · /.test(b.innerText));
  for (let i = 0; i < 50 && !rows().length; i++) await wait(300);
  await wait(1000);
  const out = { fetched_at: new Date().toISOString(), conversations: [], unread: [] };
  const n = rows().length;
  for (let k = 0; k < n; k++) {
    const row = rows()[k];
    const lines = row.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    if (/The home has been removed|signed the lease/.test(row.innerText)) continue;
    if (lines.some(l => /^\d{1,2}$/.test(l))) { out.unread.push(lines.slice(0, 3)); continue; }  // unread counter
    const before = location.pathname;
    row.click();
    for (let i = 0; i < 40 && location.pathname === before; i++) await wait(150);
    await wait(2500);
    const items = [...document.querySelectorAll('main [class*="group/item"]')];
    const messages = [];
    let when = null;
    for (const it of items) {
      // the timestamp sits next to the first message of a group
      const stamp = [...it.parentElement.children].filter(c => c !== it && !c.className.includes?.('group/item'))
        .map(c => c.innerText.trim()).find(t => /\d{1,2}:\d{2}$/.test(t) && t.length < 40);
      if (stamp) when = stamp;
      const text = [...it.querySelectorAll('p')].map(p => p.innerText).join('\n').trim();
      const us = it.className.includes('items-end');
      const read = us && /\nRead$/.test(text);  // Qasa's read receipt, not our text
      if (text) messages.push({ when, from: us ? 'us' : 'landlord', text: read ? text.replace(/\s*\nRead$/, '') : text, ...(us ? { read } : {}) });
    }
    const home = [...document.querySelectorAll('main a[href*="/home/"]')].map(a => a.href.match(/home\/(\d+)/)?.[1]).find(Boolean);
    out.conversations.push({ conversation: location.pathname.match(/messages\/(\d+)/)?.[1], qasa_id: home, row: lines.slice(0, 2), messages });
  }
  return out;
}
