// Relays AI-mode requests to the local agent bridge (bridge/agent_bridge.py).
// Done here, not in the content script, so requests carry the extension's Origin, which the bridge requires.
const BRIDGE = 'http://127.0.0.1:8765';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'BRIDGE') return false;
  fetch(BRIDGE + message.path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message.body),
  })
    .then(async (res) => {
      const data = await res.json();
      sendResponse(res.ok ? data : { error: data.error || `bridge HTTP ${res.status}` });
    })
    .catch(() => sendResponse({ error: 'Bridge not running: python bridge/agent_bridge.py' }));
  return true;
});
