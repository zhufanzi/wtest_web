import React from 'react';
import { Button, Input, TextArea, TextField, Label, Chip } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import {
  apiAiParseDoc, apiAiStream, apiTestgenGenerate, apiTestgenProgress,
  apiTestgenConfirm, apiTestgenCases, apiAiCreateRequirement,
} from '../../lib/api.js';
import { toPlatformCases } from '../../lib/testgenMap.js';
import AiCasePreview from './AiCasePreview.jsx';

/**
 * AI 工作台：需求输入 → 生成 → 预览 → 入库。
 *
 * 两种引擎：
 *   快速生成：平台内置引擎（/api/ai/stream），一次调用，适合补全单条或小批量；
 *   深度生成：testgen 多智能体流水线（Phase1 分析 → 人工评审 → Phase2 分批生成）。
 *
 * 落库统一走平台的 CSV 契约：调用方（AiDialog）拿到 cases 后写入目标文件。
 */

const MODES = [
  { id: 'quick', label: '快速生成', hint: '平台内置引擎，一次调用，适合补全与快速起草' },
  { id: 'deep', label: '深度生成', hint: 'testgen 多智能体：需求分析 → 人工评审 → 分批生成' },
];

/** 把流式返回的文本解析成用例数组（兼容对象/数组两种形态）。 */
function parseCases(text) {
  let value = text;
  if (typeof value === 'string') {
    const fenced = value.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenced) value = fenced[1].trim();
    try { value = JSON.parse(value); } catch { return []; }
  }
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.cases)) return value.cases;
  return [];
}

export default function AiWorkspace({ actions, target, onCasesReady }){
  const { domain } = useApp();
  const [mode, setMode] = React.useState('quick');
  const [title, setTitle] = React.useState('');
  const [content, setContent] = React.useState('');
  const [fileName, setFileName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [stage, setStage] = React.useState('');
  const [progressText, setProgressText] = React.useState('');
  const [cases, setCases] = React.useState([]);
  const [selected, setSelected] = React.useState(() => new Set());
  const [plan, setPlan] = React.useState(null);   // testgen Phase1 的测试计划
  const [requirementId, setRequirementId] = React.useState(null);
  const [taskId, setTaskId] = React.useState('');
  const fileRef = React.useRef(null);
  const pollRef = React.useRef(null);

  React.useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const targetLabel = target && target.rel
    ? target.rel
    : '（未指定落点，将使用所选文件所在位置）';

  const setAllSelected = (list, checked) => {
    setSelected(prev => {
      const next = new Set(prev);
      list.forEach((c, i) => { if (checked) next.add(i); else next.delete(i); });
      return next;
    });
  };

  const toggle = (index) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  };

  /* ---------- 文档解析 ---------- */
  const onPickFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setBusy(true);
    setStage('正在解析文档…');
    try {
      const result = await apiAiParseDoc(file);
      setContent(result.text || '');
      setFileName(file.name || '');
      if (!title) setTitle(String(file.name || '').replace(/\.[^.]+$/, ''));
      setStage('');
      actions.toast(`已解析 ${result.type}：${result.length} 字${result.truncated ? '（内容过长已截断）' : ''}`, 'success');
    } catch (error) {
      setStage('');
      actions.toast(error.message || '文档解析失败', 'danger');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  /* ---------- 快速生成 ---------- */
  const runQuick = async () => {
    if (!content.trim()) { actions.toast('请先填写或上传需求内容', 'warning'); return; }
    setBusy(true);
    setStage('正在生成…');
    setProgressText('');
    try {
      const full = await apiAiStream({
        type: 'case_generation',
        title,
        query: title || content.slice(0, 40),
        vars: {
          requirement_content: content,
          plan_summary: '（直接依据需求正文生成，未做阶段一分析）',
          test_points: '（覆盖需求的正向、异常、边界、权限、状态流转）',
        },
        target,
      }, (_delta, accumulated) => {
        setProgressText(accumulated.slice(-400));
      });
      const list = parseCases(full);
      if (!list.length) {
        actions.toast('模型未返回可解析的用例', 'warning');
      } else {
        const mapped = toPlatformCases(list);
        setCases(mapped);
        setSelected(new Set(mapped.map((_c, i) => i)));
        actions.toast(`已生成 ${mapped.length} 条用例`, 'success');
      }
    } catch (error) {
      actions.toast(error.message || '生成失败', 'danger');
    } finally {
      setBusy(false);
      setStage('');
      setProgressText('');
    }
  };

  /* ---------- 深度生成 ---------- */
  const runDeep = async () => {
    if (!title.trim()) { actions.toast('请填写需求标题', 'warning'); return; }
    if (!content.trim()) { actions.toast('请先填写或上传需求内容', 'warning'); return; }
    setBusy(true);
    setStage('正在提交需求分析…');
    try {
      // 需求先落平台 D1：testgen 挂掉时草稿仍在平台侧
      const created = await apiAiCreateRequirement({
        title, content, sourceFile: fileName, target: target || {},
      });
      const reqId = created.id;
      setRequirementId(reqId);

      const started = await apiTestgenGenerate({
        title, content, sourceFile: fileName, target: target || {}, requirementId: reqId,
      });
      setTaskId(started.taskId);
      setStage('正在分析需求…');
      pollRef.current = setInterval(async () => {
        try {
          const res = await apiTestgenProgress(started.taskId);
          const p = res.progress || {};
          const message = p.message || p.progress_message || '';
          if (message) setProgressText(message);
          const status = String(p.status || '');
          if (status === 'completed' || status === 'finished') {
            clearInterval(pollRef.current);
            pollRef.current = null;
            setStage('分析完成，正在读取测试计划…');
            await loadPlan(reqId, started.taskId);
          } else if (status === 'failed') {
            clearInterval(pollRef.current);
            pollRef.current = null;
            setBusy(false);
            setStage('');
            actions.toast('需求分析失败：' + (message || '未知错误'), 'danger');
          }
        } catch (error) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy(false);
          setStage('');
          actions.toast(error.message || '查询进度失败', 'danger');
        }
      }, 2000);
    } catch (error) {
      setBusy(false);
      setStage('');
      actions.toast(error.message || '提交生成失败', 'danger');
    }
  };

  /** 读取 Phase1 测试计划并弹出评审。 */
  const loadPlan = async (reqId, tid) => {
    try {
      const res = await apiTestgenAnalysis(reqId);
      setPlan({ data: res.analysis, requirementId: reqId, taskId: tid });
    } catch (error) {
      setBusy(false);
      setStage('');
      actions.toast(error.message || '读取测试计划失败', 'danger');
    }
  };

  /** 确认测试计划 → 进入 Phase2。 */
  const confirmPlan = async () => {
    if (!plan) return;
    setBusy(true);
    setStage('已开始分批生成，请稍候…');
    try {
      await apiTestgenConfirm({
        requirementId: plan.requirementId,
        taskId: plan.taskId,
        reviewedPlan: plan.data,
      });
      setPlan(null);
      pollRef.current = setInterval(async () => {
        try {
          const res = await apiTestgenProgress(plan.taskId);
          const p = res.progress || {};
          const message = p.message || p.progress_message || '';
          if (message) setProgressText(message);
          const status = String(p.status || '');
          if (status === 'completed' || status === 'finished') {
            clearInterval(pollRef.current);
            pollRef.current = null;
            await loadCases(plan.requirementId);
          } else if (status === 'failed') {
            clearInterval(pollRef.current);
            pollRef.current = null;
            setBusy(false);
            setStage('');
            actions.toast('生成失败：' + (message || '未知错误'), 'danger');
          }
        } catch (error) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy(false);
          setStage('');
          actions.toast(error.message || '查询进度失败', 'danger');
        }
      }, 3000);
    } catch (error) {
      setBusy(false);
      setStage('');
      actions.toast(error.message || '确认测试计划失败', 'danger');
    }
  };

  /** 拉取生成好的用例。 */
  const loadCases = async (reqId) => {
    setStage('正在读取生成的用例…');
    try {
      const res = await apiTestgenCases(reqId);
      const mapped = toPlatformCases(res.items || []);
      setCases(mapped);
      setSelected(new Set(mapped.map((_c, i) => i)));
      setBusy(false);
      setStage('');
      actions.toast(`已生成 ${mapped.length} 条用例`, 'success');
    } catch (error) {
      setBusy(false);
      setStage('');
      actions.toast(error.message || '读取用例失败', 'danger');
    }
  };

  /* ---------- 入库 ---------- */
  const commit = () => {
    const picked = cases.filter((_c, i) => selected.has(i));
    if (!picked.length) { actions.toast('请至少选择一条用例', 'warning'); return; }
    if (onCasesReady) onCasesReady(picked);
  };

  const planItems = plan && plan.data && Array.isArray(plan.data.items) ? plan.data.items : [];

  return (
    <div className="ai-ws">
      <div className="ai-mode">
        {MODES.map(m => (
          <button
            key={m.id}
            type="button"
            className={'ai-mode-btn' + (mode === m.id ? ' active' : '')}
            onClick={() => { setMode(m.id); setPlan(null); setCases([]); }}
            disabled={busy}
          >
            <b>{m.label}</b>
            <span>{m.hint}</span>
          </button>
        ))}
      </div>

      <div className="ai-field">
        <TextField value={title} onChange={setTitle} isDisabled={busy}>
          <Label>需求标题</Label>
          <Input placeholder="如：订单提交与限额校验" />
        </TextField>
      </div>

      <div className="ai-field">
        <TextField value={content} onChange={setContent} isDisabled={busy}>
          <Label>需求内容</Label>
          <TextArea rows={7} placeholder="粘贴需求正文，或上传 docx / pdf / txt / md 文件" />
        </TextField>
      </div>

      <div className="ai-row">
        <Button size="sm" variant="secondary" onPress={() => fileRef.current && fileRef.current.click()} isDisabled={busy}>
          上传需求文档…
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".docx,.pdf,.txt,.md,.markdown"
          style={{ display: 'none' }}
          onChange={onPickFile}
        />
        {fileName ? <Chip size="sm" variant="soft">{fileName}</Chip> : null}
        <span className="ai-target">落点：{targetLabel}</span>
      </div>

      <div className="ai-row">
        <Button
          size="sm"
          variant="primary"
          onPress={mode === 'quick' ? runQuick : runDeep}
          isDisabled={busy}
        >
          {mode === 'quick' ? '开始生成' : '提交分析'}
        </Button>
        {busy ? <span className="ai-status">{stage}</span> : null}
      </div>
      {progressText ? <pre className="ai-log">{progressText}</pre> : null}

      {plan ? (
        <div className="ai-panel">
          <div className="ai-panel-title">测试计划评审（确认后开始生成）</div>
          <div className="ai-plan-list">
            {planItems.length ? planItems.map((item, i) => (
              <div key={i} className="ai-plan-item">
                <b>{item.title || item.name || ('模块 ' + (i + 1))}</b>
                <span>{item.priority || ''}</span>
                <div className="ai-plan-points">
                  {(item.points || []).map((p, j) => (
                    <Chip key={j} size="sm" variant="soft">{typeof p === 'string' ? p : (p.title || p.name || '')}</Chip>
                  ))}
                </div>
              </div>
            )) : <div className="ai-tip">未解析到模块列表，将直接进入生成阶段。</div>}
          </div>
          <div className="ai-row">
            <Button size="sm" variant="primary" onPress={confirmPlan} isDisabled={busy}>确认并开始生成</Button>
            <Button size="sm" variant="ghost" onPress={() => setPlan(null)} isDisabled={busy}>返回修改</Button>
          </div>
        </div>
      ) : null}

      {cases.length ? (
        <AiCasePreview
          cases={cases}
          selected={selected}
          onToggle={toggle}
          onToggleAll={(checked) => setAllSelected(cases, checked)}
          onCommit={commit}
          busy={busy}
        />
      ) : null}
    </div>
  );
}
