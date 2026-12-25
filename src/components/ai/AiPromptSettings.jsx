import React from 'react';
import { Button, TextArea, Chip, Label, TextField } from '@heroui/react';
import { WORKFLOW_STAGES } from '../../lib/aiWorkflow.js';
import { apiAiPrompts, apiAiSavePrompt, apiAiResetPrompt } from '../../lib/api.js';

/**
 * 提示词模板编辑。
 *
 * 变量名是稳定契约（后端 render() 按 `{var}` 替换，缺失会报错），
 * 因此这里展示每个模板可用的变量，避免用户改名导致保存后无法生成。
 */
const TEMPLATE_META = {
  requirement_analysis: {
    label: '需求分析',
    vars: ['requirement_content'],
    hint: '从需求正文识别业务流程、模块、测试点、业务规则与风险。',
  },
  plan_review: {
    label: '计划评审',
    vars: ['requirement_content', 'analysis_result'],
    hint: '评审阶段一产出的模块拆分与测试点，给出评分与改进建议。',
  },
  case_generation: {
    label: '用例生成',
    vars: ['requirement_content', 'plan_summary', 'test_points', 'few_shot', 'target_context', 'format_rules'],
    hint: '把测试点转成可执行用例；few_shot 由平台历史用例自动召回注入，format_rules 为平台格式契约。',
  },
  case_completion: {
    label: '场景补漏',
    vars: ['requirement_content', 'cases_json', 'format_rules'],
    hint: 'safe-testcase 按十一维度检查遗漏，返回新增用例，补充标识保存在执行备注。',
  },
  case_review: {
    label: '用例评审',
    vars: ['requirement_content', 'cases_json'],
    hint: '评审已生成用例的可执行性、预期明确性与重复情况。',
  },
};

export default function AiPromptSettings({ actions }){
  const [templates, setTemplates] = React.useState([]);
  const [draft, setDraft] = React.useState({});
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const res = await apiAiPrompts();
      setTemplates(res.templates || []);
      const next = {};
      (res.templates || []).forEach(t => { next[t.type] = t.template; });
      setDraft(next);
    } catch (error) {
      actions.toast(error.message || '读取模板失败', 'danger');
    }
  }, [actions]);

  React.useEffect(() => { load(); }, [load]);

  const save = async (type) => {
    setBusy(true);
    try {
      await apiAiSavePrompt(type, draft[type] || '');
      actions.toast('模板已保存', 'success');
      await load();
    } catch (error) {
      actions.toast(error.message || '保存失败', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (type) => {
    actions.confirm('恢复默认模板', '将丢弃该模板的自定义内容，恢复为内置版本。', async () => {
      try {
        await apiAiResetPrompt(type);
        actions.toast('已恢复默认模板', 'success');
        await load();
      } catch (error) {
        actions.toast(error.message || '恢复失败', 'danger');
      }
    });
  };

  return (
    <div className="ai-settings">
      <div className="ai-panel-title">提示词模板</div>
      <div className="ai-panel">
        <div className="ai-panel-title">Skills 工作流</div>
        <div className="ai-tip">生成页选择「Skills 工作流」后，按以下顺序调用已保存模板。各阶段传递 JSON，最终按平台 CSV 格式预览和写入。</div>
        {WORKFLOW_STAGES.map(node => (
          <div key={node.type} className="ai-tip">{node.label} · {node.skills.join(' + ')}</div>
        ))}
      </div>
      <div className="ai-tip">
        变量名不要改动：后端按大括号包裹的变量名替换，缺失变量会导致生成直接报错。
      </div>

      {templates.map(t => {
        const meta = TEMPLATE_META[t.type] || { label: t.type, vars: [], hint: '' };
        return (
          <div key={t.type} className="ai-prompt">
            <div className="ai-panel-title">
              {meta.label}
              {t.isDefault
                ? <Chip size="sm" variant="soft">默认</Chip>
                : <Chip size="sm" color="accent" variant="soft">已自定义 v{t.version}</Chip>}
            </div>
            {meta.hint ? <div className="ai-tip">{meta.hint}</div> : null}
            <div className="ai-vars">
              {meta.vars.map(v => <Chip key={v} size="sm" variant="soft">{`{` + v + `}`}</Chip>)}
            </div>
            {/* TextArea 必须受 TextField 管辖，否则 value/onValueChange 被忽略 → 无法编辑 */}
            <TextField value={draft[t.type] || ''} onChange={v => setDraft(d => ({ ...d, [t.type]: v }))}>
              <Label>{meta.label + '模板'}</Label>
              <TextArea rows={8} />
            </TextField>
            <div className="ai-row">
              <Button size="sm" variant="primary" onPress={() => save(t.type)} isDisabled={busy}>保存</Button>
              {!t.isDefault ? (
                <Button size="sm" variant="ghost" onPress={() => reset(t.type)} isDisabled={busy}>恢复默认</Button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
