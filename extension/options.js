const t = document.getElementById('t'), p = document.getElementById('p');
chrome.storage.local.get(['token', 'port']).then(v => { t.value = v.token || ''; p.value = v.port || 8765; });
document.getElementById('s').onclick = () => chrome.storage.local.set({ token: t.value.trim(), port: Number(p.value) });
