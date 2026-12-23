import React from 'react';
import { Button, Input, ListBoxItem, Label, Chip, TextField } from '@heroui/react';
import SelectField from '../dialogs/SelectField.jsx';
import { FALLBACK_PROVIDERS } from '../../lib/aiProviders.js';
import {
  apiAiProviders, apiAiLlmConfigs, apiAiCreateLlmConfig, apiAiUpdateLlmConfig,
  apiAiDeleteLlmConfig, apiAiSetDefaultLlmConfig, apiAiTestLlmConfig, apiAiListModels,
} from '../../lib/api.js';

/**
 * 模型设置：用户自备 API Key（平台侧 AES-GCM 加密存储，列表接口不返回明文）。
 *
 * 交互设计要点：
 *   1. 连接测试与模型列表都用「行内状态」而不是一次性 toast ——
 *      toast 2.6s 就消失，测试慢时会表现为「点了没反应」。
 *   2. 新增/编辑共用一个表单；编辑时 API Key 留空表示沿用原密钥。
 *   3. 「获取模型列表」可自动填入模型 ID，避免手填拼错。
 */

const EMPTY_FORM = { name: '', provider: 'deepseek', baseUrl: '', modelId: '', apiKey: '' };

/** 测试结果的行内展示。 */
function TestStatus({ status }){
  if (!status) return null;
  if (status.state === 'testing') return <span className="ai-status">测试中…</span>;
  if (status.state === 'ok') {
    return <span className="ai-status ai-status-ok">连接正常{status.latencyMs ? ' · ' + status.latencyMs + 'ms' : ''}</span>;
  }
  return <span className="ai-status ai-status-fail" title={status.message}>连接失败：{status.message}</span>;
}

export default function AiLlmSettings({ actions }){
  const [configs, setConfigs] = React.useState([]);
  // 先用兜底列表初始化，接口通了再覆盖：提供商下拉永远有可选项
  const [providers, setProviders] = React.useState(FALLBACK_PROVIDERS);
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState(EMPTY_FORM);
  const [editingId, setEditingId] = React.useState(null);
  const [showForm, setShowForm] = React.useState(false);
  // 每行（或表单）的测试/取模型状态：key 为配置 id 或 '__form__'
  const [testState, setTestState] = React.useState({});
  const [models, setModels] = React.useState(null);       // 拉到的模型列表
  const [modelsError, setModelsError] = React.useState('');
  const [modelsLoading, setModelsLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    // 两个接口分别容错：提供商列表拿不到就用兜底，不让整页因一个接口失败而不可用
    const [listResult, pvResult] = await Promise.allSettled([apiAiLlmConfigs(), apiAiProviders()]);

    if (listResult.status === 'fulfilled') {
      setConfigs(listResult.value.configs || []);
    } else {
      const message = listResult.reason?.message || '读取模型配置失败';
      actions.toast(message, 'danger');
    }

    if (pvResult.status === 'fulfilled' && Array.isArray(pvResult.value?.providers) && pvResult.value.providers.length) {
      setProviders(pvResult.value.providers);
    }
    // 失败时保留兜底列表，不提示用户（提供商本来就能用，不必打扰）
  }, [actions]);

  React.useEffect(() => { load(); }, [load]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setTest = (key, status) => setTestState(prev => ({ ...prev, [key]: status }));
  const providerMeta = providers.find(p => p.id === form.provider);

  /* ---------- 表单：新增 / 编辑 ---------- */

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setModels(null);
    setModelsError('');
    setShowForm(true);
  };

  const openEdit = (config) => {
    setForm({
      name: config.name || '',
      provider: config.provider || 'deepseek',
      baseUrl: config.baseUrl || '',
      // 列表接口只给掩码，不回显明文
      modelId: config.modelId || '',
      apiKey: '',
    });
    setEditingId(config.id);
    setModels(null);
    setModelsError('');
    setShowForm(true);
    setTest('__form__', null);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setTest('__form__', null);
    setModels(null);
    setModelsError('');
  };

  /** 表单当前值能否用于测试/取模型：编辑且未填新 Key 时，交给后端按 id 取原密钥。 */
  const formPayload = () => {
    if (editingId && !form.apiKey.trim()) return { id: editingId };
    return {
      provider: form.provider,
      baseUrl: form.baseUrl.trim(),
      modelId: form.modelId.trim(),
      apiKey: form.apiKey.trim(),
    };
  };

  const canUseFormCredentials = editingId ? true : Boolean(form.apiKey.trim());

  const testForm = async () => {
    if (!canUseFormCredentials) {
      actions.toast('请先填写 API Key', 'warning');
      return;
    }
    if (!form.modelId.trim() && !editingId) {
      actions.toast('请先填写或获取模型 ID', 'warning');
      return;
    }
    setTest('__form__', { state: 'testing' });
    try {
      const res = await apiAiTestLlmConfig(formPayload());
      setTest('__form__', res.ok
        ? { state: 'ok', latencyMs: res.latencyMs }
        : { state: 'fail', message: res.error || '未知错误' });
    } catch (error) {
      setTest('__form__', { state: 'fail', message: error.message || '请求失败' });
    }
  };

  const fetchModels = async () => {
    if (!canUseFormCredentials) {
      actions.toast('请先填写 API Key', 'warning');
      return;
    }
    setModelsLoading(true);
    setModelsError('');
    try {
      const res = await apiAiListModels(formPayload());
      const list = res.models || [];
      setModels(list);
      if (!list.length) {
        setModelsError(res.error || '该提供商未返回模型列表，可手动填写模型 ID');
      } else if (!form.modelId.trim()) {
        // 只有一个候选时直接填入，减少一次点击
        if (list.length === 1) set('modelId', list[0].id);
      }
    } catch (error) {
      setModels([]);
      setModelsError(error.message || '获取模型列表失败');
    } finally {
      setModelsLoading(false);
    }
  };

  const submit = async () => {
    if (!form.name.trim()) { actions.toast('请填写配置名称', 'warning'); return; }
    if (!form.modelId.trim()) { actions.toast('请填写或获取模型 ID', 'warning'); return; }
    if (!editingId && !form.apiKey.trim()) { actions.toast('请填写 API Key', 'warning'); return; }
    setBusy(true);
    try {
      if (editingId) {
        await apiAiUpdateLlmConfig({
          id: editingId,
          name: form.name.trim(),
          provider: form.provider,
          baseUrl: form.baseUrl.trim(),
          modelId: form.modelId.trim(),
          ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
        });
        actions.toast('模型配置已更新', 'success');
      } else {
        await apiAiCreateLlmConfig({
          name: form.name.trim(),
          provider: form.provider,
          baseUrl: form.baseUrl.trim(),
          modelId: form.modelId.trim(),
          apiKey: form.apiKey.trim(),
        });
        actions.toast('模型配置已保存', 'success');
      }
      closeForm();
      await load();
    } catch (error) {
      actions.toast(error.message || '保存失败', 'danger');
    } finally {
      setBusy(false);
    }
  };

  /* ---------- 列表行操作 ---------- */

  const testConn = async (config) => {
    setTest(config.id, { state: 'testing' });
    try {
      const res = await apiAiTestLlmConfig({ id: config.id });
      setTest(config.id, res.ok
        ? { state: 'ok', latencyMs: res.latencyMs }
        : { state: 'fail', message: res.error || '未知错误' });
    } catch (error) {
      setTest(config.id, { state: 'fail', message: error.message || '请求失败' });
    }
  };

  const remove = async (config) => {
    actions.confirm('删除模型配置', `确定删除「${config.name}」？该配置的密钥将一并清除。`, async () => {
      try {
        await apiAiDeleteLlmConfig(config.id);
        actions.toast('已删除', 'success');
        await load();
      } catch (error) {
        actions.toast(error.message || '删除失败', 'danger');
      }
    });
  };

  const setDefault = async (config) => {
    try {
      await apiAiSetDefaultLlmConfig(config.id);
      actions.toast('已设为默认模型', 'success');
      await load();
    } catch (error) {
      actions.toast(error.message || '设置失败', 'danger');
    }
  };

  return (
    <div className="ai-settings">
      <div className="ai-panel-title">
        模型设置
        <Button size="sm" variant="secondary" onPress={() => (showForm ? closeForm() : openCreate())}>
          {showForm ? '取消' : '添加模型'}
        </Button>
      </div>

      <div className="ai-tip">
        API Key 由你自己提供，保存在平台侧并加密存储，不会出现在配置列表、也不会被写入日志。
      </div>

      {showForm ? (
        <div className="ai-form">
          <TextField value={form.name} onChange={v => set('name', v)}>
            <Label>配置名称</Label>
            <Input placeholder="如：我的 DeepSeek" />
          </TextField>
          <SelectField
            label="提供商"
            selectedKey={form.provider}
            onSelectionChange={k => set('provider', String(k))}
            isDisabled={busy}
          >
            {providers.map(p => <ListBoxItem key={p.id} id={p.id}>{p.label}</ListBoxItem>)}
          </SelectField>
          <TextField
            value={form.baseUrl}
            onChange={v => set('baseUrl', v)}
            isDisabled={form.provider !== 'custom'}
          >
            <Label>Base URL</Label>
            <Input placeholder={providerMeta?.base_url || '使用默认地址'} />
          </TextField>
          <TextField value={form.apiKey} onChange={v => set('apiKey', v)} type="password">
            <Label>{editingId ? 'API Key（留空则沿用原密钥）' : 'API Key'}</Label>
            <Input placeholder={editingId ? '不修改请留空' : 'sk-...'} />
          </TextField>

          <div className="ai-c-full">
            <TextField value={form.modelId} onChange={v => set('modelId', v)}>
              <Label>模型 ID</Label>
              <Input placeholder="如：deepseek-chat" />
            </TextField>
          </div>

          <div className="ai-row ai-c-full">
            <Button size="sm" variant="secondary" onPress={fetchModels} isDisabled={busy || modelsLoading}>
              {modelsLoading ? '获取中…' : '获取模型列表'}
            </Button>
            <Button size="sm" variant="ghost" onPress={testForm} isDisabled={busy}>
              测试连接
            </Button>
            <TestStatus status={testState.__form__} />
          </div>

          {modelsError ? <div className="ai-tip ai-warn-box ai-c-full">{modelsError}</div> : null}
          {models && models.length ? (
            <SelectField
              label={`从列表选择（${models.length} 个）`}
              selectedKey={form.modelId || null}
              onSelectionChange={k => set('modelId', String(k))}
              placeholder="选择一个模型"
            >
              {models.map(m => (
                <ListBoxItem key={m.id} id={m.id}>
                  {m.ownedBy ? `${m.id}（${m.ownedBy}）` : m.id}
                </ListBoxItem>
              ))}
            </SelectField>
          ) : null}

          <div className="ai-row">
            <Button size="sm" variant="primary" onPress={submit} isDisabled={busy}>
              {editingId ? '保存修改' : '保存'}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="ai-cfg-list">
        {configs.length ? configs.map(c => (
          <div key={c.id} className="ai-cfg">
            <div className="ai-cfg-main">
              <b>
                {c.name}
                {c.isDefault ? <Chip size="sm" color="success" variant="soft">默认</Chip> : null}
              </b>
              <span className="ai-tip">
                {c.provider} · {c.modelId} · Key {c.apiKeyHint}
              </span>
              <TestStatus status={testState[c.id]} />
            </div>
            <div className="ai-row">
              <Button size="sm" variant="ghost" onPress={() => testConn(c)} isDisabled={testState[c.id]?.state === 'testing'}>
                测试连接
              </Button>
              <Button size="sm" variant="ghost" onPress={() => openEdit(c)}>编辑</Button>
              {!c.isDefault ? <Button size="sm" variant="ghost" onPress={() => setDefault(c)}>设为默认</Button> : null}
              <Button size="sm" variant="ghost" onPress={() => remove(c)}>删除</Button>
            </div>
          </div>
        )) : (
          <div className="ai-tip">还没有模型配置。点击「添加模型」配置一个后才能使用 AI 生成。</div>
        )}
      </div>
    </div>
  );
}
