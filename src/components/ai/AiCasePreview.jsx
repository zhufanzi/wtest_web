import React from 'react';
import { Button, Chip, Input, TextArea } from '@heroui/react';
import { PriorityBadge } from '../common/Badges.jsx';
import { validateCases } from '../../lib/testgenMap.js';

/**
 * 生成结果预览表：勾选、就地编辑、查看问题、提交入库。
 * 校验规则与入库时的规则一致（validateCases），避免用户点提交后才发现问题。
 */
export default function AiCasePreview({ cases, selected, onToggle, onToggleAll, onCommit, busy }){
  const [expanded, setExpanded] = React.useState(() => new Set());
  const [draft, setDraft] = React.useState(() => ({}));
  const problems = React.useMemo(() => validateCases(cases), [cases]);
  const problemKeys = React.useMemo(() => {
    const map = new Map();
    cases.forEach((c, i) => {
      const list = [];
      if (!String(c.name || '').trim()) list.push('名称为空');
      if (!String(c.steps || '').trim()) list.push('缺步骤');
      if (!String(c.expected || '').trim()) list.push('缺预期');
      if (list.length) map.set(i, list);
    });
    return map;
  }, [cases]);

  const allChecked = cases.length > 0 && selected.size === cases.length;

  const toggleExpand = (i) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  };

  const update = (i, key, value) => {
    setDraft(prev => ({ ...prev, [i]: { ...(prev[i] || {}), [key]: value } }));
  };

  const valueOf = (i, key) => {
    const d = draft[i];
    return d && d[key] !== undefined ? d[key] : (cases[i] ? cases[i][key] : '');
  };

  return (
    <div className="ai-panel">
      <div className="ai-panel-title">
        生成结果（{selected.size}/{cases.length} 已选）
        {problems.length ? <span className="ai-warn">· {problems.length} 处待处理</span> : null}
      </div>

      {problems.length ? (
        <div className="ai-tip ai-warn-box">
          {problems.slice(0, 6).map((p, i) => <div key={i}>{p}</div>)}
          {problems.length > 6 ? <div>……其余 {problems.length - 6} 处</div> : null}
        </div>
      ) : null}

      <div className="ai-case-list">
        <div className="ai-case-head">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={e => onToggleAll(e.target.checked)}
            aria-label="全选"
          />
          <span className="ai-c-name">用例名称</span>
          <span className="ai-c-module">模块</span>
          <span className="ai-c-pri">优先级</span>
          <span className="ai-c-act">操作</span>
        </div>
        {cases.map((c, i) => (
          <React.Fragment key={i}>
            <div className={'ai-case-row' + (selected.has(i) ? ' sel' : '')}>
              <input
                type="checkbox"
                checked={selected.has(i)}
                onChange={() => onToggle(i)}
                aria-label={'选择 ' + c.name}
              />
              <span className="ai-c-name" title={c.name}>{c.name}</span>
              <span className="ai-c-module" title={c.module}>{c.module || '—'}</span>
              <span className="ai-c-pri"><PriorityBadge priority={valueOf(i, 'priority')} /></span>
              <span className="ai-c-act">
                <Button size="sm" variant="ghost" onPress={() => toggleExpand(i)}>
                  {expanded.has(i) ? '收起' : '编辑'}
                </Button>
              </span>
            </div>
            {problemKeys.has(i) ? (
              <div className="ai-case-problem">第 {i + 1} 条：{problemKeys.get(i).join('、')}</div>
            ) : null}
            {expanded.has(i) ? (
              <div className="ai-case-edit">
                <label>
                  <span>用例名称</span>
                  <Input
                    size="sm"
                    value={valueOf(i, 'name')}
                    onValueChange={v => update(i, 'name', v)}
                  />
                </label>
                <label>
                  <span>所属模块</span>
                  <Input
                    size="sm"
                    value={valueOf(i, 'module')}
                    onValueChange={v => update(i, 'module', v)}
                  />
                </label>
                <label className="ai-c-full">
                  <span>前置条件</span>
                  <Input
                    size="sm"
                    value={valueOf(i, 'precondition')}
                    onValueChange={v => update(i, 'precondition', v)}
                  />
                </label>
                <label className="ai-c-full">
                  <span>步骤</span>
                  <TextArea
                    rows={4}
                    value={valueOf(i, 'steps')}
                    onValueChange={v => update(i, 'steps', v)}
                  />
                </label>
                <label className="ai-c-full">
                  <span>预期</span>
                  <TextArea
                    rows={4}
                    value={valueOf(i, 'expected')}
                    onValueChange={v => update(i, 'expected', v)}
                  />
                </label>
                {c.note ? <div className="ai-tip ai-c-full">{c.note}</div> : null}
              </div>
            ) : null}
          </React.Fragment>
        ))}
      </div>

      <div className="ai-row">
        <Button size="sm" variant="primary" onPress={onCommit} isDisabled={busy}>
          写入所选用例
        </Button>
        <Chip size="sm" variant="soft">{selected.size} 条待写入</Chip>
      </div>
    </div>
  );
}
