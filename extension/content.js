(function () {
  'use strict';

  // 集中定义页面元素选择器，若 Gemini 网页改版可优先检查这里
  const SELECTORS = {
    inputCandidates: [
      'rich-textarea .ql-editor[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      '[contenteditable="true"]'
    ],
    userQuery: 'user-query',
    userQueryText: '.query-text',
    modelResponse: 'model-response',
    modelResponseText: 'message-content'
  };

  const {
    STORAGE_KEY,
    normalizeMemory,
    compilePrompt,
    mergeHistory,
    uid
  } = window.MemoryCore;

  let toastTimer = null;
  let lastAutoInjectedKey = '';
  let lastCheckedUrl = location.href;

  function showToast(message, isError) {
    let toast = document.getElementById('gmk-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'gmk-toast';
      toast.className = 'gmk-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.toggle('gmk-toast-error', Boolean(isError));
    toast.classList.add('gmk-toast-show');

    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toast.classList.remove('gmk-toast-show');
    }, 3200);
  }

  function findInputBox() {
    for (const selector of SELECTORS.inputCandidates) {
      const candidates = document.querySelectorAll(selector);
      for (const el of candidates) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return el;
        }
      }
    }
    return null;
  }

  function insertTextIntoInput(el, text) {
    el.focus();
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    let ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch (_) {
      ok = false;
    }

    if (!ok || !el.innerText.includes(text.slice(0, 20))) {
      el.innerText = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function loadMemory() {
    return new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEY], (res) => {
        resolve(normalizeMemory(res ? res[STORAGE_KEY] : null));
      });
    });
  }

  function saveMemory(mem) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [STORAGE_KEY]: mem }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      });
    });
  }

  function formatDateYMD(date) {
    const d = date || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async function handleInjectMemory(isAuto) {
    const input = findInputBox();
    if (!input) {
      if (!isAuto) {
        showToast('没找到 Gemini 输入框，页面可能改版了', true);
      }
      return false;
    }

    if (isAuto && input.innerText.trim().length > 0) {
      return false;
    }

    const mem = await loadMemory();
    const prompt = compilePrompt(mem);
    if (
      !mem.profile.trim() &&
      mem.projects.filter((p) => p.enabled).length === 0 &&
      mem.summaries.length === 0 &&
      mem.settings.includeHistoryIds.length === 0
    ) {
      if (!isAuto) {
        showToast('记忆库还是空的，请先在「记忆管理」里填写资料', true);
      }
      return false;
    }

    insertTextIntoInput(input, prompt);
    showToast(
      isAuto
        ? '已自动填入记忆提示词，检查后按发送即可'
        : '已填入记忆提示词，检查后按发送即可'
    );
    return true;
  }

  function collectConversationPairs() {
    const nodes = document.querySelectorAll(
      `${SELECTORS.userQuery}, ${SELECTORS.modelResponse}`
    );
    const pairs = [];
    let currentPrompt = '';
    const nowTime = new Date().toLocaleString('zh-CN', { hour12: false });

    nodes.forEach((node) => {
      const tag = node.tagName.toLowerCase();
      if (tag === SELECTORS.userQuery) {
        if (currentPrompt) {
          pairs.push({
            id: uid(),
            time: nowTime,
            prompt: currentPrompt,
            response: '',
            source: 'scraped'
          });
        }
        const inner = node.querySelector(SELECTORS.userQueryText) || node;
        currentPrompt = (inner.innerText || '').trim();
      } else if (tag === SELECTORS.modelResponse) {
        const inner = node.querySelector(SELECTORS.modelResponseText) || node;
        const reply = (inner.innerText || '').trim();
        if (currentPrompt || reply) {
          pairs.push({
            id: uid(),
            time: nowTime,
            prompt: currentPrompt || '（未捕获到对应提问）',
            response: reply,
            source: 'scraped'
          });
          currentPrompt = '';
        }
      }
    });

    if (currentPrompt) {
      pairs.push({
        id: uid(),
        time: nowTime,
        prompt: currentPrompt,
        response: '',
        source: 'scraped'
      });
    }
    return pairs;
  }

  async function handleSaveConversation() {
    const pairs = collectConversationPairs();
    if (pairs.length === 0) {
      showToast('当前页面没有抓取到对话内容，页面可能改版了', true);
      return;
    }
    const mem = await loadMemory();
    const { history, added } = mergeHistory(mem.history, pairs);
    mem.history = history;
    await saveMemory(mem);
    showToast(`已保存当前对话到历史记录（新增 ${added} 轮）`);
  }

  function handleAskSummary() {
    const input = findInputBox();
    if (!input) {
      showToast('没找到 Gemini 输入框，页面可能改版了', true);
      return;
    }
    const summaryPrompt =
      '请把我们本次对话中值得长期记住的结论、我的偏好或项目进展整理成摘要，严格按以下格式输出：\n' +
      '【摘要标题】一句话概括主题\n' +
      '【摘要内容】分点列出关键信息（尽量简洁）';
    insertTextIntoInput(input, summaryPrompt);
    showToast('已填入总结指令，发送后可点击「把最新回复存为摘要」');
  }

  function parseSummaryText(rawText) {
    const text = (rawText || '').trim();
    const titleMatch = text.match(/【摘要标题】\s*([^\n\r]+)/);
    const contentMatch = text.match(/【摘要内容】\s*([\s\S]+)/);
    const date = formatDateYMD(new Date());

    if (titleMatch && contentMatch) {
      return {
        id: uid(),
        date,
        title: titleMatch[1].trim(),
        summary: contentMatch[1].trim()
      };
    }

    return {
      id: uid(),
      date,
      title: `${date} 对话摘要`,
      summary: text
    };
  }

  async function handleSaveLatestSummary() {
    const responses = document.querySelectorAll(SELECTORS.modelResponse);
    if (!responses || responses.length === 0) {
      showToast('当前页面没有找到 Gemini 的回复内容', true);
      return;
    }
    const last = responses[responses.length - 1];
    const inner = last.querySelector(SELECTORS.modelResponseText) || last;
    const rawText = (inner.innerText || '').trim();
    if (!rawText) {
      showToast('最新一条回复为空，无法保存', true);
      return;
    }

    const mem = await loadMemory();
    mem.summaries.push(parseSummaryText(rawText));
    await saveMemory(mem);
    showToast('已把最新回复存入对话摘要');
  }

  function handleOpenOptions() {
    chrome.runtime.sendMessage({ type: 'openOptions' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.ok) {
        showToast('无法自动打开管理页，请点击浏览器右上角扩展图标进入', true);
      }
    });
  }

  function buildFloatingWidget() {
    if (document.getElementById('gmk-root')) return;

    const root = document.createElement('div');
    root.id = 'gmk-root';
    root.className = 'gmk-root';

    const menu = document.createElement('div');
    menu.className = 'gmk-menu';
    menu.hidden = true;

    const actions = [
      { label: '注入记忆', fn: () => handleInjectMemory(false) },
      { label: '保存本次对话到历史', fn: handleSaveConversation },
      { label: '让 Gemini 总结本对话', fn: handleAskSummary },
      { label: '把最新回复存为摘要', fn: handleSaveLatestSummary },
      { label: '打开记忆管理', fn: handleOpenOptions }
    ];

    actions.forEach((act) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gmk-menu-item';
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        menu.hidden = true;
        Promise.resolve(act.fn()).catch((err) => {
          showToast('操作失败：' + err.message, true);
        });
      });
      menu.appendChild(btn);
    });

    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'gmk-fab';
    fab.title = 'Gemini 记忆保管箱';
    fab.textContent = '🧠';
    fab.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
    });

    document.addEventListener('click', (e) => {
      if (!root.contains(e.target)) {
        menu.hidden = true;
      }
    });

    root.appendChild(menu);
    root.appendChild(fab);
    document.body.appendChild(root);
  }

  function isNewChatRoute(pathname) {
    return /^\/(?:u\/\d+\/)?app\/?$/.test(pathname);
  }

  async function tryAutoInjectIfReady() {
    if (!isNewChatRoute(location.pathname)) return;
    const routeKey = location.pathname + location.search;
    if (lastAutoInjectedKey === routeKey) return;

    const mem = await loadMemory();
    if (!mem.settings.autoInject) return;

    const input = findInputBox();
    if (!input || input.innerText.trim().length > 0) return;

    const ok = await handleInjectMemory(true);
    if (ok) {
      lastAutoInjectedKey = routeKey;
    }
  }

  function startRouteAndDomObserver() {
    const observer = new MutationObserver(() => {
      buildFloatingWidget();
      if (location.href !== lastCheckedUrl) {
        lastCheckedUrl = location.href;
        if (!isNewChatRoute(location.pathname)) {
          lastAutoInjectedKey = '';
        }
      }
      tryAutoInjectIfReady();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    setInterval(() => {
      if (location.href !== lastCheckedUrl) {
        lastCheckedUrl = location.href;
        tryAutoInjectIfReady();
      }
    }, 1000);
  }

  buildFloatingWidget();
  tryAutoInjectIfReady();
  startRouteAndDomObserver();
})();
