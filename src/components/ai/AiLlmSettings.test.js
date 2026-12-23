import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK_PROVIDERS } from '../../lib/aiProviders.js';

/**
 * 提供商下拉的兜底列表。
 *
 * 背景：/api/ai/llm-configs/providers 未部署或网络不通时，服务端返回的列表为空，
 * 会出现「提供商无法选择」。因此组件内置一份兜底列表，界面必须始终有可选项。
 * 这里锁定它的完整性，避免以后被误删或被空数组覆盖。
 */

test('兜底提供商列表非空，保证下拉永远有选项', () => {
  assert.ok(Array.isArray(FALLBACK_PROVIDERS));
  assert.ok(FALLBACK_PROVIDERS.length >= 5);
});

test('兜底列表的每项都有 id 与 label（渲染 ListBoxItem 的必要字段）', () => {
  for (const p of FALLBACK_PROVIDERS) {
    assert.equal(typeof p.id, 'string');
    assert.ok(p.id.length > 0, 'id 不能为空');
    assert.equal(typeof p.label, 'string');
    assert.ok(p.label.length > 0, 'label 不能为空');
  }
});

test('兜底列表的 id 唯一，避免 ListBox 出现重复 key', () => {
  const ids = FALLBACK_PROVIDERS.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('兜底列表包含常用提供商与「自定义」入口', () => {
  const ids = FALLBACK_PROVIDERS.map(p => p.id);
  for (const expected of ['deepseek', 'openai', 'qwen', 'minimax', 'custom']) {
    assert.ok(ids.includes(expected), '缺少提供商: ' + expected);
  }
});

test('custom 之外的提供商都带默认 base_url', () => {
  for (const p of FALLBACK_PROVIDERS) {
    if (p.id === 'custom') continue;
    assert.ok(String(p.base_url || '').startsWith('http'), p.id + ' 缺少 base_url');
  }
});
