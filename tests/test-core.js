'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const MemoryCore = require('../extension/lib/memory-core.js');

function testNormalizeMemory() {
  const empty = MemoryCore.normalizeMemory(null);
  assert.strictEqual(empty.version, 1);
  assert.strictEqual(empty.profile, '');
  assert.deepStrictEqual(empty.projects, []);
  assert.deepStrictEqual(empty.summaries, []);
  assert.deepStrictEqual(empty.history, []);
  assert.strictEqual(empty.settings.autoInject, false);
  assert.strictEqual(empty.settings.charBudget, 20000);
  assert.strictEqual(empty.settings.recentSummaries, 10);
  assert.deepStrictEqual(empty.settings.includeHistoryIds, []);

  const partial = MemoryCore.normalizeMemory({
    profile: '叫我小李',
    projects: [{ title: '项目A', content: '细节' }],
    settings: { autoInject: true }
  });
  assert.strictEqual(partial.profile, '叫我小李');
  assert.strictEqual(partial.projects.length, 1);
  assert.strictEqual(partial.projects[0].enabled, true);
  assert.strictEqual(partial.settings.autoInject, true);
  assert.strictEqual(partial.settings.charBudget, 20000);
}

function testCompilePromptAndTruncation() {
  const mem = MemoryCore.normalizeMemory({
    profile: '我是后端工程师，偏好简体中文。',
    projects: [
      { id: 'p1', title: '订单系统', content: '使用 Go 和 PostgreSQL', enabled: true },
      { id: 'p2', title: '已归档项目', content: '不应该出现', enabled: false }
    ],
    summaries: [
      { id: 's1', date: '2026-11-01', title: '第一次讨论', summary: '确定了数据库表结构' },
      { id: 's2', date: '2026-11-05', title: '第二次讨论', summary: '确定了缓存淘汰策略' }
    ],
    history: [
      { id: 'h1', time: '2026-11-06', prompt: 'Redis 用什么过期策略？', response: '建议 volatile-lru' },
      { id: 'h2', time: '2026-11-07', prompt: '未勾选的问题', response: '不应该出现' }
    ],
    settings: {
      charBudget: 20000,
      recentSummaries: 5,
      includeHistoryIds: ['h1']
    }
  });

  const full = MemoryCore.compilePrompt(mem);
  assert(full.includes('【个人信息与偏好】'));
  assert(full.includes('我是后端工程师，偏好简体中文。'));
  assert(full.includes('【项目资料】'));
  assert(full.includes('订单系统'));
  assert(!full.includes('已归档项目'));
  assert(full.includes('【过往对话摘要】'));
  assert(full.includes('第二次讨论'));
  assert(full.includes('【参考的历史对话】'));
  assert(full.includes('Redis 用什么过期策略？'));
  assert(!full.includes('未勾选的问题'));
  assert(!full.includes(MemoryCore.TRUNCATION_NOTICE));

  // 小预算截断测试：优先保留 profile，且带截断提示
  const longMem = MemoryCore.normalizeMemory({
    profile: '核心个人偏好：必须保留。',
    projects: [
      { id: 'p1', title: '超长项目', content: 'A'.repeat(600), enabled: true }
    ],
    summaries: [
      { id: 's1', date: '2026-11-01', title: '摘要', summary: 'B'.repeat(400) }
    ],
    settings: { charBudget: 260, recentSummaries: 5, includeHistoryIds: [] }
  });

  const truncated = MemoryCore.compilePrompt(longMem);
  assert(truncated.includes('核心个人偏好：必须保留。'));
  assert(truncated.includes(MemoryCore.TRUNCATION_NOTICE));
  assert(truncated.length <= 260);
}

function testCompileSavedInfo() {
  const longLine = '超长偏好：' + '测试'.repeat(120);
  const mem = MemoryCore.normalizeMemory({
    profile: `\n- 称呼我阿明\n  * 喜欢简洁代码\n\n${longLine}\n`
  });
  const lines = MemoryCore.compileSavedInfo(mem);
  assert.strictEqual(lines[0], '称呼我阿明');
  assert.strictEqual(lines[1], '喜欢简洁代码');
  assert(lines.length >= 4);
  lines.forEach((line) => {
    assert(line.length > 0 && line.length <= 200);
  });
}

function testParseTakeoutJson() {
  const fixturePath = path.join(__dirname, 'fixtures', 'takeout-sample.json');
  const raw = fs.readFileSync(fixturePath, 'utf8');
  const parsed = MemoryCore.parseTakeoutJson(raw);

  assert.strictEqual(parsed.items.length, 3);
  assert.strictEqual(parsed.skipped, 1);

  assert.strictEqual(parsed.items[0].prompt, '帮我写一个 React & TypeScript 的按钮组件');
  assert(parsed.items[0].response.includes('const Button = () => <button>点击</button>;'));

  assert.strictEqual(parsed.items[1].prompt, "How do I use PowerShell's Invoke-RestMethod?");
  assert(parsed.items[1].response.includes('You can pass headers & body like this:'));
  assert(parsed.items[1].response.includes('Invoke-RestMethod -Uri $url'));

  assert.strictEqual(parsed.items[2].prompt, '把今天的会议纪要整理成待办清单');
  assert(parsed.items[2].response.includes('- 完成接口联调'));
}

function testMergeHistoryDedup() {
  const existing = [
    { id: '1', time: '2026-10-12', prompt: '你好', response: '你好！', source: 'takeout' }
  ];
  const incoming = [
    { id: '2', time: '2026-10-12', prompt: '你好', response: '重复了', source: 'takeout' },
    { id: '3', time: '2026-10-13', prompt: '新问题', response: '新回答', source: 'takeout' }
  ];
  const res = MemoryCore.mergeHistory(existing, incoming);
  assert.strictEqual(res.added, 1);
  assert.strictEqual(res.history.length, 2);
}

function testImportExportJson() {
  const mem = MemoryCore.normalizeMemory({ profile: '测试备份' });
  const text = MemoryCore.exportJson(mem);
  const restored = MemoryCore.importJson(text);
  assert.strictEqual(restored.profile, '测试备份');

  assert.throws(() => MemoryCore.importJson('{bad json'), /不是合法的 JSON/);
  assert.throws(() => MemoryCore.importJson('[]'), /顶层必须是 JSON 对象/);
  assert.throws(() => MemoryCore.importJson('{"foo":1}'), /缺少记忆字段/);
  assert.throws(() => MemoryCore.parseTakeoutJson('{"notArray":true}'), /不是数组/);
}

function run() {
  const tests = [
    testNormalizeMemory,
    testCompilePromptAndTruncation,
    testCompileSavedInfo,
    testParseTakeoutJson,
    testMergeHistoryDedup,
    testImportExportJson
  ];
  tests.forEach((fn) => {
    fn();
    console.log('PASS:', fn.name);
  });
  console.log(`全部 ${tests.length} 组测试通过！`);
}

run();
