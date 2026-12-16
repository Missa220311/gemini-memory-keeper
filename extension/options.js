(function () {
  'use strict';

  const {
    STORAGE_KEY,
    uid,
    normalizeMemory,
    compilePrompt,
    parseTakeoutJson,
    parseTakeoutHtml,
    mergeHistory,
    searchHistory,
    exportJson,
    importJson
  } = window.MemoryCore;

  const PAGE_SIZE = 50;
  let mem = normalizeMemory(null);
  let searchKeyword = '';
  let currentPage = 1;
  const expandedHistoryIds = new Set();

  const elSaveIndicator = document.getElementById('saveIndicator');
  const elProfile = document.getElementById('profileInput');
  const elProjectsList = document.getElementById('projectsList');
  const elSummariesList = document.getElementById('summariesList');
  const elHistoryList = document.getElementById('historyList');
  const elHistoryCount = document.getElementById('historyCountLabel');
  const elImportText = document.getElementById('importSummaryText');
  const elSearchInput = document.getElementById('historySearchInput');
  const elPageInfo = document.getElementById('pageInfo');
  const elBtnPrev = document.getElementById('btnPrevPage');
  const elBtnNext = document.getElementById('btnNextPage');
  const elCharBudget = document.getElementById('charBudgetInput');
  const elRecentSummaries = document.getElementById('recentSummariesInput');
  const elAutoInject = document.getElementById('autoInjectInput');
  const elPreview = document.getElementById('previewOutput');
  const elPreviewCount = document.getElementById('previewCount');

  function setIndicator(text, isError) {
    elSaveIndicator.textContent = text;
    elSaveIndicator.classList.toggle('error', Boolean(isError));
  }

  function updatePreview() {
    const compiled = compilePrompt(mem);
    elPreview.value = compiled;
    elPreviewCount.textContent = `${compiled.length} 字`;
  }

  function persistMemory(message) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEY]: mem }, () => {
        if (chrome.runtime.lastError) {
          setIndicator('保存失败：' + chrome.runtime.lastError.message, true);
        } else {
          setIndicator(message || '已自动保存');
        }
        updatePreview();
        resolve();
      });
    });
  }

  function renderProjects() {
    elProjectsList.innerHTML = '';
    if (mem.projects.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = '暂无项目资料，点击右上角「+ 新增项目」添加。';
      elProjectsList.appendChild(empty);
      return;
    }

    mem.projects.forEach((proj, idx) => {
      const item = document.createElement('div');
      item.className = 'subcard';

      const head = document.createElement('div');
      head.className = 'subcard-head';

      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.placeholder = '项目名称';
      titleInput.value = proj.title;
      titleInput.addEventListener('input', () => {
        proj.title = titleInput.value;
        updatePreview();
      });
      titleInput.addEventListener('blur', () => persistMemory('项目已保存'));

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'checkbox-inline';
      const toggleBox = document.createElement('input');
      toggleBox.type = 'checkbox';
      toggleBox.checked = proj.enabled;
      toggleBox.addEventListener('change', () => {
        proj.enabled = toggleBox.checked;
        persistMemory('已更新项目开关');
      });
      toggleLabel.appendChild(toggleBox);
      toggleLabel.appendChild(document.createTextNode('启用'));

      const delBtn = document.createElement('button');
      delBtn.className = 'btn danger';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        mem.projects.splice(idx, 1);
        renderProjects();
        persistMemory('已删除项目');
      });

      head.appendChild(titleInput);
      head.appendChild(toggleLabel);
      head.appendChild(delBtn);

      const contentArea = document.createElement('textarea');
      contentArea.rows = 3;
      contentArea.placeholder = '项目背景、技术栈、长期约定等...';
      contentArea.value = proj.content;
      contentArea.addEventListener('input', () => {
        proj.content = contentArea.value;
        updatePreview();
      });
      contentArea.addEventListener('blur', () => persistMemory('项目已保存'));

      item.appendChild(head);
      item.appendChild(contentArea);
      elProjectsList.appendChild(item);
    });
  }

  function renderSummaries() {
    elSummariesList.innerHTML = '';
    if (mem.summaries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = '暂无对话摘要。';
      elSummariesList.appendChild(empty);
      return;
    }

    mem.summaries.forEach((sum, idx) => {
      const item = document.createElement('div');
      item.className = 'subcard';

      const head = document.createElement('div');
      head.className = 'subcard-head';

      const dateInput = document.createElement('input');
      dateInput.type = 'text';
      dateInput.className = 'input-date';
      dateInput.placeholder = '日期 (如 2026-12-16)';
      dateInput.value = sum.date;
      dateInput.addEventListener('input', () => {
        sum.date = dateInput.value;
        updatePreview();
      });
      dateInput.addEventListener('blur', () => persistMemory('摘要已保存'));

      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.placeholder = '摘要标题';
      titleInput.value = sum.title;
      titleInput.addEventListener('input', () => {
        sum.title = titleInput.value;
        updatePreview();
      });
      titleInput.addEventListener('blur', () => persistMemory('摘要已保存'));

      const delBtn = document.createElement('button');
      delBtn.className = 'btn danger';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        mem.summaries.splice(idx, 1);
        renderSummaries();
        persistMemory('已删除摘要');
      });

      head.appendChild(dateInput);
      head.appendChild(titleInput);
      head.appendChild(delBtn);

      const textArea = document.createElement('textarea');
      textArea.rows = 3;
      textArea.placeholder = '摘要内容...';
      textArea.value = sum.summary;
      textArea.addEventListener('input', () => {
        sum.summary = textArea.value;
        updatePreview();
      });
      textArea.addEventListener('blur', () => persistMemory('摘要已保存'));

      item.appendChild(head);
      item.appendChild(textArea);
      elSummariesList.appendChild(item);
    });
  }

  function renderHistory() {
    const filtered = searchHistory(mem.history, searchKeyword);
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (currentPage > totalPages) {
      currentPage = totalPages;
    }

    elHistoryCount.textContent = searchKeyword
      ? `匹配 ${total} 条（总计 ${mem.history.length} 条）`
      : `共 ${mem.history.length} 条`;
    elPageInfo.textContent = `第 ${currentPage} / ${totalPages} 页`;
    elBtnPrev.disabled = currentPage <= 1;
    elBtnNext.disabled = currentPage >= totalPages;

    elHistoryList.innerHTML = '';
    if (total === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = searchKeyword
        ? '没有匹配的历史对话。'
        : '暂无历史对话，可导入 Google Takeout 或在 Gemini 网页保存。';
      elHistoryList.appendChild(empty);
      return;
    }

    const start = (currentPage - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);
    const includeSet = new Set(mem.settings.includeHistoryIds);

    slice.forEach((h) => {
      const item = document.createElement('div');
      item.className = 'subcard';

      const head = document.createElement('div');
      head.className = 'history-head';

      const meta = document.createElement('div');
      meta.className = 'history-meta';
      const sourceLabel = h.source === 'scraped' ? '网页抓取' : 'Takeout';
      meta.textContent = `${h.time || '未知时间'} · ${sourceLabel}`;

      const controls = document.createElement('div');
      controls.className = 'row-gap';

      const includeLabel = document.createElement('label');
      includeLabel.className = 'checkbox-inline';
      const includeBox = document.createElement('input');
      includeBox.type = 'checkbox';
      includeBox.checked = includeSet.has(h.id);
      includeBox.addEventListener('change', () => {
        const set = new Set(mem.settings.includeHistoryIds);
        if (includeBox.checked) {
          set.add(h.id);
        } else {
          set.delete(h.id);
        }
        mem.settings.includeHistoryIds = Array.from(set);
        persistMemory('已更新附带的历史对话');
      });
      includeLabel.appendChild(includeBox);
      includeLabel.appendChild(document.createTextNode('注入时附带'));

      const expandBtn = document.createElement('button');
      expandBtn.className = 'btn';
      const isExpanded = expandedHistoryIds.has(h.id);
      expandBtn.textContent = isExpanded ? '收起' : '展开全文';
      expandBtn.addEventListener('click', () => {
        if (expandedHistoryIds.has(h.id)) {
          expandedHistoryIds.delete(h.id);
        } else {
          expandedHistoryIds.add(h.id);
        }
        renderHistory();
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'btn danger';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        mem.history = mem.history.filter((x) => x.id !== h.id);
        mem.settings.includeHistoryIds = mem.settings.includeHistoryIds.filter(
          (id) => id !== h.id
        );
        renderHistory();
        persistMemory('已删除历史记录');
      });

      controls.appendChild(includeLabel);
      controls.appendChild(expandBtn);
      controls.appendChild(delBtn);

      head.appendChild(meta);
      head.appendChild(controls);

      const body = document.createElement('div');
      body.className = 'history-body';
      const promptShort =
        !isExpanded && h.prompt.length > 140
          ? h.prompt.slice(0, 140) + '...'
          : h.prompt;
      const respShort =
        !isExpanded && h.response.length > 220
          ? h.response.slice(0, 220) + '...'
          : h.response;

      const pEl = document.createElement('div');
      pEl.className = 'history-q';
      pEl.textContent = '我：' + promptShort;

      const rEl = document.createElement('div');
      rEl.className = 'history-a';
      rEl.textContent = 'AI：' + (respShort || '（无回复记录）');

      body.appendChild(pEl);
      body.appendChild(rEl);

      item.appendChild(head);
      item.appendChild(body);
      elHistoryList.appendChild(item);
    });
  }

  function renderAll() {
    elProfile.value = mem.profile;
    elCharBudget.value = String(mem.settings.charBudget);
    elRecentSummaries.value = String(mem.settings.recentSummaries);
    elAutoInject.checked = Boolean(mem.settings.autoInject);
    renderProjects();
    renderSummaries();
    renderHistory();
    updatePreview();
  }

  function syncInputsToMemory() {
    mem.profile = elProfile.value;
    const budget = Number(elCharBudget.value);
    mem.settings.charBudget =
      Number.isFinite(budget) && budget >= 500 ? budget : 20000;
    const recent = Number(elRecentSummaries.value);
    mem.settings.recentSummaries =
      Number.isFinite(recent) && recent >= 0 ? Math.floor(recent) : 10;
    mem.settings.autoInject = elAutoInject.checked;
  }

  elProfile.addEventListener('input', () => {
    mem.profile = elProfile.value;
    updatePreview();
  });
  elProfile.addEventListener('blur', () => {
    syncInputsToMemory();
    persistMemory('个人信息已保存');
  });

  elCharBudget.addEventListener('change', () => {
    syncInputsToMemory();
    persistMemory('字符预算已更新');
  });
  elRecentSummaries.addEventListener('change', () => {
    syncInputsToMemory();
    persistMemory('摘要数量已更新');
  });
  elAutoInject.addEventListener('change', () => {
    syncInputsToMemory();
    persistMemory('自动注入设置已更新');
  });

  document.getElementById('btnSaveAll').addEventListener('click', () => {
    syncInputsToMemory();
    persistMemory('全部更改已保存');
  });

  document.getElementById('btnAddProject').addEventListener('click', () => {
    mem.projects.push({ id: uid(), title: '', content: '', enabled: true });
    renderProjects();
    persistMemory('已新增项目');
  });

  document.getElementById('btnAddSummary').addEventListener('click', () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    mem.summaries.push({
      id: uid(),
      date: `${y}-${m}-${d}`,
      title: '',
      summary: ''
    });
    renderSummaries();
    persistMemory('已新增摘要');
  });

  elSearchInput.addEventListener('input', () => {
    searchKeyword = elSearchInput.value;
    currentPage = 1;
    renderHistory();
  });

  elBtnPrev.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      renderHistory();
    }
  });
  elBtnNext.addEventListener('click', () => {
    currentPage += 1;
    renderHistory();
  });

  document
    .getElementById('takeoutFileInput')
    .addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;

      try {
        const text = await file.text();
        const lower = file.name.toLowerCase();
        const parsed = lower.endsWith('.json')
          ? parseTakeoutJson(text)
          : parseTakeoutHtml(text, DOMParser);

        const { history, added } = mergeHistory(mem.history, parsed.items);
        mem.history = history;
        currentPage = 1;
        renderHistory();
        await persistMemory('已导入 Takeout 记录');
        elImportText.textContent = `最近导入「${file.name}」：新增 ${added} 条，跳过 ${parsed.skipped} 条（重复或非对话项）。`;
      } catch (err) {
        setIndicator('导入失败：' + err.message, true);
        elImportText.textContent = '导入失败：' + err.message;
      }
    });

  document.getElementById('btnExportJson').addEventListener('click', () => {
    syncInputsToMemory();
    const jsonText = exportJson(mem);
    const now = new Date();
    const stamp =
      now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');
    const blob = new Blob([jsonText], {
      type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    chrome.downloads.download(
      {
        url,
        filename: `gemini-memory-backup-${stamp}.json`,
        saveAs: true
      },
      () => {
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setIndicator('已触发导出备份');
      }
    );
  });

  document
    .getElementById('backupImportInput')
    .addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;

      try {
        const text = await file.text();
        const imported = importJson(text);
        const ok = window.confirm(
          '导入备份将覆盖当前的全部记忆内容（个人信息、项目、摘要和历史记录），确定继续吗？'
        );
        if (!ok) {
          setIndicator('已取消导入备份');
          return;
        }
        mem = imported;
        currentPage = 1;
        expandedHistoryIds.clear();
        renderAll();
        await persistMemory('已从备份恢复全部记忆');
      } catch (err) {
        setIndicator('备份恢复失败：' + err.message, true);
      }
    });

  chrome.storage.local.get([STORAGE_KEY], (res) => {
    mem = normalizeMemory(res ? res[STORAGE_KEY] : null);
    renderAll();
  });
})();
