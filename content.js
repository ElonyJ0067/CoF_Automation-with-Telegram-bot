/**
 * CoFoundersLab search page automation.
 * Sends messages using your template; processes pages in the configured range.
 * If the site's HTML changes, update the SELECTORS below.
 */

// Wrap in IIFE to prevent duplicate declaration errors if script is injected multiple times
(function() {
  'use strict';
  
  // Check if already initialized
  if (window.__cofounderslab_automation_loaded) {
    console.log('[CoFoundersLab Automation] Already loaded, skipping duplicate initialization');
    return;
  }
  window.__cofounderslab_automation_loaded = true;

const SELECTORS = {
  // Buttons/links that open the message composer (adjust if site structure differs)
  messageButton: 'a[href*="message"], a[href*="Message"], button',
  messageButtonText: 'Message',
  // Modal/panel that appears after clicking Message
  modal: '[role="dialog"], .modal, [class*="modal"], [class*="Modal"]',
  messageInput: 'textarea, input[type="text"][placeholder*="message" i], [contenteditable="true"]',
  sendButton: 'button[type="submit"], button:has(svg), [class*="send"] button, [class*="Send"]',
};

let aborted = false;

function log(msg) {
  console.log('[CoFoundersLab Automation]', msg);
}

function getCurrentPage() {
  const params = new URLSearchParams(window.location.search);
  return Math.max(1, parseInt(params.get('page') || '1', 10));
}

function isInSidebar(el) {
  return !!el.closest('nav, aside, [class*="sidebar"], [class*="Sidebar"], [class*="nav"]');
}

function isInHeader(el) {
  return !!el.closest('header, [class*="header"], [class*="Header"], [class*="navbar"], [class*="Navbar"], [class*="topbar"], [class*="Topbar"], [class*="toolbar"]');
}

function getMessageButtons() {
  const candidates = document.querySelectorAll('a, button');
  const out = [];
  candidates.forEach((el) => {
    if (!isVisible(el) || isInSidebar(el) || isInHeader(el)) return;
    
    // Check if this profile already has a pending connection request
    const card = el.closest('article, [class*="card"], [class*="Card"], [class*="profile"], [class*="Profile"], [class*="grid"], [class*="Grid"], [class*="item"], [class*="Item"], [class*="user"], [class*="member"]');
    if (card) {
      // Look for "already sent" indicators
      const alreadySentIndicators = [
        'You have already sent a connection request',
        'already sent a connection request',
        'Connection request sent',
        'Request sent',
        'Pending',
        'pending'
      ];
      
      const cardText = card.textContent || '';
      const hasAlreadySent = alreadySentIndicators.some(indicator => 
        cardText.toLowerCase().includes(indicator.toLowerCase())
      );
      
      if (hasAlreadySent) {
        log(`Skipping profile - already sent connection request: ${cardText.slice(0, 100)}...`);
        return; // Skip this profile
      }
    }
    
    const text = (el.textContent || '').trim();
    const aria = (el.getAttribute('aria-label') || el.getAttribute('title') || '').toLowerCase();
    const inCard = el.closest('article, [class*="card"], [class*="Card"], [class*="profile"], [class*="Profile"], [class*="grid"], [class*="Grid"], [class*="item"], [class*="Item"], [class*="user"], [class*="member"]');
    const isConnectNotConnections = (/^Connect$/i.test(text) || (text.includes('Connect') && !/Connections/i.test(text)) || (aria.includes('connect') && !aria.includes('connections')));
    const looksLikeConnect = isConnectNotConnections && inCard;
    if (looksLikeConnect) out.push(el);
  });
  return out;
}

function isVisible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

const GENERIC_WORDS = /^(Message|Connect|View|See|Get|Find|Who|What|How|When|Where|All|Our|Your|The|Login|Sign|Join|More|Less|CoFoundersLab|Cofounderslab|Profile|Settings|Notifications|Messages)$/i;

function getNameFromCard(messageButton) {
  const selectors = 'h1, h2, h3, h4, h5, h6, [class*="name"], [class*="Name"], strong, b, a[href*="/profile"], a[href*="/user"], a[href*="/member"], a[href*="/people"], a[href^="/"]';
  let el = messageButton;
  
  // Try multiple strategies to find the name
  for (let i = 0; i < 12 && el; i++) {
    el = el.parentElement;
    if (!el) break;
    
    // Strategy 1: Look for name-related elements
    const nameEl = el.querySelector(selectors);
    if (nameEl) {
      const raw = (nameEl.textContent || '').trim();
      const first = raw.split(/\s+/)[0] || '';
      if (first.length >= 2 && /^[A-Z][a-z]/i.test(first) && !GENERIC_WORDS.test(first)) {
        return first;
      }
    }
    
    // Strategy 2: Look for profile links with names in href
    const profileLink = el.querySelector('a[href*="/profile/"], a[href*="/user/"], a[href*="/member/"]');
    if (profileLink) {
      const linkText = (profileLink.textContent || '').trim();
      const first = linkText.split(/\s+/)[0] || '';
      if (first.length >= 2 && /^[A-Z][a-z]/i.test(first) && !GENERIC_WORDS.test(first)) {
        return first;
      }
    }
    
    // Strategy 3: Look for any text that looks like a name (capitalized, 2+ chars)
    const allText = el.textContent || '';
    const words = allText.split(/\s+/).filter(w => w.length >= 2 && /^[A-Z][a-z]/.test(w) && !GENERIC_WORDS.test(w));
    if (words.length > 0) {
      return words[0];
    }
  }
  
  return '';
}

function applyTemplate(template, name) {
  return template.replace(/\{\{name\}\}/gi, name || 'there');
}

// Check if we should skip this profile (contacted within last 2 days)
async function shouldSkipProfile(profileId) {
  const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000; // 2 days in milliseconds
  const { contactHistory = [] } = await chrome.storage.local.get('contactHistory');
  
  // Find if we've contacted this profile before
  const lastContact = contactHistory.find(c => c.profileId === profileId);
  
  if (!lastContact) {
    return false; // Never contacted, don't skip
  }
  
  // Check if last contact was within 2 days
  const timeSinceContact = Date.now() - lastContact.timestamp;
  return timeSinceContact < TWO_DAYS_MS;
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Defaults (used when storage has no value)
const PAGE_READY_POLL_MS = 600;
const INACTIVITY_CHECK_INTERVAL_MS = 15000;
const DELAY_JITTER_MIN = 0.85;
const DELAY_JITTER_MAX = 1.15;

function touchActivity() {
  chrome.storage.local.set({ lastActivityAt: Date.now() });
}

function getDelayWithJitter(baseMs, minDelayMs, jitterOn) {
  if (jitterOn === false) {
    return Math.round(Math.max(minDelayMs, baseMs));
  }
  const jitter = DELAY_JITTER_MIN + (DELAY_JITTER_MAX - DELAY_JITTER_MIN) * Math.random();
  return Math.round(Math.max(minDelayMs, baseMs * jitter));
}

async function waitForPageReady(initialDelayMs = 500, timeoutMs = 15000) {
  const currentPage = getCurrentPage();
  await wait(initialDelayMs);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (aborted) return;
    const buttons = getMessageButtons();
    if (buttons.length > 0) {
      log(`Page ${currentPage}: list ready (${buttons.length} Connect button(s)).`);
      return;
    }
    await wait(PAGE_READY_POLL_MS);
  }
  log(`Page ${currentPage}: timed out waiting for list after ${timeoutMs / 1000}s. Proceeding anyway.`);
}

function findSendButton(root) {
  const skip = /cancel|close|back|discard|no\b/i;
  const allButtons = root.querySelectorAll('button, [role="button"]');
  for (const el of allButtons) {
    const text = (el.textContent || '').trim();
    if (skip.test(text)) continue;
    if (/^send$/i.test(text) && isVisible(el)) return el;
  }
  for (const el of allButtons) {
    const text = (el.textContent || '').trim();
    const label = (el.getAttribute('aria-label') || el.getAttribute('title') || '').toLowerCase();
    if (skip.test(text) || skip.test(label)) continue;
    if (
      (el.tagName === 'INPUT' || el.tagName === 'BUTTON') && el.type === 'submit' ||
      /send/i.test(text) ||
      /submit/i.test(text) ||
      label.includes('send')
    ) {
      if (isVisible(el)) return el;
    }
  }
  const byClass = root.querySelectorAll('[class*="send"], [class*="Send"], [class*="submit"], [class*="Submit"]');
  for (const el of byClass) {
    if (el.tagName !== 'BUTTON' && el.getAttribute('role') !== 'button') continue;
    const text = (el.textContent || '').trim();
    if (skip.test(text)) continue;
    if (isVisible(el)) return el;
  }
  return null;
}

function waitForSelector(selector, options = {}) {
  const { timeout = 10000, root = document } = options;
  const start = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const el = root.querySelector(selector);
      if (el) {
        resolve(el);
        return;
      }
      if (Date.now() - start > timeout) {
        resolve(null);
        return;
      }
      setTimeout(check, 200);
    };
    check();
  });
}

async function waitForModalAndSend(template, delayMs) {
  const modal = await waitForSelector(SELECTORS.modal, { timeout: 8000 });
  const root = modal || document.body;
  const input = await waitForSelector(SELECTORS.messageInput, { timeout: 5000, root });
  if (!input) {
    log('Message input not found');
    return false;
  }
  const text = applyTemplate(template, '');
  if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
    input.focus();
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } else if (input.getAttribute('contenteditable') === 'true') {
    input.focus();
    input.textContent = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  await wait(500);
  const send =
    root.querySelector('button[type="submit"]') ||
    Array.from(root.querySelectorAll('button')).find(
      (b) => /send|submit|message/i.test(b.textContent || '') || b.querySelector('svg')
    );
  if (send) {
    send.click();
    await wait(delayMs);
    return true;
  }
  log('Send button not found');
  return false;
}

async function processPage(settings, startFromIndex = 0) {
  touchActivity();
  const { pageFrom, pageTo, template, delaySeconds } = settings;
  const currentPage = getCurrentPage();
  if (currentPage < pageFrom || currentPage > pageTo) {
    log(`Page ${currentPage} outside range [${pageFrom}, ${pageTo}]. Stopping.`);
    await chrome.storage.local.set({ automationRunning: false, automationPaused: false, automationStatus: 'Done' });
    return;
  }

  if (startFromIndex > 0) {
    await chrome.storage.local.remove(['pausedPage', 'pausedAtIndex']);
  }

  const baseDelayMs = (delaySeconds != null ? Number(delaySeconds) : 30) * 1000;
  const delayJitterOn = settings.delayJitterOn !== false;
  const scrollMs = settings.scrollBeforeConnectMs != null ? Number(settings.scrollBeforeConnectMs) : 150;
  const afterConnectMs = settings.afterConnectClickMs != null ? Number(settings.afterConnectClickMs) : 400;
  const inputWaitMs = settings.messageInputWaitMs != null ? Number(settings.messageInputWaitMs) : 300;
  const afterCloseMs = settings.afterCloseModalMs != null ? Number(settings.afterCloseModalMs) : 100;
  let buttons = getMessageButtons();
  if (buttons.length === 0) {
    log(`Page ${currentPage}: no Connect buttons yet, waiting for list to load…`);
    await chrome.storage.local.set({ automationStatus: `Page ${currentPage}: waiting for list…` });
    for (let retry = 0; retry < 10 && !aborted; retry++) {
      await wait(800);
      buttons = getMessageButtons();
      if (buttons.length > 0) break;
      log(`Page ${currentPage}: retry ${retry + 1}/10, found ${buttons.length} buttons`);
    }
  }
  if (startFromIndex > 0 && buttons.length >= startFromIndex) {
    buttons = buttons.slice(startFromIndex);
  }
  log(`Page ${currentPage}: found ${buttons.length} Connect button(s) (message flow)${startFromIndex > 0 ? `, resuming from #${startFromIndex + 1}` : ''}.`);

  await chrome.storage.local.set({
    automationStatus: `Page ${currentPage}: sending ${buttons.length} message(s) via Connect…`,
  });

  let nextResumeIndex = startFromIndex;
  for (let i = 0; i < buttons.length && !aborted; i++) {
    nextResumeIndex = startFromIndex + i + 1;
    touchActivity();
    const btn = buttons[i];
    
    // Additional safety check for "already sent" before processing
    const card = btn.closest('article, [class*="card"], [class*="Card"], [class*="profile"], [class*="Profile"], [class*="grid"], [class*="Grid"], [class*="item"], [class*="Item"], [class*="user"], [class*="member"]');
    if (card) {
      const cardText = card.textContent || '';
      const alreadySentIndicators = [
        'You have already sent a connection request',
        'already sent a connection request',
        'Connection request sent',
        'Request sent',
        'Pending',
        'pending'
      ];
      
      const hasAlreadySent = alreadySentIndicators.some(indicator => 
        cardText.toLowerCase().includes(indicator.toLowerCase())
      );
      
      if (hasAlreadySent) {
        const name = getNameFromCard(btn);
        log(`Skipping ${name} - connection request already sent`);
        continue; // Skip to next profile
      }
    }
    
    const name = getNameFromCard(btn);
    const profileId = getProfileId(btn);
    
    // Check if we should skip this profile (contacted within 2 days)
    if (profileId) {
      const skip = await shouldSkipProfile(profileId);
      if (skip) {
        log(`Skipping ${name} (contacted within last 2 days)`);
        continue;
      }
    }
    
    const messageText = applyTemplate(template, name);
    try {
      btn.scrollIntoView({ behavior: 'auto', block: 'center' });
      await wait(scrollMs);
      btn.click();
      await wait(afterConnectMs);
      const modal = await waitForSelector(SELECTORS.modal, { timeout: 6000 });
      const root = modal || document.body;
      const input = await waitForSelector(SELECTORS.messageInput, { timeout: 5000, root });
      if (input) {
        if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
          input.focus();
          input.value = messageText;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ' }));
        } else if (input.getAttribute('contenteditable') === 'true') {
          input.focus();
          input.textContent = messageText;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: messageText }));
        }
        await wait(inputWaitMs);
        let send = findSendButton(root);
        if (!send) send = findSendButton(document.body);
        if (send) {
          send.focus();
          send.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, view: window, cancelable: true }));
          send.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, view: window, cancelable: true }));
          send.click();
          await wait(getDelayWithJitter(baseDelayMs, 0, delayJitterOn));
          touchActivity();
          
          // Log contact for skip tracking
          if (profileId) {
            await chrome.runtime.sendMessage({
              action: 'logContact',
              name: name,
              profileId: profileId,
              source: 'manual',
            });
          }
        } else {
          log('Send button not found. Tried root and document.body.');
        }
      }
      const closeBtn = root?.querySelector('[aria-label="Close"], .close, [class*="close"]');
      if (closeBtn) closeBtn.click();
      await wait(afterCloseMs);
    } catch (e) {
      log(e);
    }
  }

  const retryButtons = getMessageButtons();
  if (settings.retryMissedOn !== false && retryButtons.length > 0 && !aborted) {
    log(`Page ${currentPage}: retrying ${retryButtons.length} missed Connect button(s)`);
    await chrome.storage.local.set({
      automationStatus: `Page ${currentPage}: retrying ${retryButtons.length} missed…`,
    });
    for (const btn of retryButtons) {
      if (aborted) break;
      touchActivity();
      
      // Additional safety check for "already sent" in retry loop
      const card = btn.closest('article, [class*="card"], [class*="Card"], [class*="profile"], [class*="Profile"], [class*="grid"], [class*="Grid"], [class*="item"], [class*="Item"], [class*="user"], [class*="member"]');
      if (card) {
        const cardText = card.textContent || '';
        const alreadySentIndicators = [
          'You have already sent a connection request',
          'already sent a connection request',
          'Connection request sent',
          'Request sent',
          'Pending',
          'pending'
        ];
        
        const hasAlreadySent = alreadySentIndicators.some(indicator => 
          cardText.toLowerCase().includes(indicator.toLowerCase())
        );
        
        if (hasAlreadySent) {
          const name = getNameFromCard(btn);
          log(`Skipping ${name} in retry - connection request already sent`);
          continue; // Skip to next profile
        }
      }
      
      const name = getNameFromCard(btn);
      const profileId = getProfileId(btn);
      
      // Check if we should skip this profile (contacted within 2 days)
      if (profileId) {
        const skip = await shouldSkipProfile(profileId);
        if (skip) {
          log(`Skipping ${name} (contacted within last 2 days)`);
          continue;
        }
      }
      
      const messageText = applyTemplate(template, name);
      try {
        btn.scrollIntoView({ behavior: 'auto', block: 'center' });
        await wait(scrollMs);
        btn.click();
        await wait(afterConnectMs);
        const modal = await waitForSelector(SELECTORS.modal, { timeout: 6000 });
        const root = modal || document.body;
        const input = await waitForSelector(SELECTORS.messageInput, { timeout: 5000, root });
        if (input) {
          if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
            input.focus();
            input.value = messageText;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ' }));
          } else if (input.getAttribute('contenteditable') === 'true') {
            input.focus();
            input.textContent = messageText;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: messageText }));
          }
          await wait(inputWaitMs);
          let send = findSendButton(root);
          if (!send) send = findSendButton(document.body);
          if (send) {
            send.focus();
            send.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, view: window, cancelable: true }));
            send.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, view: window, cancelable: true }));
            send.click();
            await wait(getDelayWithJitter(baseDelayMs, 0, delayJitterOn));
            touchActivity();
            
            // Log contact for skip tracking
            if (profileId) {
              await chrome.runtime.sendMessage({
                action: 'logContact',
                name: name,
                profileId: profileId,
                source: 'manual',
              });
            }
          }
        }
        const closeBtn = root?.querySelector('[aria-label="Close"], .close, [class*="close"]');
        if (closeBtn) closeBtn.click();
        await wait(afterCloseMs);
      } catch (e) {
        log(e);
      }
    }
  }

  if (aborted) {
    await chrome.storage.local.set({
      automationPaused: true,
      pausedPage: currentPage,
      pausedAtIndex: nextResumeIndex,
      automationStatus: 'Paused',
    });
    log(`Paused at page ${currentPage}, next button index ${nextResumeIndex}`);
    return;
  }

  if (currentPage >= pageTo) {
    await chrome.storage.local.set({ automationRunning: false, automationPaused: false, automationStatus: 'Done' });
    log('All pages processed.');
    return;
  }

  const nextPage = currentPage + 1;
  touchActivity();
  const beforeNextPageMs = (settings.beforeNextPageSeconds != null ? Number(settings.beforeNextPageSeconds) : 2) * 1000;
  await chrome.storage.local.set({
    automationStatus: `Going to page ${nextPage}…`,
  });
  await wait(beforeNextPageMs);
  touchActivity();
  
  // Use Chrome's navigation API to preserve session better
  // This sends a message to background to navigate the tab
  try {
    await chrome.runtime.sendMessage({
      action: 'navigateToPage',
      page: nextPage,
    });
  } catch (e) {
    // Fallback to direct navigation if message fails
    window.location.href = `https://cofounderslab.com/search?page=${nextPage}`;
  }
}

async function run() {
  const data = await chrome.storage.local.get([
    'automationRunning',
    'automationPaused',
    'pageFrom',
    'pageTo',
    'template',
    'delaySeconds',
    'pausedPage',
    'pausedAtIndex',
  ]);
  if (!data.automationRunning) return;
  if (data.automationPaused) return;
  aborted = false;
  touchActivity();

  const timing = await chrome.storage.sync.get([
    'beforeNextPageSeconds',
    'pageReadyInitialSeconds',
    'pageReadyTimeoutSeconds',
    'delayJitterOn',
    'retryMissedOn',
    'scrollBeforeConnectMs',
    'afterConnectClickMs',
    'messageInputWaitMs',
    'afterCloseModalMs',
  ]);
  const inactivityReloadMs = (timing.inactivityReloadSeconds != null ? Number(timing.inactivityReloadSeconds) : 90) * 1000;
  const pageReadyInitialMs = (timing.pageReadyInitialSeconds != null ? Number(timing.pageReadyInitialSeconds) : 0.5) * 1000;
  const pageReadyTimeoutMs = (timing.pageReadyTimeoutSeconds != null ? Number(timing.pageReadyTimeoutSeconds) : 15) * 1000;

  const currentPage = getCurrentPage();
  const startFromIndex =
    data.pausedPage === currentPage && data.pausedAtIndex != null && data.pausedAtIndex > 0
      ? data.pausedAtIndex
      : 0;

  const inactivityCheck = inactivityReloadMs > 0
    ? setInterval(async () => {
        const { automationRunning, lastActivityAt } = await chrome.storage.local.get([
          'automationRunning',
          'lastActivityAt',
        ]);
        if (!automationRunning || !lastActivityAt) return;
        if (Date.now() - lastActivityAt > inactivityReloadMs) {
          clearInterval(inactivityCheck);
          log(`No activity for ${inactivityReloadMs / 1000}s — reloading page to resume.`);
          await chrome.storage.local.set({ automationStatus: 'Reloading (was stuck)…' });
          window.location.reload();
        }
      }, INACTIVITY_CHECK_INTERVAL_MS)
    : null;

  try {
    if (window.location.pathname.includes('/search')) {
      await chrome.storage.local.set({ automationStatus: 'Waiting for page to load…' });
      await waitForPageReady(pageReadyInitialMs, pageReadyTimeoutMs);
    }

    await processPage(
      {
        pageFrom: data.pageFrom ?? 7,
        pageTo: data.pageTo ?? 20,
        template: data.template || 'Hi {{name}},\n\nI would love to connect.',
        delaySeconds: Math.max(0, data.delaySeconds ?? 30),
        beforeNextPageSeconds: timing.beforeNextPageSeconds,
        delayJitterOn: timing.delayJitterOn,
        retryMissedOn: timing.retryMissedOn,
        scrollBeforeConnectMs: timing.scrollBeforeConnectMs,
        afterConnectClickMs: timing.afterConnectClickMs,
        messageInputWaitMs: timing.messageInputWaitMs,
        afterCloseModalMs: timing.afterCloseModalMs,
      },
      startFromIndex
    );
  } finally {
    if (inactivityCheck) clearInterval(inactivityCheck);
  }
}

function getProfileId(button) {
  let el = button;
  for (let i = 0; i < 12 && el; i++) {
    el = el.parentElement;
    if (!el) break;
    const profileLink = el.querySelector('a[href*="/profile/"], a[href*="/user/"], a[href*="/member/"]');
    if (profileLink) {
      const href = profileLink.getAttribute('href') || '';
      const match = href.match(/\/(profile|user|member)\/([^/?]+)/);
      if (match) return match[2];
    }
  }
  return null;
}

function getProfilesFromPage() {
  const buttons = getMessageButtons(); // This now includes the "already sent" check
  const profiles = [];
  
  buttons.forEach((btn) => {
    const name = getNameFromCard(btn);
    const id = getProfileId(btn) || `unknown_${Date.now()}_${Math.random()}`;
    
    // Double-check for "already sent" indicators at profile level
    const card = btn.closest('article, [class*="card"], [class*="Card"], [class*="profile"], [class*="Profile"], [class*="grid"], [class*="Grid"], [class*="item"], [class*="Item"], [class*="user"], [class*="member"]');
    if (card) {
      const cardText = card.textContent || '';
      const alreadySentIndicators = [
        'You have already sent a connection request',
        'already sent a connection request',
        'Connection request sent',
        'Request sent',
        'Pending',
        'pending'
      ];
      
      const hasAlreadySent = alreadySentIndicators.some(indicator => 
        cardText.toLowerCase().includes(indicator.toLowerCase())
      );
      
      if (hasAlreadySent) {
        log(`Skipping profile in getProfilesFromPage - already sent: ${name}`);
        return; // Skip this profile
      }
    }
    
    if (name || id) {
      profiles.push({ id, name, button: btn });
    }
  });
  
  return profiles;
}

async function sendMessageToProfile(profileId, name, template) {
  const buttons = getMessageButtons();
  let targetButton = null;
  
  for (const btn of buttons) {
    const btnId = getProfileId(btn);
    const btnName = getNameFromCard(btn);
    if (btnId === profileId || btnName === name) {
      targetButton = btn;
      break;
    }
  }
  
  if (!targetButton) {
    log(`Profile ${name} (${profileId}) not found on page`);
    return false;
  }
  
  const messageText = applyTemplate(template, name);
  
  try {
    targetButton.scrollIntoView({ behavior: 'auto', block: 'center' });
    await wait(150);
    targetButton.click();
    await wait(400);
    
    const modal = await waitForSelector(SELECTORS.modal, { timeout: 6000 });
    const root = modal || document.body;
    const input = await waitForSelector(SELECTORS.messageInput, { timeout: 5000, root });
    
    if (input) {
      if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
        input.focus();
        input.value = messageText;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (input.getAttribute('contenteditable') === 'true') {
        input.focus();
        input.textContent = messageText;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      
      await wait(300);
      
      let send = findSendButton(root);
      if (!send) send = findSendButton(document.body);
      
      if (send) {
        send.click();
        await wait(1000);
        log(`Message sent to ${name}`);
        return true;
      }
    }
  } catch (e) {
    log(`Error sending message to ${name}:`, e);
  }
  
  return false;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'start' || msg.action === 'resume') {
    run().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.action === 'stop') {
    aborted = true;
    sendResponse({ ok: true });
    return true;
  }
  if (msg.action === 'dryRun') {
    (async () => {
      try {
        const { template } = await chrome.storage.sync.get('template');
        const buttons = getMessageButtons();
        if (buttons.length === 0) {
          const withConnect = Array.from(document.querySelectorAll('a, button')).filter((el) => (el.textContent || '').trim().includes('Connect'));
          log(`Debug: 0 Connect buttons found. Elements with "Connect" in text: ${withConnect.length}`);
          if (withConnect.length > 0) log('Sample:', withConnect[0], withConnect[0].outerHTML?.slice(0, 200));
        }
        const names = buttons.map((btn) => getNameFromCard(btn));
        const t = template || 'Hi {{name}},\n\nI would love to connect.';
        const previews = names.map((name) => applyTemplate(t, name));
        log(`Dry run: found ${buttons.length} Connect button(s). Names: ${names.join(', ') || '(none)'}`);
        sendResponse({ count: buttons.length, names, previews });
      } catch (err) {
        log('Dry run error:', err);
        sendResponse({ count: 0, names: [], previews: [], error: String(err && err.message) });
      }
    })();
    return true;
  }
  if (msg.action === 'getProfiles') {
    (async () => {
      try {
        const profiles = getProfilesFromPage();
        log(`Found ${profiles.length} profiles on page`);
        sendResponse({ profiles: profiles.map(p => ({ id: p.id, name: p.name })) });
      } catch (err) {
        log('getProfiles error:', err);
        sendResponse({ profiles: [], error: String(err && err.message) });
      }
    })();
    return true;
  }
  if (msg.action === 'sendMessageToProfile') {
    (async () => {
      try {
        const success = await sendMessageToProfile(msg.profileId, msg.name, msg.template);
        sendResponse({ ok: success });
      } catch (err) {
        log('sendMessageToProfile error:', err);
        sendResponse({ ok: false, error: String(err && err.message) });
      }
    })();
    return true;
  }
  if (msg.action === 'getConversations') {
    (async () => {
      try {
        const conversations = await getConversationsFromPage();
        log(`Found ${conversations.length} conversations on messages page`);
        sendResponse({ conversations });
      } catch (err) {
        log('getConversations error:', err);
        sendResponse({ conversations: [], error: String(err && err.message) });
      }
    })();
    return true;
  }
});

function getConversationsFromPage() {
  // Check if we're on the messages page
  if (!window.location.pathname.includes('/messages')) {
    log('Not on messages page');
    return Promise.resolve([]);
  }
  
  log('Starting conversation detection WITHOUT auto-scroll...');
  
  const conversations = [];
  const seenConversationIds = new Set();
  
  // Get conversations from current viewport only (no scrolling)
  const extractConversations = () => {
    // Try multiple selector strategies for conversation detection
    const selectorStrategies = [
      '[class*="conversation"], [class*="message-item"], [class*="chat-item"]',
      'li:has(a[href*="/messages/"]), div:has(a[href*="/messages/"])',
      'article, [role="listitem"], [class*="item"]'
    ];
    
    let conversationElements = [];
    
    // Try each strategy until we find elements
    for (const selector of selectorStrategies) {
      try {
        conversationElements = document.querySelectorAll(selector);
        if (conversationElements.length > 0) {
          break;
        }
      } catch (e) {
        continue;
      }
    }
    
    // Fallback: find all links to messages and work backwards
    if (conversationElements.length === 0) {
      const messageLinks = document.querySelectorAll('a[href*="/messages/"]');
      conversationElements = Array.from(messageLinks).map(link => {
        let container = link.closest('li, article, [class*="item"], [class*="card"], div[class]');
        return container || link.parentElement;
      }).filter(Boolean);
    }
    
    conversationElements.forEach((el) => {
      try {
        if (isInHeader(el) || isInSidebar(el)) return;
        
        const link = el.querySelector('a[href*="/messages/"]') || el.closest('a[href*="/messages/"]');
        if (!link) return;
        
        const href = link.getAttribute('href') || '';
        const idMatch = href.match(/\/messages\/([a-zA-Z0-9]+)/);
        if (!idMatch) return;
        
        const conversationId = idMatch[1];
        
        // Skip if already seen
        if (seenConversationIds.has(conversationId)) return;
        seenConversationIds.add(conversationId);
        
        // Extract name
        let name = '';
        const nameSelectors = ['h1, h2, h3, h4, h5, h6', '[class*="name"], [class*="Name"]', 'strong, b'];
        
        for (const selector of nameSelectors) {
          const nameEl = el.querySelector(selector);
          if (nameEl) {
            const text = nameEl.textContent.trim();
            if (text && text.length > 0 && !GENERIC_WORDS.test(text)) {
              name = text.split(/\s+/)[0];
              break;
            }
          }
        }
        
        if (!name) {
          const linkText = link.textContent.trim();
          if (linkText && !GENERIC_WORDS.test(linkText)) {
            name = linkText.split(/\s+/)[0];
          }
        }
        
        // Extract message preview
        let lastMessagePreview = '';
        const messageSelectors = ['p:not([class*="name"])', '[class*="message"]:not([class*="button"])', '[class*="preview"]'];
        
        for (const selector of messageSelectors) {
          const messageEl = el.querySelector(selector);
          if (messageEl) {
            const text = messageEl.textContent.trim();
            if (text && text.length > 10) {
              lastMessagePreview = text.slice(0, 150);
              break;
            }
          }
        }
        
        // Extract timestamp
        let timeText = '';
        const timeSelectors = ['[class*="time"], [class*="date"], time, [class*="ago"]'];
        for (const selector of timeSelectors) {
          const timeEl = el.querySelector(selector);
          if (timeEl) {
            timeText = timeEl.textContent.trim();
            break;
          }
        }
        
        // Parse timestamp
        let lastMessageTime = Date.now();
        if (timeText) {
          const timeMatch = timeText.match(/(\d+)\s*(minute|min|hour|day|week)s?\s*ago/i);
          if (timeMatch) {
            const value = parseInt(timeMatch[1]);
            const unit = timeMatch[2].toLowerCase();
            let milliseconds = 0;
            
            switch (unit) {
              case 'minute':
              case 'min':
                milliseconds = value * 60 * 1000;
                break;
              case 'hour':
                milliseconds = value * 60 * 60 * 1000;
                break;
              case 'day':
                milliseconds = value * 24 * 60 * 60 * 1000;
                break;
              case 'week':
                milliseconds = value * 7 * 24 * 60 * 60 * 1000;
                break;
            }
            lastMessageTime = Date.now() - milliseconds;
          } else if (/just now|now/i.test(timeText)) {
            lastMessageTime = Date.now();
          }
        }
        
        // Detect message direction - improved logic
        const lastMessageFromThem = (
          lastMessagePreview.length > 0 &&
          !lastMessagePreview.toLowerCase().startsWith('you:') && 
          !lastMessagePreview.toLowerCase().startsWith('me:') &&
          !lastMessagePreview.toLowerCase().includes('you sent') &&
          !lastMessagePreview.toLowerCase().includes('you replied') &&
          !lastMessagePreview.toLowerCase().includes('you said') &&
          // Check if the message doesn't start with typical "sent by you" indicators
          !/^(sent|replied|said|wrote):/i.test(lastMessagePreview)
        );
        
        if (name && conversationId && lastMessagePreview) {
          conversations.push({
            id: conversationId,
            name,
            lastMessagePreview,
            lastMessageTime,
            lastMessageFromThem,
            timeText
          });
          
          log(`Found conversation: ${name} - "${lastMessagePreview.slice(0, 30)}..."`);
        }
      } catch (e) {
        log(`Error parsing conversation: ${e.message}`);
      }
    });
  };
  
  // Extract conversations from current view only - NO SCROLLING
  extractConversations();
  
  log(`Conversation detection completed. Found ${conversations.length} conversations (viewport only)`);
  return Promise.resolve(conversations);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.automationRunning?.newValue === false) {
    aborted = true;
  }
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    chrome.storage.local.get('automationRunning', (data) => {
      if (data.automationRunning && window.location.pathname.includes('/search')) {
        run();
      }
    });
  });
} else {
  chrome.storage.local.get('automationRunning', (data) => {
    if (data.automationRunning && window.location.pathname.includes('/search')) {
      run();
    }
  });
}

})(); // End of IIFE
