const fillBtn = document.getElementById('fill-btn');
const saveBtn = document.getElementById('save-btn');
const resultEl = document.getElementById('result');
const autoFillToggle = document.getElementById('auto-fill-toggle');
const optionsLink = document.getElementById('options-link');
const aiFillBtn = document.getElementById('ai-fill-btn');

aiFillBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab || !tab.id) return;

  aiFillBtn.disabled = true;
  resultEl.textContent = 'Agent working (can take a minute; closing this popup is fine)...';
  try {
    const r = await chrome.tabs.sendMessage(tab.id, { type: 'AI_FILL' });
    resultEl.textContent = r.error
      ? r.error
      : `Filled ${r.filledCount} from saved values, ${r.aiCount} by agent; ${r.skipped} left for you.`;
  } catch (err) {
    resultEl.textContent = 'No fillable form found on this page.';
  } finally {
    aiFillBtn.disabled = false;
  }
});

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

fillBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab || !tab.id) return;

  resultEl.textContent = 'Filling...';
  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'FILL_PAGE' });
    const count = response ? response.filledCount : 0;
    resultEl.textContent = count > 0 ? `Filled ${count} field${count === 1 ? '' : 's'}.` : 'No matching fields found.';
  } catch (err) {
    resultEl.textContent = 'Could not run on this page.';
  }
});

saveBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab || !tab.id) return;

  resultEl.textContent = 'Scanning...';
  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'SCRAPE_PAGE' });
    const mappings = (response && response.mappings) || [];
    if (mappings.length === 0) {
      resultEl.textContent = 'No filled-in fields found.';
      return;
    }
    await chrome.storage.local.set({ pendingSave: { mappings, capturedAt: Date.now() } });
    await chrome.windows.create({
      url: chrome.runtime.getURL('src/review.html'),
      type: 'popup',
      width: 680,
      height: 720,
    });
    window.close();
  } catch (err) {
    resultEl.textContent = 'Could not run on this page.';
  }
});

autoFillToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ autoFillEnabled: autoFillToggle.checked });
});

optionsLink.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

chrome.storage.sync.get('autoFillEnabled').then(({ autoFillEnabled }) => {
  autoFillToggle.checked = Boolean(autoFillEnabled);
});
