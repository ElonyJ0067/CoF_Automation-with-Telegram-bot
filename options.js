const DEFAULT_TEMPLATE = `Hi {{name}},

I came across your profile on CoFoundersLab and would love to connect. Let me know if you're open to a quick chat!`;

const KEYS = {
  pageFrom: 'pageFrom',
  pageTo: 'pageTo',
  delaySeconds: 'delaySeconds',
  template: 'template',
  savedTemplates: 'savedTemplates',
  beforeNextPageSeconds: 'beforeNextPageSeconds',
  pageReadyInitialSeconds: 'pageReadyInitialSeconds',
  pageReadyTimeoutSeconds: 'pageReadyTimeoutSeconds',
  delayJitterOn: 'delayJitterOn',
  retryMissedOn: 'retryMissedOn',
  scrollBeforeConnectMs: 'scrollBeforeConnectMs',
  afterConnectClickMs: 'afterConnectClickMs',
  messageInputWaitMs: 'messageInputWaitMs',
  afterCloseModalMs: 'afterCloseModalMs',
  newMemberCheckInterval: 'newMemberCheckInterval',
  messagesCheckInterval: 'messagesCheckInterval',
};

const DEFAULTS = {
  pageFrom: 7,
  pageTo: 20,
  delaySeconds: 30,
  beforeNextPageSeconds: 2,
  pageReadyInitialSeconds: 0.5,
  pageReadyTimeoutSeconds: 15,
  delayJitterOn: true,
  retryMissedOn: true,
  scrollBeforeConnectMs: 150,
  afterConnectClickMs: 400,
  messageInputWaitMs: 300,
  afterCloseModalMs: 100,
  newMemberCheckInterval: 30,
  messagesCheckInterval: 5,
};

async function load() {
  const data = await chrome.storage.sync.get([
    KEYS.pageFrom,
    KEYS.pageTo,
    KEYS.delaySeconds,
    KEYS.template,
    KEYS.savedTemplates,
    KEYS.beforeNextPageSeconds,
    KEYS.pageReadyInitialSeconds,
    KEYS.pageReadyTimeoutSeconds,
    KEYS.delayJitterOn,
    KEYS.retryMissedOn,
    KEYS.scrollBeforeConnectMs,
    KEYS.afterConnectClickMs,
    KEYS.messageInputWaitMs,
    KEYS.afterCloseModalMs,
    KEYS.newMemberCheckInterval,
    KEYS.messagesCheckInterval,
  ]);
  
  const localData = await chrome.storage.local.get([
    'telegramBotToken',
    'telegramChatId',
  ]);
  
  document.getElementById('pageFrom').value = data.pageFrom ?? DEFAULTS.pageFrom;
  document.getElementById('pageTo').value = data.pageTo ?? DEFAULTS.pageTo;
  document.getElementById('delaySeconds').value = data.delaySeconds ?? DEFAULTS.delaySeconds;
  document.getElementById('beforeNextPageSeconds').value = data.beforeNextPageSeconds ?? DEFAULTS.beforeNextPageSeconds;
  document.getElementById('pageReadyInitialSeconds').value = data.pageReadyInitialSeconds ?? DEFAULTS.pageReadyInitialSeconds;
  document.getElementById('pageReadyTimeoutSeconds').value = data.pageReadyTimeoutSeconds ?? DEFAULTS.pageReadyTimeoutSeconds;
  document.getElementById('delayJitterOn').checked = data.delayJitterOn !== false;
  document.getElementById('retryMissedOn').checked = data.retryMissedOn !== false;
  document.getElementById('scrollBeforeConnectMs').value = data.scrollBeforeConnectMs ?? DEFAULTS.scrollBeforeConnectMs;
  document.getElementById('afterConnectClickMs').value = data.afterConnectClickMs ?? DEFAULTS.afterConnectClickMs;
  document.getElementById('messageInputWaitMs').value = data.messageInputWaitMs ?? DEFAULTS.messageInputWaitMs;
  document.getElementById('afterCloseModalMs').value = data.afterCloseModalMs ?? DEFAULTS.afterCloseModalMs;
  document.getElementById('newMemberCheckInterval').value = data.newMemberCheckInterval ?? DEFAULTS.newMemberCheckInterval;
  document.getElementById('messagesCheckInterval').value = data.messagesCheckInterval ?? DEFAULTS.messagesCheckInterval;
  document.getElementById('template').value = data.template || DEFAULT_TEMPLATE;
  document.getElementById('telegramBotToken').value = localData.telegramBotToken || '';
  document.getElementById('telegramChatId').value = localData.telegramChatId || '';
  renderSavedTemplates(data.savedTemplates || {});
}

function renderSavedTemplates(saved) {
  const list = document.getElementById('templateList');
  const names = Object.keys(saved);
  if (names.length === 0) {
    list.innerHTML = '<p class="hint">No saved templates yet. Save one below.</p>';
    return;
  }
  list.innerHTML = names
    .map(
      (name) => `
    <div class="template-item" data-name="${escapeAttr(name)}">
      <span class="name">${escapeHtml(name)}</span>
      <div class="btns">
        <button type="button" class="use">Use</button>
        <button type="button" class="delete">Delete</button>
      </div>
    </div>
  `
    )
    .join('');
  list.querySelectorAll('.template-item').forEach((el) => {
    const name = el.dataset.name;
    el.querySelector('.use').addEventListener('click', () => useTemplate(name));
    el.querySelector('.delete').addEventListener('click', () => deleteTemplate(name));
  });
}

function escapeAttr(s) {
  return s.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

async function useTemplate(name) {
  const { savedTemplates = {} } = await chrome.storage.sync.get(KEYS.savedTemplates);
  const text = savedTemplates[name];
  if (text) {
    document.getElementById('template').value = text;
    await chrome.storage.sync.set({ [KEYS.template]: text });
    showStatus('Template applied.', true);
  }
}

async function deleteTemplate(name) {
  const { savedTemplates = {} } = await chrome.storage.sync.get(KEYS.savedTemplates);
  delete savedTemplates[name];
  await chrome.storage.sync.set({ [KEYS.savedTemplates]: savedTemplates });
  renderSavedTemplates(savedTemplates);
  showStatus('Template deleted.', true);
}

function showStatus(message, saved = false) {
  const el = document.getElementById('status');
  el.textContent = message;
  el.classList.toggle('saved', !!saved);
  setTimeout(() => (el.textContent = ''), 3000);
}

function parseNum(id, min, max, fallback) {
  const raw = parseFloat(document.getElementById(id).value);
  const n = Number.isFinite(raw) ? raw : fallback;
  return Math.max(min, Math.min(max, n));
}

document.getElementById('save').addEventListener('click', async () => {
  const pageFrom = Math.max(1, parseInt(document.getElementById('pageFrom').value, 10) || 1);
  const pageTo = Math.max(1, parseInt(document.getElementById('pageTo').value, 10) || 1);
  const delaySeconds = parseNum('delaySeconds', 0, 300, 30);
  const beforeNextPageSeconds = parseNum('beforeNextPageSeconds', 0, 30, 2);
  const pageReadyInitialSeconds = parseNum('pageReadyInitialSeconds', 0, 5, 0.5);
  const pageReadyTimeoutSeconds = parseNum('pageReadyTimeoutSeconds', 0, 60, 15);
  const delayJitterOn = document.getElementById('delayJitterOn').checked;
  const retryMissedOn = document.getElementById('retryMissedOn').checked;
  const scrollBeforeConnectMs = parseNum('scrollBeforeConnectMs', 0, 2000, 150);
  const afterConnectClickMs = parseNum('afterConnectClickMs', 0, 2000, 400);
  const messageInputWaitMs = parseNum('messageInputWaitMs', 0, 2000, 300);
  const afterCloseModalMs = parseNum('afterCloseModalMs', 0, 2000, 100);
  const newMemberCheckInterval = parseNum('newMemberCheckInterval', 1, 1440, 30);
  const messagesCheckInterval = parseNum('messagesCheckInterval', 1, 1440, 5);
  const template = document.getElementById('template').value.trim();
  const telegramBotToken = document.getElementById('telegramBotToken').value.trim();
  const telegramChatId = document.getElementById('telegramChatId').value.trim();
  
  await chrome.storage.sync.set({
    [KEYS.pageFrom]: pageFrom,
    [KEYS.pageTo]: pageTo,
    [KEYS.delaySeconds]: delaySeconds,
    [KEYS.beforeNextPageSeconds]: beforeNextPageSeconds,
    [KEYS.pageReadyInitialSeconds]: pageReadyInitialSeconds,
    [KEYS.pageReadyTimeoutSeconds]: pageReadyTimeoutSeconds,
    [KEYS.delayJitterOn]: delayJitterOn,
    [KEYS.retryMissedOn]: retryMissedOn,
    [KEYS.scrollBeforeConnectMs]: scrollBeforeConnectMs,
    [KEYS.afterConnectClickMs]: afterConnectClickMs,
    [KEYS.messageInputWaitMs]: messageInputWaitMs,
    [KEYS.afterCloseModalMs]: afterCloseModalMs,
    [KEYS.newMemberCheckInterval]: newMemberCheckInterval,
    [KEYS.messagesCheckInterval]: messagesCheckInterval,
    [KEYS.template]: template || DEFAULT_TEMPLATE,
  });
  
  await chrome.storage.local.set({
    telegramBotToken: telegramBotToken,
    telegramChatId: telegramChatId,
  });
  
  showStatus('Settings saved.', true);
});

document.getElementById('restoreDefaults').addEventListener('click', async () => {
  document.getElementById('pageFrom').value = DEFAULTS.pageFrom;
  document.getElementById('pageTo').value = DEFAULTS.pageTo;
  document.getElementById('delaySeconds').value = DEFAULTS.delaySeconds;
  document.getElementById('beforeNextPageSeconds').value = DEFAULTS.beforeNextPageSeconds;
  document.getElementById('pageReadyInitialSeconds').value = DEFAULTS.pageReadyInitialSeconds;
  document.getElementById('pageReadyTimeoutSeconds').value = DEFAULTS.pageReadyTimeoutSeconds;
  document.getElementById('delayJitterOn').checked = DEFAULTS.delayJitterOn;
  document.getElementById('retryMissedOn').checked = DEFAULTS.retryMissedOn;
  document.getElementById('scrollBeforeConnectMs').value = DEFAULTS.scrollBeforeConnectMs;
  document.getElementById('afterConnectClickMs').value = DEFAULTS.afterConnectClickMs;
  document.getElementById('messageInputWaitMs').value = DEFAULTS.messageInputWaitMs;
  document.getElementById('afterCloseModalMs').value = DEFAULTS.afterCloseModalMs;
  document.getElementById('newMemberCheckInterval').value = DEFAULTS.newMemberCheckInterval;
  document.getElementById('messagesCheckInterval').value = DEFAULTS.messagesCheckInterval;
  document.getElementById('template').value = DEFAULT_TEMPLATE;
  document.getElementById('telegramBotToken').value = '';
  document.getElementById('telegramChatId').value = '';
  
  await chrome.storage.sync.set({
    [KEYS.pageFrom]: DEFAULTS.pageFrom,
    [KEYS.pageTo]: DEFAULTS.pageTo,
    [KEYS.delaySeconds]: DEFAULTS.delaySeconds,
    [KEYS.beforeNextPageSeconds]: DEFAULTS.beforeNextPageSeconds,
    [KEYS.pageReadyInitialSeconds]: DEFAULTS.pageReadyInitialSeconds,
    [KEYS.pageReadyTimeoutSeconds]: DEFAULTS.pageReadyTimeoutSeconds,
    [KEYS.delayJitterOn]: DEFAULTS.delayJitterOn,
    [KEYS.retryMissedOn]: DEFAULTS.retryMissedOn,
    [KEYS.scrollBeforeConnectMs]: DEFAULTS.scrollBeforeConnectMs,
    [KEYS.afterConnectClickMs]: DEFAULTS.afterConnectClickMs,
    [KEYS.messageInputWaitMs]: DEFAULTS.messageInputWaitMs,
    [KEYS.afterCloseModalMs]: DEFAULTS.afterCloseModalMs,
    [KEYS.newMemberCheckInterval]: DEFAULTS.newMemberCheckInterval,
    [KEYS.messagesCheckInterval]: DEFAULTS.messagesCheckInterval,
    [KEYS.template]: DEFAULT_TEMPLATE,
  });
  
  await chrome.storage.local.set({
    telegramBotToken: '',
    telegramChatId: '',
  });
  
  renderSavedTemplates((await chrome.storage.sync.get(KEYS.savedTemplates)).savedTemplates || {});
  showStatus('Defaults restored.', true);
});

// Clear seen profiles button
document.getElementById('clearSeenProfiles').addEventListener('click', async () => {
  if (confirm('Clear all seen profiles? New member monitor will treat all profiles as new.')) {
    await chrome.storage.local.set({ seenProfiles: {} });
    showStatus('Seen profiles cleared.', true);
  }
});

// View contact history button
document.getElementById('viewContactHistory').addEventListener('click', async () => {
  const { contactHistory = [] } = await chrome.storage.local.get('contactHistory');
  
  if (contactHistory.length === 0) {
    alert('No contact history yet.');
    return;
  }
  
  const lines = [`Total contacts: ${contactHistory.length}\n\nRecent 50:\n`];
  const recent = contactHistory.slice(0, 50);
  recent.forEach((c, i) => {
    const date = new Date(c.timestamp).toLocaleString();
    lines.push(`${i + 1}. ${c.name} - ${date} (${c.source})`);
  });
  
  alert(lines.join('\n'));
});

document.getElementById('saveTemplate').addEventListener('click', async () => {
  const nameInput = document.getElementById('newTemplateName');
  const name = nameInput.value.trim();
  if (!name) {
    showStatus('Enter a template name.');
    return;
  }
  const template = document.getElementById('template').value.trim();
  const { savedTemplates = {} } = await chrome.storage.sync.get(KEYS.savedTemplates);
  savedTemplates[name] = template || DEFAULT_TEMPLATE;
  await chrome.storage.sync.set({
    [KEYS.savedTemplates]: savedTemplates,
    [KEYS.template]: template,
  });
  renderSavedTemplates(savedTemplates);
  nameInput.value = '';
  showStatus('Template saved.', true);
});

load();

// Test Telegram Alert button
document.getElementById('testTelegram').addEventListener('click', async () => {
  const telegramBotToken = document.getElementById('telegramBotToken').value.trim();
  const telegramChatId = document.getElementById('telegramChatId').value.trim();
  
  if (!telegramBotToken || !telegramChatId) {
    showStatus('Please enter both Bot Token and Chat ID first.');
    return;
  }
  
  try {
    const response = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: telegramChatId,
        text: '🧪 Test Alert from CoFoundersLab Extension\n\nTelegram integration is working correctly!',
      }),
    });
    
    if (response.ok) {
      showStatus('Test alert sent successfully!', true);
    } else {
      const error = await response.text();
      showStatus(`Test failed: ${error}`);
    }
  } catch (e) {
    showStatus(`Test failed: ${e.message}`);
  }
});

// Clear seen conversations button
document.getElementById('clearSeenConversations').addEventListener('click', async () => {
  if (confirm('Clear all seen conversations? Messages Monitor will treat all conversations as new.')) {
    await chrome.storage.local.set({ seenConversations: {} });
    showStatus('Seen conversations cleared.', true);
  }
});