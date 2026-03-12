/**
 * Background Service Worker for CoFoundersLab Automation
 * Handles:
 * - Session keep-alive (prevents logout)
 * - New member monitoring (checks page 1 periodically)
 * - Contact history tracking
 */

const SESSION_CHECK_URL = 'https://cofounderslab.com/search?page=1';

// Initialize on install
chrome.runtime.onInstalled.addListener(() => {
  console.log('[Background] Extension installed/updated');
  initializeDefaults();
});

// Initialize on startup
chrome.runtime.onStartup.addListener(() => {
  console.log('[Background] Browser started');
  restoreTimers();
});

// IMPORTANT: Restore timers when service worker wakes up
// Service workers can sleep and need to restore state on wake
(async () => {
  console.log('[Background] Service worker loaded');
  await restoreTimers();
})();

async function initializeDefaults() {
  const data = await chrome.storage.sync.get([
    'sessionKeeperEnabled',
    'newMemberMonitorEnabled',
    'newMemberCheckInterval',
    'messagesMonitorEnabled',
    'messagesCheckInterval',
  ]);
  
  if (data.sessionKeeperEnabled === undefined) {
    await chrome.storage.sync.set({ sessionKeeperEnabled: true }); // Enable by default to prevent logout
  }
  if (data.newMemberMonitorEnabled === undefined) {
    await chrome.storage.sync.set({ newMemberMonitorEnabled: false });
  }
  if (data.newMemberCheckInterval === undefined) {
    await chrome.storage.sync.set({ newMemberCheckInterval: 30 }); // minutes
  }
  if (data.messagesMonitorEnabled === undefined) {
    await chrome.storage.sync.set({ messagesMonitorEnabled: false });
  }
  if (data.messagesCheckInterval === undefined) {
    await chrome.storage.sync.set({ messagesCheckInterval: 5 }); // minutes
  }
  
  restoreTimers();
}

async function restoreTimers() {
  console.log('[Background] Restoring timers...');
  const data = await chrome.storage.sync.get([
    'sessionKeeperEnabled',
    'newMemberMonitorEnabled',
    'messagesMonitorEnabled',
  ]);
  
  console.log('[Background] Settings:', {
    sessionKeeperEnabled: data.sessionKeeperEnabled,
    newMemberMonitorEnabled: data.newMemberMonitorEnabled,
    messagesMonitorEnabled: data.messagesMonitorEnabled,
  });
  
  if (data.sessionKeeperEnabled) {
    console.log('[Background] Starting Session Keeper');
    startSessionKeeper();
  } else {
    console.log('[Background] Session Keeper is disabled');
  }
  
  if (data.newMemberMonitorEnabled) {
    console.log('[Background] Starting New Member Monitor');
    startNewMemberMonitor();
  } else {
    console.log('[Background] New Member Monitor is disabled');
  }
  
  if (data.messagesMonitorEnabled) {
    console.log('[Background] Starting Messages Monitor');
    startMessagesMonitor();
  } else {
    console.log('[Background] Messages Monitor is disabled');
  }
}

// Session Keeper: Prevents logout by keeping session active
async function startSessionKeeper() {
  console.log('[Session Keeper] Starting with Chrome Alarms API');
  
  // Clear any existing alarm
  await chrome.alarms.clear('sessionKeeper');
  
  // Create alarm that triggers every 5 minutes
  await chrome.alarms.create('sessionKeeper', {
    periodInMinutes: 5,
    delayInMinutes: 0, // Start immediately
  });
  
  console.log('[Session Keeper] Started (alarm set for every 5 minutes)');
  
  // Run immediately on start
  keepSessionAlive();
}

async function stopSessionKeeper() {
  await chrome.alarms.clear('sessionKeeper');
  console.log('[Session Keeper] Stopped');
}

async function keepSessionAlive() {
  console.log('[Session Keeper] Pinging to keep session alive...');
  
  try {
    // Make a background fetch request to keep session alive
    // Use the search page endpoint which definitely exists
    const response = await fetch('https://cofounderslab.com/search?page=1', {
      method: 'GET',
      credentials: 'include', // Include cookies
      headers: {
        'Accept': 'text/html',
      },
    });
    
    if (response.ok) {
      console.log('[Session Keeper] Session ping successful');
      await chrome.storage.local.set({
        lastSessionPing: Date.now(),
        sessionStatus: 'active',
      });
    } else {
      console.log('[Session Keeper] Session ping returned status:', response.status);
      await chrome.storage.local.set({
        lastSessionPing: Date.now(),
        sessionStatus: 'active (status ' + response.status + ')',
      });
    }
  } catch (e) {
    console.error('[Session Keeper] Failed:', e);
    await chrome.storage.local.set({
      sessionStatus: 'error',
      lastSessionError: e.message,
    });
  }
}

// New Member Monitor: Checks page 1 for new profiles
async function startNewMemberMonitor() {
  const data = await chrome.storage.sync.get('newMemberCheckInterval');
  const intervalMinutes = data.newMemberCheckInterval || 30;
  
  console.log(`[New Member Monitor] Starting with Chrome Alarms API (every ${intervalMinutes} minutes)`);
  
  // Clear any existing alarm
  await chrome.alarms.clear('newMemberMonitor');
  
  // Create alarm that triggers at the specified interval
  await chrome.alarms.create('newMemberMonitor', {
    periodInMinutes: intervalMinutes,
    delayInMinutes: 0, // Start immediately
  });
  
  console.log(`[New Member Monitor] Started (alarm set for every ${intervalMinutes} minutes)`);
  
  // Run immediately on start
  checkForNewMembers();
}

async function stopNewMemberMonitor() {
  await chrome.alarms.clear('newMemberMonitor');
  console.log('[New Member Monitor] Stopped');
}

async function checkForNewMembers() {
  console.log('[New Member Monitor] Checking for new members...');
  
  // Check if manual automation is running - if so, skip this check
  const { automationRunning } = await chrome.storage.local.get('automationRunning');
  if (automationRunning) {
    console.log('[New Member Monitor] Skipping check - manual automation is running');
    await chrome.storage.local.set({
      lastNewMemberCheck: Date.now(),
      newMemberStatus: 'skipped (manual automation active)',
    });
    return;
  }
  
  try {
    // Find existing CoFoundersLab tab on page 1, or create one
    let tabs = await chrome.tabs.query({ url: 'https://cofounderslab.com/search?page=1' });
    let tab;
    
    if (tabs.length > 0) {
      // Found existing page 1 tab - reload it to get fresh data
      tab = tabs[0];
      await chrome.tabs.reload(tab.id, { bypassCache: false });
      console.log('[New Member Monitor] Reloading existing page 1 tab');
    } else {
      // Check if there's any CoFoundersLab tab we can navigate
      const anyTabs = await chrome.tabs.query({ url: 'https://cofounderslab.com/*' });
      
      if (anyTabs.length > 0) {
        // Navigate existing tab to page 1
        tab = anyTabs[0];
        await chrome.tabs.update(tab.id, { 
          url: 'https://cofounderslab.com/search?page=1',
          active: false // Keep it hidden
        });
        console.log('[New Member Monitor] Navigating existing tab to page 1');
      } else {
        // Create new hidden tab on page 1
        tab = await chrome.tabs.create({
          url: 'https://cofounderslab.com/search?page=1',
          active: false, // Hidden in background
        });
        console.log('[New Member Monitor] Created new hidden tab on page 1');
      }
    }
    
    // Wait for page to load
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    // Verify tab still exists
    try {
      await chrome.tabs.get(tab.id);
    } catch (e) {
      console.error('[New Member Monitor] Tab was closed');
      return;
    }
    
    // Inject content script if needed
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js'],
      });
    } catch (e) {
      // Already injected or tab not ready
      console.log('[New Member Monitor] Content script injection skipped:', e.message);
    }
    
    // Get profiles from page
    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'getProfiles',
      });
      
      if (response && response.profiles) {
        await processNewProfiles(response.profiles, tab.id);
      }
    } catch (e) {
      console.error('[New Member Monitor] Failed to get profiles:', e);
    }
    
    await chrome.storage.local.set({
      lastNewMemberCheck: Date.now(),
      newMemberStatus: 'checked',
    });
  } catch (e) {
    console.error('[New Member Monitor] Failed:', e);
    await chrome.storage.local.set({
      newMemberStatus: 'error',
      lastNewMemberError: e.message,
    });
  }
}

async function processNewProfiles(profiles, tabId) {
  const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000; // 2 days in milliseconds
  const localData = await chrome.storage.local.get(['seenProfiles', 'contactHistory']);
  const syncData = await chrome.storage.sync.get(['template']);
  
  const seenProfiles = localData.seenProfiles || {};
  const contactHistory = localData.contactHistory || [];
  const template = syncData.template || 'Hi {{name}},\n\nI would love to connect.';
  
  const newProfiles = profiles.filter(p => {
    // Check if we've seen this profile before
    if (!seenProfiles[p.id]) {
      return true; // Never seen, include it
    }
    
    // Check if we've contacted them within last 2 days
    const lastContact = contactHistory.find(c => c.profileId === p.id);
    if (!lastContact) {
      return true; // Seen but never contacted, include it
    }
    
    const timeSinceContact = Date.now() - lastContact.timestamp;
    return timeSinceContact >= TWO_DAYS_MS; // Only include if 2+ days since last contact
  });
  
  if (newProfiles.length === 0) {
    console.log('[New Member Monitor] No new members found');
    return;
  }
  
  console.log(`[New Member Monitor] Found ${newProfiles.length} new member(s) to contact`);
  
  // Mark as seen
  newProfiles.forEach(p => {
    seenProfiles[p.id] = {
      name: p.name,
      firstSeen: Date.now(),
    };
  });
  
  await chrome.storage.local.set({ seenProfiles });
  
  // Send messages to new members
  for (const profile of newProfiles) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        action: 'sendMessageToProfile',
        profileId: profile.id,
        name: profile.name,
        template: template,
      });
      
      // Log contact
      await logContact(profile.name, profile.id, 'new_member');
      
      // Wait between messages
      await new Promise(resolve => setTimeout(resolve, 5000));
    } catch (e) {
      console.error(`[New Member Monitor] Failed to message ${profile.name}:`, e);
    }
  }
  
  await chrome.storage.local.set({
    lastNewMemberCount: newProfiles.length,
  });
}

async function logContact(name, profileId, source) {
  const { contactHistory = [] } = await chrome.storage.local.get('contactHistory');
  
  contactHistory.unshift({
    name,
    profileId,
    source, // 'new_member' or 'manual'
    timestamp: Date.now(),
    date: new Date().toISOString(),
  });
  
  // Keep last 1000 contacts
  if (contactHistory.length > 1000) {
    contactHistory.splice(1000);
  }
  
  await chrome.storage.local.set({ contactHistory });
}

// Messages Monitor: Checks /messages/ page for new incoming messages
async function startMessagesMonitor() {
  const data = await chrome.storage.sync.get('messagesCheckInterval');
  const intervalMinutes = data.messagesCheckInterval || 5;
  
  console.log(`[Messages Monitor] Starting with Chrome Alarms API (every ${intervalMinutes} minutes)`);
  
  // Clear any existing alarm
  await chrome.alarms.clear('messagesMonitor');
  
  // Create alarm that triggers at the specified interval
  await chrome.alarms.create('messagesMonitor', {
    periodInMinutes: intervalMinutes,
    delayInMinutes: 0, // Start immediately
  });
  
  console.log(`[Messages Monitor] Started (alarm set for every ${intervalMinutes} minutes)`);
  
  // Run immediately on start
  checkForNewMessages();
}

async function stopMessagesMonitor() {
  await chrome.alarms.clear('messagesMonitor');
  console.log('[Messages Monitor] Stopped');
}

async function checkForNewMessages() {
  console.log('[Messages Monitor] Checking for new messages...');
  
  try {
    // Find existing messages tab or create one
    let tabs = await chrome.tabs.query({ url: 'https://cofounderslab.com/messages*' });
    let tab;
    
    if (tabs.length > 0) {
      // Found existing messages tab - use it without reloading unless necessary
      tab = tabs[0];
      console.log('[Messages Monitor] Found existing messages tab:', tab.id);
      
      // Only navigate if not on the main messages page
      if (!tab.url.includes('/messages/') || tab.url.match(/\/messages\/[a-zA-Z0-9]+/)) {
        await chrome.tabs.update(tab.id, { 
          url: 'https://cofounderslab.com/messages/',
          active: false // Keep it hidden
        });
        console.log('[Messages Monitor] Navigated existing tab to messages page');
        // Wait longer after navigation
        await new Promise(resolve => setTimeout(resolve, 5000));
      } else {
        // Just refresh the existing messages page gently
        await chrome.tabs.reload(tab.id, { bypassCache: false });
        console.log('[Messages Monitor] Gently reloaded existing messages tab');
        await new Promise(resolve => setTimeout(resolve, 4000));
      }
    } else {
      // Check if there's any CoFoundersLab tab we can navigate
      const anyTabs = await chrome.tabs.query({ url: 'https://cofounderslab.com/*' });
      
      if (anyTabs.length > 0) {
        // Navigate existing tab to messages page
        tab = anyTabs[0];
        console.log('[Messages Monitor] Navigating existing CoFoundersLab tab to messages page:', tab.id);
        await chrome.tabs.update(tab.id, { 
          url: 'https://cofounderslab.com/messages/',
          active: false // Keep it hidden
        });
        await new Promise(resolve => setTimeout(resolve, 5000));
      } else {
        // Create new hidden tab on messages page
        console.log('[Messages Monitor] Creating new hidden tab on messages page');
        tab = await chrome.tabs.create({
          url: 'https://cofounderslab.com/messages/',
          active: false, // Hidden in background
        });
        console.log('[Messages Monitor] Created new hidden tab:', tab.id);
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
    
    // Verify tab still exists
    try {
      await chrome.tabs.get(tab.id);
      console.log('[Messages Monitor] Tab verified, still exists');
    } catch (e) {
      console.error('[Messages Monitor] Tab was closed or invalid');
      return;
    }
    
    // Inject content script if needed
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js'],
      });
      console.log('[Messages Monitor] Content script injected successfully');
    } catch (e) {
      console.log('[Messages Monitor] Content script injection skipped (already loaded):', e.message);
    }
    
    // Wait a bit more for content script to initialize
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    // Get conversations from page
    try {
      console.log('[Messages Monitor] Requesting conversations from content script...');
      const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'getConversations',
      });
      
      if (response && response.conversations) {
        console.log(`[Messages Monitor] Received ${response.conversations.length} conversations from content script`);
        await processNewMessages(response.conversations);
      } else {
        console.log('[Messages Monitor] No conversations received from content script');
      }
    } catch (e) {
      console.error('[Messages Monitor] Failed to get conversations:', e);
    }
    
    await chrome.storage.local.set({
      lastMessagesCheck: Date.now(),
      messagesStatus: 'checked',
    });
    console.log('[Messages Monitor] Check completed successfully');
  } catch (e) {
    console.error('[Messages Monitor] Failed:', e);
    await chrome.storage.local.set({
      messagesStatus: 'error',
      lastMessagesError: e.message,
    });
  }
}

async function processNewMessages(conversations) {
  try {
    console.log(`[Messages Monitor] Processing ${conversations.length} conversations...`);
    
    const { seenConversations = {}, telegramBotToken, telegramChatId } = await chrome.storage.local.get([
      'seenConversations',
      'telegramBotToken',
      'telegramChatId',
    ]);
    
    console.log(`[Messages Monitor] Telegram configured: ${!!telegramBotToken && !!telegramChatId}`);
    console.log(`[Messages Monitor] Previously seen conversations: ${Object.keys(seenConversations).length}`);
    
    // Check if Telegram is configured
    if (!telegramBotToken || !telegramChatId) {
      console.log('[Messages Monitor] Telegram not configured, skipping alerts');
      return;
    }
    
    const newMessages = [];
    
    for (const conv of conversations) {
      console.log(`[Messages Monitor] Checking conversation: ${conv.name} - "${conv.lastMessagePreview.slice(0, 30)}..." (from them: ${conv.lastMessageFromThem})`);
      
      const lastSeen = seenConversations[conv.id];
      console.log(`[Messages Monitor] Last seen for ${conv.name}:`, lastSeen);
      
      // Check if this is a new message or updated conversation
      const isNewOrUpdated = !lastSeen || conv.lastMessageTime > lastSeen.lastMessageTime;
      console.log(`[Messages Monitor] Is new or updated: ${isNewOrUpdated}`);
      
      if (isNewOrUpdated) {
        // Only alert if the last message is FROM them (not from you)
        if (conv.lastMessageFromThem) {
          // Additional check: make sure it's not the same message content
          const isDifferentMessage = !lastSeen || 
            conv.lastMessagePreview !== lastSeen.lastMessagePreview ||
            Math.abs(conv.lastMessageTime - lastSeen.lastMessageTime) > 60000; // More than 1 minute difference
          
          console.log(`[Messages Monitor] Is different message: ${isDifferentMessage}`);
          
          if (isDifferentMessage) {
            newMessages.push(conv);
            console.log(`[Messages Monitor] ✅ NEW MESSAGE DETECTED from ${conv.name}: "${conv.lastMessagePreview.slice(0, 50)}..."`);
          } else {
            console.log(`[Messages Monitor] ⏭️ Same message content, skipping`);
          }
        } else {
          console.log(`[Messages Monitor] ⏭️ Message from you, skipping`);
        }
        
        // Update seen conversations regardless of message direction
        seenConversations[conv.id] = {
          name: conv.name,
          lastMessageTime: conv.lastMessageTime,
          lastMessagePreview: conv.lastMessagePreview,
        };
      } else {
        console.log(`[Messages Monitor] ⏭️ No update since last check`);
      }
    }
    
    if (newMessages.length === 0) {
      console.log('[Messages Monitor] No new messages from others');
      return;
    }
    
    console.log(`[Messages Monitor] 🚨 SENDING ${newMessages.length} TELEGRAM ALERT(S)!`);
    
    // Save updated seen conversations
    await chrome.storage.local.set({ seenConversations });
    
    // Send Telegram alerts
    let successCount = 0;
    for (const msg of newMessages) {
      console.log(`[Messages Monitor] Sending Telegram alert for: ${msg.name}`);
      const success = await sendTelegramAlert(msg, telegramBotToken, telegramChatId);
      if (success) {
        successCount++;
        console.log(`[Messages Monitor] ✅ Alert sent successfully for ${msg.name}`);
      } else {
        console.log(`[Messages Monitor] ❌ Alert failed for ${msg.name}`);
      }
      await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1s between alerts
    }
    
    console.log(`[Messages Monitor] Sent ${successCount}/${newMessages.length} Telegram alerts successfully`);
  } catch (e) {
    console.error('[Messages Monitor] Error processing new messages:', e);
  }
}

async function sendTelegramAlert(conversation, botToken, chatId) {
  try {
    // Escape special characters for Telegram HTML parsing
    const escapedName = conversation.name.replace(/[<>&"]/g, (match) => {
      const escapeMap = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' };
      return escapeMap[match];
    });
    
    const escapedPreview = conversation.lastMessagePreview.replace(/[<>&"]/g, (match) => {
      const escapeMap = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' };
      return escapeMap[match];
    });
    
    const message = `💬 New Message from ${escapedName}\n\n"${escapedPreview}"\n\nView: https://cofounderslab.com/messages/${conversation.id}`;
    
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
    });
    
    if (response.ok) {
      console.log(`[Messages Monitor] Telegram alert sent for ${conversation.name}`);
      return true;
    } else {
      const errorText = await response.text();
      console.error('[Messages Monitor] Telegram alert failed:', response.status, errorText);
      
      // Try again without HTML parsing if it failed due to parsing issues
      if (response.status === 400 && errorText.includes('parse')) {
        console.log('[Messages Monitor] Retrying without HTML parsing...');
        const fallbackResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            chat_id: chatId,
            text: `💬 New Message from ${conversation.name}\n\n"${conversation.lastMessagePreview}"\n\nView: https://cofounderslab.com/messages/${conversation.id}`,
            disable_web_page_preview: false,
          }),
        });
        
        if (fallbackResponse.ok) {
          console.log(`[Messages Monitor] Telegram alert sent (fallback) for ${conversation.name}`);
          return true;
        } else {
          console.error('[Messages Monitor] Telegram fallback also failed:', await fallbackResponse.text());
          return false;
        }
      }
      return false;
    }
  } catch (e) {
    console.error('[Messages Monitor] Failed to send Telegram alert:', e);
    return false;
  }
}

// Listen for Chrome Alarms (replaces setInterval for reliability)
chrome.alarms.onAlarm.addListener((alarm) => {
  console.log('[Background] Alarm triggered:', alarm.name);
  
  if (alarm.name === 'sessionKeeper') {
    keepSessionAlive().catch(e => {
      console.error('[Session Keeper] Error:', e);
    });
  }
  
  if (alarm.name === 'newMemberMonitor') {
    checkForNewMembers().catch(e => {
      console.error('[New Member Monitor] Error:', e);
    });
  }
  
  if (alarm.name === 'messagesMonitor') {
    checkForNewMessages().catch(e => {
      console.error('[Messages Monitor] Error:', e);
    });
  }
});

// Listen for settings changes
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  
  if (changes.sessionKeeperEnabled) {
    if (changes.sessionKeeperEnabled.newValue) {
      startSessionKeeper();
    } else {
      stopSessionKeeper();
    }
  }
  
  if (changes.newMemberMonitorEnabled) {
    if (changes.newMemberMonitorEnabled.newValue) {
      startNewMemberMonitor();
    } else {
      stopNewMemberMonitor();
    }
  }
  
  if (changes.newMemberCheckInterval) {
    // Restart with new interval
    console.log('[Background] Check interval changed to:', changes.newMemberCheckInterval.newValue, 'minutes');
    (async () => {
      const data = await chrome.storage.sync.get('newMemberMonitorEnabled');
      if (data.newMemberMonitorEnabled) {
        console.log('[Background] Restarting New Member Monitor with new interval');
        stopNewMemberMonitor();
        await startNewMemberMonitor();
      }
    })();
  }
  
  if (changes.messagesMonitorEnabled) {
    if (changes.messagesMonitorEnabled.newValue) {
      startMessagesMonitor();
    } else {
      stopMessagesMonitor();
    }
  }
  
  if (changes.messagesCheckInterval) {
    // Restart with new interval
    console.log('[Background] Messages check interval changed to:', changes.messagesCheckInterval.newValue, 'minutes');
    (async () => {
      const data = await chrome.storage.sync.get('messagesMonitorEnabled');
      if (data.messagesMonitorEnabled) {
        console.log('[Background] Restarting Messages Monitor with new interval');
        stopMessagesMonitor();
        await startMessagesMonitor();
      }
    })();
  }
});

// Export for manual control
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'manualSessionPing') {
    keepSessionAlive().then(() => sendResponse({ ok: true }));
    return true;
  }
  
  if (msg.action === 'manualNewMemberCheck') {
    checkForNewMembers().then(() => sendResponse({ ok: true }));
    return true;
  }
  
  if (msg.action === 'manualMessagesCheck') {
    checkForNewMessages().then(() => sendResponse({ ok: true }));
    return true;
  }
  
  if (msg.action === 'getBackgroundStatus') {
    chrome.storage.local.get([
      'lastSessionPing',
      'sessionStatus',
      'lastNewMemberCheck',
      'newMemberStatus',
      'lastNewMemberCount',
      'lastMessagesCheck',
      'messagesStatus',
    ], (data) => {
      sendResponse(data);
    });
    return true;
  }
  
  if (msg.action === 'logContact') {
    logContact(msg.name, msg.profileId, msg.source).then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }
  
  if (msg.action === 'navigateToPage') {
    // Navigate the sender tab to the specified page
    // This preserves session better than window.location.href
    (async () => {
      try {
        const tabId = sender.tab.id;
        await chrome.tabs.update(tabId, {
          url: `https://cofounderslab.com/search?page=${msg.page}`,
        });
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }
});

console.log('[Background] Service worker loaded');
