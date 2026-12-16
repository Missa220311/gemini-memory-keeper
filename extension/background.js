chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'openOptions') {
    chrome.runtime.openOptionsPage(() => {
      if (chrome.runtime.lastError) {
        sendResponse({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        sendResponse({ ok: true });
      }
    });
    return true;
  }
  return false;
});
