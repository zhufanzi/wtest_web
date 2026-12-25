import React from 'react';
import { Button, Input, TextArea, TextField, Label, Chip } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import {
  apiAiParseDoc, apiAiStream, apiTestgenGenerate, apiTestgenProgress,
  apiTestgenConfirm, apiTestgenCases, apiAiCreateRequirement,
} from '../../lib/api.js';
import { buildUsableCases } from '../../lib/aiCases.js';
import { runCaseWorkflow, extractWorkflowCases } from '../../lib/aiWorkflow.js';
import { recoverJson } from '../../lib/jsonRecovery.js';
import { startProgress, progressView, targetBlockReason } from '../../lib/aiProgress.js';
import { normalizeCaseForWrite, validateCaseFormat, FALLBACK_RULES_TEXT } from '../../lib/formatSpec.js';
import AiCasePreview from './AiCasePreview.jsx';
import PathCascader from '../dialogs/PathCascader.jsx';
import { findProject, findPlatform, findFile } from '../../lib/model.js';
import { encSeg, dirNamesOfVid } from '../../lib/diff.js';

/** 把侧栏选中结构转成级联器 value 编码。 */
function toCascaderValue(sel) {
  if (!sel || !sel.prid) return '';
  if (sel.fid) return 'f:' + sel.prid + ':' + (sel.pid || '') + ':' + (sel.vid || '') + ':' + sel.fid;
  if (sel.vid) return 'v:' + sel.prid + ':' + (sel.pid || '') + ':' + sel.vid;
  if (sel.pid) return 'p:' + sel.prid + ':' + sel.pid;
  return 'pr:' + sel.prid;
}

/** 解析级联器 value。 */
function parseCascaderValue(value) {
  const seg = String(value || '').split(':');
  const kind = seg[0];
  if (kind === 'pr') return { prid: seg[1] || null, pid: null, vid: null, fid: null };
  if (kind === 'p') return { prid: seg[1] || null, pid: seg[2] || null, vid: null, fid: null };
  if (kind === 'v') return { prid: seg[1] || null, pid: seg[2] || null, vid: seg[3] || null, fid: null };
  if (kind === 'f') return { prid: seg[1] || null, pid: seg[2] || null, vid: seg[3] || null, fid: seg[4] || null };
  return { prid: null, pid: null, vid: null, fid: null };
}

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
  { id: 'workflow', label: 'Skills 工作流', hint: '需求分析 → 计划评审 → 用例生成 → 场景补漏 → 质量评审' },
  { id: 'deep', label: '深度生成', hint: 'testgen 多智能体：需求分析 → 人工评审 → 分批生成' },
];

/**
 * 把流式返回的文本解析成用例数组。
 * 走统一的容错解析（jsonRecovery）：代码块围栏、夹带的解释文字、伪 JSON、被截断的输出都能兜住；
 * 解析不出来时把原因一起带出去，避免「模型没输出」和「输出格式不对」混为一谈。
 */
function parseCases(text) {
  const result = recoverJson(text);
  if (!result.ok) return { items: [], truncated: false, error: result.error };
  const items = extractWorkflowCases(result.value);
  return { items: items || [], truncated: result.truncated, strategy: result.strategy };
}

export default function AiWorkspace({ actions, initialTarget, onCommitCases }){
  const { domain } = useApp();
  const [mode, setMode] = React.useState('quick');
  const [title, setTitle] = React.useState('');
  const [content, setContent] = React.useState('');
  const [fileName, setFileName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [stage, setStage] = React.useState('');
  const [progress, setProgress] = React.useState(null);
  const [progressText, setProgressText] = React.useState('');
  const [cases, setCases] = React.useState([]);
  const [selected, setSelected] = React.useState(() => new Set());
  const [workflowReview, setWorkflowReview] = React.useState(null);
  const [plan, setPlan] = React.useState(null);   // testgen Phase1 的测试计划
  const [requirementId, setRequirementId] = React.useState(null);
  const [taskId, setTaskId] = React.useState('');
  const fileRef = React.useRef(null);
  const pollRef = React.useRef(null);

  React.useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  /* ---------- 生成位置 ---------- */
  // 初始值取自侧栏当前选中（用户在左侧点过文件/目录时直接延续，避免重复选择）
  const [selValue, setSelValue] = React.useState(() => toCascaderValue(initialTarget));
  const [newFileName, setNewFileName] = React.useState('');
  const [showPicker, setShowPicker] = React.useState(false);
  // 生成/写入后的持久提示：toast 会消失，这里保留在页面上直到下次操作
  const [notice, setNotice] = React.useState(null);

  /**
   * 解析当前选择：得到可读路径与实际的写入相对路径。
   * 选中已有文件时用该文件名；否则用用户填的新文件名。
   */
  const resolvedTarget = React.useMemo(() => {
    const sel = parseCascaderValue(selValue);
    const pr = findProject(domain, sel.prid);
    if (!pr) return null;
    const names = [pr.name];
    if (sel.pid) {
      const p = findPlatform(domain, sel.prid, sel.pid);
      if (p) {
        names.push(p.name);
        if (sel.vid) {
          const dirs = dirNamesOfVid(domain, sel.prid, sel.pid, sel.vid);
          if (dirs && dirs.length) names.push(...dirs);
        }
      }
    }
    let file = '';
    if (sel.fid) {
      const f = findFile(domain, sel.prid, sel.pid || null, sel.vid || null, sel.fid);
      if (f) file = f.name;
    }
    if (!file) file = newFileName.trim();
    if (!file) {
      return { sel, file: '', label: names.join(' / ') + ' / （未填写文件名）', rel: '', missing: true };
    }
    return {
      sel,
      file,
      // 展示用：带 .csv，让用户看到实际文件名
      label: [...names, file + '.csv'].join(' / '),
      // 传给写入接口的相对路径：**不含扩展名**（writeFileToPath 内部统一补 .csv），
      // 目录段与文件名分别编码，与平台既有路径规则一致
      rel: [...names.map(encSeg), encSeg(file)].join('/'),
      missing: false,
    };
  }, [domain, selValue, newFileName]);

  /** 未指定生成位置时拦下生成：给出提示并展开位置选择器。 */
  const ensureTarget = () => {
    const reason = targetBlockReason(resolvedTarget);
    if (!reason) return true;
    setNotice({ type: 'err', text: reason });
    setShowPicker(true);
    actions.toast(reason, 'warning');
    return false;
  };

  const progressInfo = React.useMemo(() => progressView(progress), [progress]);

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
    if (!ensureTarget()) return;
    setBusy(true);
    setStage('');
    setProgress(startProgress('quick'));
    setProgressText('');
    try {
      let hitLength = false;
      const full = await apiAiStream({
        type: 'case_generation',
        title,
        query: title || content.slice(0, 40),
        vars: {
          requirement_content: content,
          plan_summary: '（直接依据需求正文生成，未做阶段一分析）',
          test_points: '（覆盖需求的正向、异常、边界、权限、状态流转）',
          format_rules: FALLBACK_RULES_TEXT,
        },
        target: resolvedTarget ? resolvedTarget.sel : null,
      }, (_delta, accumulated) => {
        setProgressText(accumulated.slice(-400));
      }, (meta) => {
        if (!meta) return;
        if (meta.type === 'retry') {
          setProgressText('网络异常，正在重试（' + meta.attempt + '/' + meta.max + '）：' + (meta.reason || ''));
        } else if (meta.finishReason === 'length') {
          hitLength = true;
        }
      });
      setProgress(prev => (prev ? { ...prev, current: 1 } : prev));
      const parsed = parseCases(full);
      const list = parsed.items;
      const cut = parsed.truncated || hitLength;
      if (!list.length) {
        setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
        actions.toast(parsed.error ? ('生成失败：' + parsed.error) : '模型未返回可解析的用例', 'warning');
      } else {
        // 生成即归一化：让预览里的优先级/编号/步骤形态就是最终落盘的形态，
        // 避免「预览报优先级非法、写入却成功了」这种自相矛盾的反馈。
        const { usable, dropped } = buildUsableCases(list, title);
        setProgress(prev => (prev ? { ...prev, status: 'done' } : prev));
        setCases(usable);
        setSelected(new Set(usable.map((_c, i) => i)));
        setNotice({
          type: (dropped || cut) ? 'warn' : 'ok',
          text: `已生成 ${usable.length} 条用例${dropped ? `（另有 ${dropped} 条模型未给出步骤与预期，已剔除）` : ''}${cut ? '（模型输出被截断，仅保留可解析部分）' : ''}，确认无误后点「写入所选用例」保存到 ${resolvedTarget ? resolvedTarget.label : '所选位置'}。`,
        });
      }
    } catch (error) {
      setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
      actions.toast(error.message || '生成失败', 'danger');
    } finally {
      setBusy(false);
      setStage('');
      setProgressText('');
    }
  };

  const runWorkflow = async () => {
    if (!content.trim()) { actions.toast('请先填写或上传需求内容', 'warning'); return; }
    if (!ensureTarget()) return;
    setBusy(true);
    setStage('');
    setProgress(startProgress('workflow'));
    setCases([]);
    setWorkflowReview(null);
    setNotice(null);
    try {
      const result = await runCaseWorkflow({
        title, content, target: resolvedTarget ? resolvedTarget.sel : null,
        stream: (payload, onMeta) => apiAiStream(
          payload,
          (_delta, accumulated) => setProgressText(accumulated.slice(-400)),
          (meta) => {
            if (meta && meta.type === 'retry') {
              setProgressText('网络异常，正在重试（' + meta.attempt + '/' + meta.max + '）：' + (meta.reason || ''));
            }
            if (onMeta) onMeta(meta);
          },
        ),
        onStage: (_node, index) => { setProgress(prev => (prev ? { ...prev, current: index } : prev)); setProgressText(''); },
      });
      setCases(result.cases);
      setSelected(new Set(result.cases.map((_c, i) => i)));
      setWorkflowReview(result.results.case_review);
      setProgress(prev => (prev ? { ...prev, status: 'done' } : prev));
      const warnText = (result.warnings || []).join('；');
      setNotice({
        type: (result.dropped || warnText) ? 'warn' : 'ok',
        text: '工作流完成，生成 ' + result.cases.length + ' 条用例，剔除空壳 ' + result.dropped + ' 条，请评审后写入。'
          + (warnText ? ' 注意：' + warnText : ''),
      });
    } catch (error) {
      setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
      setNotice({ type: 'err', text: error.message });
      actions.toast(error.message, 'danger');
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
    setStage('');
    setProgress(startProgress('deep'));
    try {
      // 需求先落平台 D1：testgen 挂掉时草稿仍在平台侧
      const created = await apiAiCreateRequirement({
        title, content, sourceFile: fileName, target: resolvedTarget ? resolvedTarget.sel : {},
      });
      const reqId = created.id;
      setRequirementId(reqId);

      const started = await apiTestgenGenerate({
        title, content, sourceFile: fileName, target: resolvedTarget ? resolvedTarget.sel : {}, requirementId: reqId,
      });
      setTaskId(started.taskId);
      setProgress(prev => (prev ? { ...prev, current: 1 } : prev));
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
            await loadPlan(reqId, started.taskId, title);
          } else if (status === 'failed') {
            clearInterval(pollRef.current);
            pollRef.current = null;
            setBusy(false);
            setStage('');
            setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
            actions.toast('需求分析失败：' + (message || '未知错误'), 'danger');
          }
        } catch (error) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy(false);
          setStage('');
          setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
          actions.toast(error.message || '查询进度失败', 'danger');
        }
      }, 2000);
    } catch (error) {
      setBusy(false);
      setStage('');
      setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
      actions.toast(error.message || '提交生成失败', 'danger');
    }
  };

  /** 读取 Phase1 测试计划并弹出评审。 */
  const loadPlan = async (reqId, tid, requirementTitle) => {
    try {
      const res = await apiTestgenAnalysis(reqId);
      setPlan({ data: res.analysis, requirementId: reqId, taskId: tid, requirementTitle });
      setProgress(prev => (prev ? { ...prev, current: 2 } : prev));
    } catch (error) {
      setBusy(false);
      setStage('');
      setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
      actions.toast(error.message || '读取测试计划失败', 'danger');
    }
  };

  /** 确认测试计划 → 进入 Phase2。 */
  const confirmPlan = async () => {
    if (!plan) return;
    setBusy(true);
    setProgress(prev => (prev ? { ...prev, current: 3 } : prev));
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
            await loadCases(plan.requirementId, plan.requirementTitle);
          } else if (status === 'failed') {
            clearInterval(pollRef.current);
            pollRef.current = null;
            setBusy(false);
            setStage('');
            setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
            actions.toast('生成失败：' + (message || '未知错误'), 'danger');
          }
        } catch (error) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy(false);
          setStage('');
          setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
          actions.toast(error.message || '查询进度失败', 'danger');
        }
      }, 3000);
    } catch (error) {
      setBusy(false);
      setStage('');
      setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
      actions.toast(error.message || '确认测试计划失败', 'danger');
    }
  };

  /** 拉取生成好的用例。 */
  const loadCases = async (reqId, requirementTitle) => {
    setProgress(prev => (prev ? { ...prev, current: 4 } : prev));
    try {
      const res = await apiTestgenCases(reqId);
      const { usable, dropped } = buildUsableCases(res.items || [], requirementTitle);
      setCases(usable);
      setSelected(new Set(usable.map((_c, i) => i)));
      setBusy(false);
      setStage('');
      setProgress(prev => (prev ? { ...prev, status: 'done' } : prev));
      setNotice({
        type: dropped ? 'warn' : 'ok',
        text: `已生成 ${usable.length} 条用例${dropped ? `（另有 ${dropped} 条未给出步骤与预期，已剔除）` : ''}，确认无误后点「写入所选用例」保存到 ${resolvedTarget ? resolvedTarget.label : '所选位置'}。`,
      });
    } catch (error) {
      setBusy(false);
      setStage('');
      setProgress(prev => (prev ? { ...prev, status: 'error' } : prev));
      actions.toast(error.message || '读取用例失败', 'danger');
    }
  };

  /** 预览里就地编辑：真实写回 cases，保证「编辑后写入」落的是改过的内容。 */
  const editCase = React.useCallback((index, key, value) => {
    setCases(prev => prev.map((c, i) => (i === index ? { ...c, [key]: value } : c)));
  }, []);

  /* ---------- 入库 ---------- */
  const commit = async () => {
    const picked = cases.filter((_c, i) => selected.has(i));
    if (!picked.length) { actions.toast('请至少选择一条用例', 'warning'); return; }
    if (!resolvedTarget || resolvedTarget.missing) {
      actions.toast('请先选择生成位置并填写文件名', 'warning');
      setNotice({ type: 'err', text: '尚未指定生成位置：请在「生成位置」里选择项目/目录，并填写文件名。' });
      return;
    }

    // 按平台格式契约归一 + 校验（与「格式规则」页展示的是同一份标准）：
    // 模型常见的 P3 / 数字优先级 / 数组形态步骤 / 单行字段里塞换行，都先在这里修好；
    // 名称缺失、步骤或预期为空、同批重名这类硬错误直接拦下，不写脏数据进目录树。
    const normalized = picked.map(normalizeCaseForWrite);
    const check = validateCaseFormat(normalized);
    if (check.errors.length) {
      const head = check.errors.slice(0, 5).join('；');
      const more = check.errors.length > 5 ? `（共 ${check.errors.length} 处）` : '';
      setNotice({
        type: 'err',
        text: `格式校验未通过，未写入：${head}${more}。请取消勾选问题用例，或到「格式规则」页核对字段要求。`,
      });
      actions.toast('格式校验未通过，请检查用例', 'danger');
      return;
    }
    // 条数不一致属于可写入的偏差，提示但不阻断
    if (check.warnings.length) {
      setNotice({ type: 'warn', text: '已写入，但仍需人工复核：' + check.warnings.slice(0, 4).join('；') });
    }

    setBusy(true);
    try {
      const result = await onCommitCases(normalized, resolvedTarget);
      if (result && result.ok) {
        const added = result.added != null ? result.added : picked.length;
        const warn = check.warnings.length
          ? ' ｜ 待复核：' + check.warnings.slice(0, 4).join('；')
          : '';
        setNotice({
          type: check.warnings.length ? 'warn' : 'ok',
          text: `已写入 ${added} 条用例 → ${resolvedTarget.label}${added < picked.length ? '（重复用例已跳过）' : ''}${warn}`,
        });
        actions.toast('用例已保存到平台', 'success');
      } else {
        const reason = (result && result.error) || '写入失败';
        setNotice({ type: 'err', text: '写入失败：' + reason });
        actions.toast(reason, 'danger');
      }
    } catch (error) {
      const reason = error.message || '写入失败';
      setNotice({ type: 'err', text: '写入失败：' + reason });
      actions.toast(reason, 'danger');
    } finally {
      setBusy(false);
    }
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
            onClick={() => { setMode(m.id); setPlan(null); setCases([]); setWorkflowReview(null); setProgress(null); }}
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
      </div>

      {/* 生成位置：明确告诉用户用例最终写到哪 */}
      <div className="ai-loc">
        <div className="ai-panel-title">
          生成位置
          <Button size="sm" variant="ghost" onPress={() => setShowPicker(v => !v)} isDisabled={busy}>
            {showPicker ? '收起' : '选择位置'}
          </Button>
        </div>
        <div className={'ai-loc-path' + (resolvedTarget && !resolvedTarget.missing ? '' : ' ai-loc-missing')}>
          {resolvedTarget ? resolvedTarget.label : '尚未选择生成位置，请点「选择位置」'}
        </div>

        {showPicker ? (
          <div className="ai-loc-picker">
            <PathCascader
              projects={domain.projects}
              value={selValue}
              onChange={setSelValue}
              depth="file"
            />
          </div>
        ) : null}

        <div className="ai-row">
          <TextField value={newFileName} onChange={setNewFileName} isDisabled={busy}>
            <Label>新文件名（选中已有文件时忽略）</Label>
            <Input placeholder="如：AI生成-农场通知" />
          </TextField>
        </div>
      </div>

      {notice ? (
        <div className={'ai-notice ai-notice-' + notice.type}>
          {notice.text}
        </div>
      ) : null}

      <div className="ai-row">
        <Button
          size="sm"
          variant="primary"
          onPress={mode === 'quick' ? runQuick : mode === 'workflow' ? runWorkflow : runDeep}
          isDisabled={busy}
        >
          {mode === 'deep' ? '提交分析' : '开始生成'}
        </Button>
        {busy && !progress ? <span className="ai-status">{stage}</span> : null}
      </div>
      {progress ? (
        <div className="ai-progress" role="status" aria-live="polite">
          <div className="ai-progress-head">
            <span className="ai-progress-text">{progressInfo.text}</span>
            <span className="ai-progress-percent">{progressInfo.percent}%</span>
          </div>
          <div
            className="ai-progress-bar"
            role="progressbar"
            aria-label="生成进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressInfo.percent}
          >
            <div
              className={'ai-progress-fill ai-progress-fill-' + progressInfo.status}
              style={{ width: progressInfo.percent + '%' }}
            />
          </div>
          <div className="ai-progress-steps">
            {progressInfo.steps.map((step, i) => (
              <span key={i} className={'ai-step ai-step-' + step.status}>
                {i + 1}. {step.label}
              </span>
            ))}
          </div>
        </div>
      ) : null}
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

      {workflowReview ? (
        <details className="ai-panel">
          <summary>工作流质量评审</summary>
          <pre className="ai-log">{JSON.stringify(workflowReview, null, 2)}</pre>
        </details>
      ) : null}

      {cases.length ? (
        <AiCasePreview
          cases={cases}
          selected={selected}
          onToggle={toggle}
          onToggleAll={(checked) => setAllSelected(cases, checked)}
          onCommit={commit}
          onEdit={editCase}
          busy={busy}
        />
      ) : null}
    </div>
  );
}
