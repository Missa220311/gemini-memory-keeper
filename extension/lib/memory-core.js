(function (root) {
  'use strict';

  const STORAGE_KEY = 'gmk_memory';
  const TRUNCATION_NOTICE = '（部分内容因长度限制省略）';
  const PROMPT_HEADER =
    '以下是我（用户）的长期记忆资料，来自我之前使用的账号。请记住这些信息，在后续对话中参考，不需要逐条复述，只需回复『已了解』。';

  function uid() {
    return (
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2, 8)
    );
  }

  function defaultMemory() {
    return {
      version: 1,
      profile: '',
      projects: [],
      summaries: [],
      history: [],
      settings: {
        autoInject: false,
        charBudget: 20000,
        recentSummaries: 10,
        includeHistoryIds: []
      }
    };
  }

  function normalizeMemory(obj) {
    const base = defaultMemory();
    if (!obj || typeof obj !== 'object') {
      return base;
    }

    const rawSettings =
      obj.settings && typeof obj.settings === 'object' ? obj.settings : {};

    const charBudget = Number(rawSettings.charBudget);
    const recentSummaries = Number(rawSettings.recentSummaries);

    const projects = Array.isArray(obj.projects)
      ? obj.projects
          .filter((p) => p && typeof p === 'object')
          .map((p) => ({
            id: typeof p.id === 'string' && p.id ? p.id : uid(),
            title: String(p.title || '').trim(),
            content: String(p.content || ''),
            enabled: p.enabled !== false
          }))
      : [];

    const summaries = Array.isArray(obj.summaries)
      ? obj.summaries
          .filter((s) => s && typeof s === 'object')
          .map((s) => ({
            id: typeof s.id === 'string' && s.id ? s.id : uid(),
            date: String(s.date || '').trim(),
            title: String(s.title || '').trim(),
            summary: String(s.summary || '')
          }))
      : [];

    const history = Array.isArray(obj.history)
      ? obj.history
          .filter((h) => h && typeof h === 'object')
          .map((h) => ({
            id: typeof h.id === 'string' && h.id ? h.id : uid(),
            time: String(h.time || '').trim(),
            prompt: String(h.prompt || ''),
            response: String(h.response || ''),
            source: h.source === 'scraped' ? 'scraped' : 'takeout'
          }))
      : [];

    return {
      version: typeof obj.version === 'number' ? obj.version : 1,
      profile: typeof obj.profile === 'string' ? obj.profile : '',
      projects,
      summaries,
      history,
      settings: {
        autoInject: Boolean(rawSettings.autoInject),
        charBudget:
          Number.isFinite(charBudget) && charBudget > 0 ? charBudget : 20000,
        recentSummaries:
          Number.isFinite(recentSummaries) && recentSummaries >= 0
            ? Math.floor(recentSummaries)
            : 10,
        includeHistoryIds: Array.isArray(rawSettings.includeHistoryIds)
          ? rawSettings.includeHistoryIds.map((id) => String(id))
          : []
      }
    };
  }

  function fitBlockWithBudget(prefix, items, maxLen) {
    if (maxLen <= 0 || items.length === 0) {
      return { text: '', truncated: items.length > 0 };
    }
    let out = prefix;
    let included = 0;
    let truncated = false;

    for (const item of items) {
      const candidate = out + item + '\n';
      if (candidate.length <= maxLen) {
        out = candidate;
        included += 1;
      } else {
        truncated = true;
        break;
      }
    }

    if (included === 0) {
      return { text: '', truncated: true };
    }
    return { text: out, truncated };
  }

  function compilePrompt(rawMem, opts) {
    const mem = normalizeMemory(rawMem);
    const options = opts && typeof opts === 'object' ? opts : {};
    const charBudget =
      typeof options.charBudget === 'number' && options.charBudget > 0
        ? options.charBudget
        : mem.settings.charBudget;
    const recentLimit =
      typeof options.recentSummaries === 'number' && options.recentSummaries >= 0
        ? options.recentSummaries
        : mem.settings.recentSummaries;

    const reserveForNotice = TRUNCATION_NOTICE.length + 2;
    let body = PROMPT_HEADER + '\n\n';
    let anyTruncated = false;

    const remaining = () => Math.max(0, charBudget - body.length - reserveForNotice);

    // 1. 个人信息与偏好（最高优先级）
    const profileText = mem.profile.trim();
    if (profileText) {
      const sectionHeader = '【个人信息与偏好】\n';
      const avail = charBudget - body.length;
      const fullSection = sectionHeader + profileText + '\n\n';
      if (fullSection.length <= avail) {
        body += fullSection;
      } else {
        anyTruncated = true;
        const cutLen = Math.max(
          0,
          charBudget - body.length - sectionHeader.length - reserveForNotice - 2
        );
        if (cutLen > 0) {
          body += sectionHeader + profileText.slice(0, cutLen) + '\n\n';
        }
      }
    }

    // 2. 项目资料
    const enabledProjects = mem.projects.filter(
      (p) => p.enabled && (p.title.trim() || p.content.trim())
    );
    if (enabledProjects.length > 0 && !anyTruncated) {
      const projectItems = enabledProjects.map((p) => {
        const title = p.title.trim() || '未命名项目';
        return `- ${title}：${p.content.trim()}`;
      });
      const res = fitBlockWithBudget(
        '【项目资料】\n',
        projectItems,
        remaining()
      );
      if (res.text) {
        body += res.text + '\n';
      }
      if (res.truncated) {
        anyTruncated = true;
      }
    } else if (enabledProjects.length > 0) {
      anyTruncated = true;
    }

    // 3. 过往对话摘要（新 -> 旧）
    const selectedSummaries =
      recentLimit > 0
        ? mem.summaries.slice(-recentLimit).reverse()
        : [];
    if (selectedSummaries.length > 0 && !anyTruncated) {
      const summaryItems = selectedSummaries.map((s) => {
        const prefix = [s.date, s.title].filter(Boolean).join(' ');
        return `- ${prefix ? prefix + '：' : ''}${s.summary.trim()}`;
      });
      const res = fitBlockWithBudget(
        '【过往对话摘要】\n',
        summaryItems,
        remaining()
      );
      if (res.text) {
        body += res.text + '\n';
      }
      if (res.truncated) {
        anyTruncated = true;
      }
    } else if (selectedSummaries.length > 0) {
      anyTruncated = true;
    }

    // 4. 参考的历史对话（勾选的 ID）
    const idSet = new Set(mem.settings.includeHistoryIds);
    const chosenHistory = mem.history.filter((h) => idSet.has(h.id));
    if (chosenHistory.length > 0 && !anyTruncated) {
      const historyItems = chosenHistory.map((h) => {
        const timePart = h.time ? `[${h.time}] ` : '';
        const respPart = h.response ? `\n  AI：${h.response.trim()}` : '';
        return `- ${timePart}我：${h.prompt.trim()}${respPart}`;
      });
      const res = fitBlockWithBudget(
        '【参考的历史对话】\n',
        historyItems,
        remaining()
      );
      if (res.text) {
        body += res.text + '\n';
      }
      if (res.truncated) {
        anyTruncated = true;
      }
    } else if (chosenHistory.length > 0) {
      anyTruncated = true;
    }

    let result = body.trimEnd();
    if (anyTruncated) {
      result += '\n\n' + TRUNCATION_NOTICE;
    }
    return result;
  }

  function compileSavedInfo(rawMem) {
    const mem = normalizeMemory(rawMem);
    const lines = mem.profile
      .split(/\r?\n/)
      .map((line) => line.replace(/^[\s\-*•]+/, '').trim())
      .filter((line) => line.length > 0);

    const out = [];
    for (const line of lines) {
      if (line.length <= 200) {
        out.push(line);
      } else {
        for (let i = 0; i < line.length; i += 200) {
          out.push(line.slice(i, i + 200));
        }
      }
    }
    return out;
  }

  function compileMarkdown(rawMem, budget) {
    const mem = normalizeMemory(rawMem);
    const maxLen = typeof budget === 'number' && budget > 0 ? budget : 8000;

    const header =
      '# 我的长期记忆（由 Gemini 记忆保管箱生成）\n' +
      '<!-- 提示：此块内容会作为本地 AI 工具的长期上下文，过长会在每次对话中消耗较多 token。 -->\n\n';
    let md = header;
    let truncated = false;

    const profileText = mem.profile.trim();
    if (profileText) {
      const block = '## 个人信息与偏好\n\n' + profileText + '\n\n';
      if (md.length + block.length <= maxLen) {
        md += block;
      } else {
        truncated = true;
        const avail = Math.max(0, maxLen - md.length - 60);
        if (avail > 0) {
          md += '## 个人信息与偏好\n\n' + profileText.slice(0, avail) + '\n\n';
        }
      }
    }

    const enabledProjects = mem.projects.filter(
      (p) => p.enabled && (p.title.trim() || p.content.trim())
    );
    if (enabledProjects.length > 0 && !truncated) {
      const items = enabledProjects.map(
        (p) => `### ${p.title.trim() || '未命名项目'}\n${p.content.trim()}\n`
      );
      const res = fitBlockWithBudget(
        '## 项目资料\n\n',
        items,
        maxLen - md.length - 40
      );
      if (res.text) {
        md += res.text + '\n';
      }
      if (res.truncated) {
        truncated = true;
      }
    } else if (enabledProjects.length > 0) {
      truncated = true;
    }

    const recentCount = mem.settings.recentSummaries || 10;
    const recentSummaries =
      recentCount > 0 ? mem.summaries.slice(-recentCount).reverse() : [];
    if (recentSummaries.length > 0 && !truncated) {
      const items = recentSummaries.map((s) => {
        const label = [s.date, s.title].filter(Boolean).join(' ');
        return `- **${label || '摘要'}**：${s.summary.trim()}`;
      });
      const res = fitBlockWithBudget(
        '## 近期对话摘要\n\n',
        items,
        maxLen - md.length - 40
      );
      if (res.text) {
        md += res.text + '\n';
      }
      if (res.truncated) {
        truncated = true;
      }
    } else if (recentSummaries.length > 0) {
      truncated = true;
    }

    md = md.trimEnd();
    if (truncated) {
      md += '\n\n' + TRUNCATION_NOTICE;
    }
    return md + '\n';
  }

  function decodeHtmlEntities(str) {
    if (!str) return '';
    const named = {
      '&amp;': '&',
      '&lt;': '<',
      '&gt;': '>',
      '&quot;': '"',
      '&#39;': "'",
      '&apos;': "'",
      '&nbsp;': ' '
    };
    return str
      .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gi, (m) => {
        const lower = m.toLowerCase();
        return named[lower] || m;
      })
      .replace(/&#(\d+);/g, (_, code) => {
        const num = Number(code);
        return Number.isFinite(num) ? String.fromCodePoint(num) : _;
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const num = parseInt(hex, 16);
        return Number.isFinite(num) ? String.fromCodePoint(num) : _;
      });
  }

  function htmlToPlainText(html) {
    if (!html || typeof html !== 'string') return '';
    const withNewlines = html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ');
    const stripped = withNewlines.replace(/<[^>]+>/g, '');
    return decodeHtmlEntities(stripped)
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function stripPromptPrefix(title) {
    if (!title || typeof title !== 'string') return '';
    const trimmed = decodeHtmlEntities(title).trim();
    const patterns = [
      /^Prompted\s+/i,
      /^Asked\s+/i,
      /^已提问[：:\s]*/,
      /^提问[：:\s]*/,
      /^向\s*Gemini\s*提问[：:\s]*/i
    ];
    for (const re of patterns) {
      if (re.test(trimmed)) {
        return trimmed.replace(re, '').trim();
      }
    }
    return '';
  }

  function parseTakeoutJson(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (err) {
      throw new Error('Takeout JSON 文件格式无效，无法解析：' + err.message);
    }
    if (!Array.isArray(data)) {
      throw new Error('Takeout JSON 顶层结构不是数组，请确认导出时选择了「我的活动 -> Gemini Apps（JSON 格式）」。');
    }

    const items = [];
    let skipped = 0;

    for (const entry of data) {
      if (!entry || typeof entry !== 'object') {
        skipped += 1;
        continue;
      }
      const prompt = stripPromptPrefix(entry.title || '');
      if (!prompt) {
        skipped += 1;
        continue;
      }

      let response = '';
      if (Array.isArray(entry.safeHtmlItem) && entry.safeHtmlItem.length > 0) {
        response = entry.safeHtmlItem
          .map((item) => htmlToPlainText(item && item.html ? item.html : ''))
          .filter(Boolean)
          .join('\n\n');
      }

      items.push({
        id: uid(),
        time: String(entry.time || '').trim(),
        prompt,
        response,
        source: 'takeout'
      });
    }

    return { items, skipped };
  }

  function parseTakeoutHtml(htmlString, DOMParserCtor) {
    if (typeof htmlString !== 'string' || !htmlString.trim()) {
      throw new Error('Takeout HTML 内容为空。');
    }
    const Parser =
      DOMParserCtor || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    if (!Parser) {
      throw new Error('当前环境缺少 DOMParser，无法解析 HTML。');
    }

    const doc = new Parser().parseFromString(htmlString, 'text/html');
    const cells = doc.querySelectorAll('.outer-cell');
    if (!cells || cells.length === 0) {
      throw new Error('未在 HTML 中找到 Takeout 活动记录节点（.outer-cell）。');
    }

    const items = [];
    let skipped = 0;

    cells.forEach((outer) => {
      const contentCells = Array.from(outer.querySelectorAll('.content-cell'));
      if (contentCells.length === 0) {
        skipped += 1;
        return;
      }

      const firstCell = contentCells[0];
      const rawFirstText = (firstCell.innerText || firstCell.textContent || '').trim();
      const lines = rawFirstText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      let prompt = '';
      let time = '';
      for (const line of lines) {
        if (!prompt) {
          const stripped = stripPromptPrefix(line);
          if (stripped) {
            prompt = stripped;
            continue;
          }
        }
        if (!time && /\d{4}/.test(line)) {
          time = line;
        }
      }

      if (!prompt) {
        skipped += 1;
        return;
      }

      const responseParts = contentCells
        .slice(1)
        .map((c) => (c.innerText || c.textContent || '').trim())
        .filter(Boolean);

      items.push({
        id: uid(),
        time,
        prompt,
        response: responseParts.join('\n\n'),
        source: 'takeout'
      });
    });

    return { items, skipped };
  }

  function historyKey(item) {
    const time = String((item && item.time) || '').trim();
    const promptHead = String((item && item.prompt) || '')
      .trim()
      .slice(0, 100);
    return `${time}||${promptHead}`;
  }

  function mergeHistory(existing, incoming) {
    const base = Array.isArray(existing) ? existing.slice() : [];
    const seen = new Set(base.map(historyKey));
    let added = 0;

    if (Array.isArray(incoming)) {
      for (const item of incoming) {
        if (!item || !String(item.prompt || '').trim()) continue;
        const key = historyKey(item);
        if (seen.has(key)) continue;
        seen.add(key);
        base.push({
          id: item.id || uid(),
          time: String(item.time || '').trim(),
          prompt: String(item.prompt || '').trim(),
          response: String(item.response || '').trim(),
          source: item.source === 'scraped' ? 'scraped' : 'takeout'
        });
        added += 1;
      }
    }

    return { history: base, added };
  }

  function searchHistory(history, keyword) {
    if (!Array.isArray(history)) return [];
    const q = String(keyword || '').trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) => {
      const p = String(item.prompt || '').toLowerCase();
      const r = String(item.response || '').toLowerCase();
      const t = String(item.time || '').toLowerCase();
      return p.includes(q) || r.includes(q) || t.includes(q);
    });
  }

  function exportJson(mem) {
    return JSON.stringify(normalizeMemory(mem), null, 2);
  }

  function importJson(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw new Error('备份文件不是合法的 JSON：' + err.message);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('备份文件格式不正确：顶层必须是 JSON 对象。');
    }
    const looksValid =
      'profile' in parsed ||
      'projects' in parsed ||
      'summaries' in parsed ||
      'history' in parsed ||
      'version' in parsed;
    if (!looksValid) {
      throw new Error('备份文件缺少记忆字段，请确认选择的是本工具导出的备份文件。');
    }
    return normalizeMemory(parsed);
  }

  const MemoryCore = {
    STORAGE_KEY,
    PROMPT_HEADER,
    TRUNCATION_NOTICE,
    uid,
    defaultMemory,
    normalizeMemory,
    compilePrompt,
    compileSavedInfo,
    compileMarkdown,
    parseTakeoutJson,
    parseTakeoutHtml,
    mergeHistory,
    searchHistory,
    exportJson,
    importJson
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MemoryCore;
  } else {
    root.MemoryCore = MemoryCore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
