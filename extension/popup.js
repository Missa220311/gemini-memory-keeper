(function () {
  'use strict';

  const {
    STORAGE_KEY,
    normalizeMemory,
    compilePrompt,
    compileSavedInfo,
    compileMarkdown
  } = window.MemoryCore;

  const elSummaries = document.getElementById('statSummaries');
  const elHistory = document.getElementById('statHistory');
  const elChars = document.getElementById('statChars');
  const elToggleAuto = document.getElementById('toggleAutoInject');
  const elStatus = document.getElementById('statusMsg');

  let currentMem = normalizeMemory(null);

  function setStatus(msg, isError) {
    elStatus.textContent = msg;
    elStatus.classList.toggle('error', Boolean(isError));
  }

  function loadAndRender() {
    chrome.storage.local.get([STORAGE_KEY], (res) => {
      currentMem = normalizeMemory(res ? res[STORAGE_KEY] : null);
      const compiled = compilePrompt(currentMem);
      elSummaries.textContent = String(currentMem.summaries.length);
      elHistory.textContent = String(currentMem.history.length);
      elChars.textContent = String(compiled.length);
      elToggleAuto.checked = Boolean(currentMem.settings.autoInject);
    });
  }

  elToggleAuto.addEventListener('change', () => {
    currentMem.settings.autoInject = elToggleAuto.checked;
    chrome.storage.local.set({ [STORAGE_KEY]: currentMem }, () => {
      if (chrome.runtime.lastError) {
        setStatus('保存开关失败：' + chrome.runtime.lastError.message, true);
      } else {
        setStatus(
          elToggleAuto.checked ? '已开启新对话自动填入' : '已关闭新对话自动填入'
        );
      }
    });
  });

  document.getElementById('btnCopyPrompt').addEventListener('click', async () => {
    try {
      const text = compilePrompt(currentMem);
      await navigator.clipboard.writeText(text);
      setStatus(`已复制记忆提示词（${text.length} 字），可直接粘贴到手机 Gemini`);
    } catch (err) {
      setStatus('复制失败：' + err.message, true);
    }
  });

  document
    .getElementById('btnCopySavedInfo')
    .addEventListener('click', async () => {
      try {
        const lines = compileSavedInfo(currentMem);
        if (lines.length === 0) {
          setStatus('个人信息为空，请先在记忆管理页填写', true);
          return;
        }
        await navigator.clipboard.writeText(lines.join('\n'));
        setStatus(
          `已复制 ${lines.length} 条短句，可粘贴到新账号「保存的信息」`
        );
      } catch (err) {
        setStatus('复制失败：' + err.message, true);
      }
    });

  document.getElementById('btnExportMd').addEventListener('click', () => {
    const md = compileMarkdown(currentMem, 8000);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    chrome.downloads.download(
      {
        url,
        filename: 'gemini-memory-keeper/memory.md',
        conflictAction: 'overwrite',
        saveAs: false
      },
      (downloadId) => {
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        if (chrome.runtime.lastError || !downloadId) {
          setStatus(
            '导出失败：' +
              (chrome.runtime.lastError
                ? chrome.runtime.lastError.message
                : '未知错误'),
            true
          );
        } else {
          setStatus('已导出到下载目录 gemini-memory-keeper/memory.md');
        }
      }
    );
  });

  document.getElementById('btnOpenOptions').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  loadAndRender();
})();
