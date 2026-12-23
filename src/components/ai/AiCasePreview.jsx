import React from 'react';
import { Button, Chip, Input, Label, TextArea, TextField } from '@heroui/react';
import { PriorityBadge } from '../common/Badges.jsx';
import { validateCases } from '../../lib/testgenMap.js';

/**
 * 生成结果预览表：勾选、就地编辑、查看问题、提交入库。
 *
 * 编辑必须真实回写到调用方的用例状态（onEdit）：早前只写本地 draft，
 * 用户改完步骤再点写入，落盘的仍是空值，表现为「怎么补都没内容」。
 * 没有 onEdit 时（如单纯渲染场景）退化为本地草稿，不改动入参。
 */
export default function AiCasePreview({ cases, selected, onToggle, onToggleAll, onCommit, onEdit, busy }){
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

  // 选中项里若仍缺名称/步骤/预期，写入必然被拦；提前禁用并说明原因，
  // 比让用户点了再弹「格式校验未通过」更清楚（也避免误以为是平台故障）。
  const badSelected = React.useMemo(() => {
    let count = 0;
    for (const i of selected) if (problemKeys.has(i)) count++;
    return count;
  }, [selected, problemKeys]);
  const blocked = badSelected
    ? `所选用例中有 ${badSelected} 条缺名称/步骤/预期，请点「编辑」补齐或取消勾选`
    : '';


  const toggleExpand = (i) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  };

  const update = (i, key, value) => {
    if (onEdit) { onEdit(i, key, value); return; }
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
                {/* 只能用 TextField 包住 Input/TextArea：HeroUI v3 里直接给
                    Input/TextArea 传 value + onValueChange 会被忽略，字段变只读，
                    表现为「预览里怎么补步骤都补不上」。 */}
                <TextField value={valueOf(i, 'name')} onChange={v => update(i, 'name', v)}>
                  <Label>用例名称</Label>
                  <Input size="sm" />
                </TextField>
                <TextField value={valueOf(i, 'module')} onChange={v => update(i, 'module', v)}>
                  <Label>所属模块</Label>
                  <Input size="sm" />
                </TextField>
                <TextField className="ai-c-full" value={valueOf(i, 'precondition')} onChange={v => update(i, 'precondition', v)}>
                  <Label>前置条件</Label>
                  <Input size="sm" />
                </TextField>
                <TextField className="ai-c-full" value={valueOf(i, 'steps')} onChange={v => update(i, 'steps', v)}>
                  <Label>步骤</Label>
                  <TextArea rows={4} />
                </TextField>
                <TextField className="ai-c-full" value={valueOf(i, 'expected')} onChange={v => update(i, 'expected', v)}>
                  <Label>预期</Label>
                  <TextArea rows={4} />
                </TextField>
                {c.note ? <div className="ai-tip ai-c-full">{c.note}</div> : null}
              </div>
            ) : null}
          </React.Fragment>
        ))}
      </div>

      <div className="ai-row">
        <Button size="sm" variant="primary" onPress={onCommit} isDisabled={busy || blocked}>
          写入所选用例
        </Button>
        <Chip size="sm" variant="soft">{selected.size} 条待写入</Chip>
        {blocked ? <span className="ai-tip ai-warn-inline">{blocked}</span> : null}
      </div>
    </div>
  );
}
