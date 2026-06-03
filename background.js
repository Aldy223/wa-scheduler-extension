// Service Worker - WA Scheduler Extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('WA Scheduler Extension installed!');
});

// Handle notification clicks
chrome.notifications?.onClicked?.addListener((id) => {
  if (id.startsWith('was-')) {
    chrome.tabs.query({ url: 'https://web.whatsapp.com/*' }, (tabs) => {
      if (tabs[0]) chrome.tabs.update(tabs[0].id, { active: true });
    });
  }
});
