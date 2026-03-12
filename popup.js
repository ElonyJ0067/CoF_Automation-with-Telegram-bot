const statusEl = document.getElementById('status');
const startBtn = document.getElementById('start');
const stopBtn = document.getElementById('stop');

function setStatus(text, type = '') {
  statusEl.textContent = text;
  statusEl.className = 'status ' + type;
}

function setRunning(running, paused = false) {
  startBtn.disabled = running && !paused;
  if (running) {
    stopBtn.textContent = paused ? 'Resume' : 'Stop';
    stopBtn.disabled = false;
    setStatus(paused ? 'Paused' : 'Running…', paused ? 'stopped' : 'running');
  } else {
    stopBtn.textContent = 'Stop';
    stopBtn.disabled = true;
    setStatus('Ready', '');
  }
}

async function updateFromStorage() {
  const { automationRunning, automationPaused } = await chrome.storage.local.get([
    'automationRunning',
    'automationPaused',
  ]);
  setRunning(!!automationRunning, !!automationPaused);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.automationRunning || changes.automationPaused) {
    chrome.storage.local.get(['automationRunning', 'automationPaused'], (data) => {
      setRunning(!!data.automationRunning, !!data.automationPaused);
    });
  }
  if (changes.automationStatus) {
    statusEl.textContent = changes.automationStatus.newValue || statusEl.textContent;
  }
});

startBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.startsWith('https://cofounderslab.com/')) {
    setStatus('Open CoFoundersLab search first.', 'stopped');
    return;
  }
  const url = new URL(tab.url);
  if (!url.pathname.includes('/search')) {
    setStatus('Open a search results page first.', 'stopped');
    return;
  }
  const { pageFrom, pageTo, template, delaySeconds } = await chrome.storage.sync.get([
    'pageFrom',
    'pageTo',
    'template',
    'delaySeconds',
  ]);
  const pageFromNum = Number(pageFrom) ?? 7;
  const pageToNum = Number(pageTo) ?? 20;
  const currentPage = parseInt(url.searchParams.get('page') || '1', 10);
  const targetPage = pageFromNum;
  const needNavigate = targetPage !== currentPage;

  await chrome.storage.local.set({
    automationRunning: true,
    automationPaused: false,
    automationStatus: needNavigate ? 'Opening first page…' : 'Starting…',
    pageFrom: pageFromNum,
    pageTo: pageToNum,
    template: template || 'Hi {{name}},\n\nI would love to connect.',
    delaySeconds: Math.max(0, Number.isFinite(Number(delaySeconds)) ? Number(delaySeconds) : 30),
  });
  await chrome.storage.local.remove(['pausedPage', 'pausedAtIndex']);
  setRunning(true);

  if (needNavigate) {
    await chrome.tabs.update(tab.id, {
      url: `https://cofounderslab.com/search?page=${targetPage}`,
    });
    setStatus('Page loading — automation will start on load.', 'running');
    return;
  }

  try {
    await chrome.tabs.sendMessage(tab.id, { action: 'start' });
  } catch (e) {
    setStatus('Reload the search page and try again.', 'stopped');
    await chrome.storage.local.set({ automationRunning: false });
    setRunning(false);
  }
});

stopBtn.addEventListener('click', async () => {
  const { automationPaused } = await chrome.storage.local.get('automationPaused');
  if (automationPaused) {
    await chrome.storage.local.set({ automationPaused: false, automationStatus: 'Resuming…' });
    setRunning(true, false);
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const { pausedPage } = await chrome.storage.local.get('pausedPage');
    const url = tab?.url || '';
    const onSearch = url.startsWith('https://cofounderslab.com/search');
    const currentPage = onSearch ? parseInt(new URL(url).searchParams.get('page') || '1', 10) : 0;
    if (pausedPage != null && currentPage !== pausedPage && tab?.id) {
      await chrome.tabs.update(tab.id, {
        url: `https://cofounderslab.com/search?page=${pausedPage}`,
      });
      setStatus('Opening page ' + pausedPage + '…', 'running');
      return;
    }
    try {
      if (tab?.id) await chrome.tabs.sendMessage(tab.id, { action: 'resume' });
    } catch (e) {
      setStatus('Reload the search page and try Resume.', 'stopped');
    }
    return;
  }
  await chrome.storage.local.set({
    automationPaused: true,
    automationStatus: 'Pausing…',
  });
  setRunning(true, true);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await chrome.tabs.sendMessage(tab.id, { action: 'stop' });
  } catch (_) {}
});

document.getElementById('dryRun').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const resultEl = document.getElementById('dryResult');
  resultEl.textContent = '';
  if (!tab?.url?.startsWith('https://cofounderslab.com/search')) {
    resultEl.textContent = 'Open a CoFoundersLab search page first (e.g. /search?page=7).';
    return;
  }
  try {
    let res = await chrome.tabs.sendMessage(tab.id, { action: 'dryRun' });
    if (!res && chrome.runtime.lastError) {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      res = await chrome.tabs.sendMessage(tab.id, { action: 'dryRun' });
    }
    if (res && res.error) {
      resultEl.textContent = 'Preview error: ' + res.error + '\nReload the search page (F5) and try again.';
      return;
    }
    if (res && res.count === 0) {
      resultEl.textContent = 'No Connect buttons found on this page.\nCheck the console (F12) for details, or the site HTML may have changed.';
    } else if (res) {
      const lines = [`Found ${res.count} Connect button(s). No messages sent.\n`, 'Names detected:', ...res.names.map((n) => `  • ${n || '(none)'}`)];
      if (res.previews?.length) {
        lines.push('\nFirst message preview:');
        lines.push(res.previews[0]);
      }
      resultEl.textContent = lines.join('\n');
    } else {
      resultEl.textContent = 'Reload the search page (F5) and try Preview again.';
    }
  } catch (e) {
    resultEl.textContent = 'Reload the search page (F5) and try Preview again.';
  }
});

// Session Keeper toggle
document.getElementById('sessionKeeper').addEventListener('change', async (e) => {
  await chrome.storage.sync.set({ sessionKeeperEnabled: e.target.checked });
  updateBackgroundStatus();
});

// New Member Monitor toggle
document.getElementById('newMemberMonitor').addEventListener('change', async (e) => {
  await chrome.storage.sync.set({ newMemberMonitorEnabled: e.target.checked });
  updateBackgroundStatus();
});

// Messages Monitor toggle
document.getElementById('messagesMonitor').addEventListener('change', async (e) => {
  await chrome.storage.sync.set({ messagesMonitorEnabled: e.target.checked });
  updateBackgroundStatus();
});

// View History button
document.getElementById('viewHistory').addEventListener('click', async () => {
  const { contactHistory = [] } = await chrome.storage.local.get('contactHistory');
  
  if (contactHistory.length === 0) {
    alert('No contact history yet.');
    return;
  }
  
  const recent = contactHistory.slice(0, 20);
  const lines = ['Recent Contacts:\n'];
  recent.forEach((c, i) => {
    const date = new Date(c.timestamp).toLocaleString();
    lines.push(`${i + 1}. ${c.name} - ${date} (${c.source})`);
  });
  
  alert(lines.join('\n'));
});

// Check Messages button (for testing)
document.getElementById('checkMessages').addEventListener('click', async () => {
  const btn = document.getElementById('checkMessages');
  btn.disabled = true;
  btn.textContent = 'Checking...';
  
  try {
    await chrome.runtime.sendMessage({ action: 'manualMessagesCheck' });
    btn.textContent = 'Done!';
    setTimeout(() => {
      btn.textContent = 'Check Messages (Test)';
      btn.disabled = false;
      updateBackgroundStatus();
    }, 2000);
  } catch (e) {
    btn.textContent = 'Error';
    setTimeout(() => {
      btn.textContent = 'Check Messages (Test)';
      btn.disabled = false;
    }, 2000);
  }
});

// Check Now button (for testing)
document.getElementById('checkNow').addEventListener('click', async () => {
  const btn = document.getElementById('checkNow');
  btn.disabled = true;
  btn.textContent = 'Checking...';
  
  try {
    await chrome.runtime.sendMessage({ action: 'manualNewMemberCheck' });
    btn.textContent = 'Done!';
    setTimeout(() => {
      btn.textContent = 'Check Now (Test)';
      btn.disabled = false;
      updateBackgroundStatus();
    }, 2000);
  } catch (e) {
    btn.textContent = 'Error';
    setTimeout(() => {
      btn.textContent = 'Check Now (Test)';
      btn.disabled = false;
    }, 2000);
  }
});

async function updateBackgroundStatus() {
  const syncData = await chrome.storage.sync.get([
    'sessionKeeperEnabled',
    'newMemberMonitorEnabled',
    'messagesMonitorEnabled',
  ]);
  
  document.getElementById('sessionKeeper').checked = !!syncData.sessionKeeperEnabled;
  document.getElementById('newMemberMonitor').checked = !!syncData.newMemberMonitorEnabled;
  document.getElementById('messagesMonitor').checked = !!syncData.messagesMonitorEnabled;
  
  try {
    const bgStatus = await chrome.runtime.sendMessage({ action: 'getBackgroundStatus' });
    
    const sessionStatusEl = document.getElementById('sessionStatus');
    if (syncData.sessionKeeperEnabled) {
      const lastPing = bgStatus.lastSessionPing;
      if (lastPing) {
        const ago = Math.floor((Date.now() - lastPing) / 1000 / 60);
        sessionStatusEl.textContent = `Active (last ping ${ago}m ago)`;
        sessionStatusEl.className = 'feature-status active';
      } else {
        sessionStatusEl.textContent = 'Starting...';
        sessionStatusEl.className = 'feature-status';
      }
    } else {
      sessionStatusEl.textContent = 'Disabled';
      sessionStatusEl.className = 'feature-status disabled';
    }
    
    const monitorStatusEl = document.getElementById('monitorStatus');
    if (syncData.newMemberMonitorEnabled) {
      const lastCheck = bgStatus.lastNewMemberCheck;
      if (lastCheck) {
        const ago = Math.floor((Date.now() - lastCheck) / 1000 / 60);
        const count = bgStatus.lastNewMemberCount || 0;
        const status = bgStatus.newMemberStatus || 'checked';
        
        if (status.includes('skipped')) {
          monitorStatusEl.textContent = `Paused (manual automation active)`;
          monitorStatusEl.className = 'feature-status';
        } else {
          monitorStatusEl.textContent = `Active (${count} new, ${ago}m ago)`;
          monitorStatusEl.className = 'feature-status active';
        }
      } else {
        monitorStatusEl.textContent = 'Starting...';
        monitorStatusEl.className = 'feature-status';
      }
    } else {
      monitorStatusEl.textContent = 'Disabled';
      monitorStatusEl.className = 'feature-status disabled';
    }
    
    const messagesStatusEl = document.getElementById('messagesStatus');
    if (syncData.messagesMonitorEnabled) {
      const lastCheck = bgStatus.lastMessagesCheck;
      if (lastCheck) {
        const ago = Math.floor((Date.now() - lastCheck) / 1000 / 60);
        const status = bgStatus.messagesStatus || 'checked';
        
        if (status.includes('error')) {
          messagesStatusEl.textContent = `Error (${ago}m ago)`;
          messagesStatusEl.className = 'feature-status error';
        } else {
          messagesStatusEl.textContent = `Active (checked ${ago}m ago)`;
          messagesStatusEl.className = 'feature-status active';
        }
      } else {
        messagesStatusEl.textContent = 'Starting...';
        messagesStatusEl.className = 'feature-status';
      }
    } else {
      messagesStatusEl.textContent = 'Disabled';
      messagesStatusEl.className = 'feature-status disabled';
    }
  } catch (e) {
    console.error('Failed to get background status:', e);
  }
}

updateFromStorage();
updateBackgroundStatus();

// Update status every 10 seconds
setInterval(updateBackgroundStatus, 10000);
