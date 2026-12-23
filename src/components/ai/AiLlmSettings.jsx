import React from 'react';
import { Button, Input, Select, ListBox, ListBoxItem, Label, Chip, TextField } from '@heroui/react';
import {
  apiAiLlmConfigs, apiAiCreateLlmConfig, apiAiDeleteLlmConfig,
  apiAiSetDefaultLlmConfig, apiAiTestLlmConfig,
} from '../../lib/api.js';

/**
 * 模型设置：用户自备 API Key（平台侧 AES-GCM 加密存储，列表接口不返回明文）。
 */
export default function AiLlmSettings({ actions }){
  const [configs, setConfigs] = React.useState([]);
  const [providers, setProviders] = React.useState([]);
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState({
    name: '', provider: 'deepseek', baseUrl: '', modelId: '', apiKey: '',
  });
  const [showAdd, setShowAdd] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const [list, pv] = await Promise.all([apiAiLlmConfigs(), apiAiProviders()]);
      setConfigs(list.configs || []);
      setProviders(pv.providers || []);
    } catch (error) {
      actions.toast(error.message || '读取模型配置失败', 'danger');
    }
  }, [actions]);

  React.useEffect(() => { load(); }, [load]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const providerMeta = providers.find(p => p.id === form.provider);

  const submit = async () => {
    if (!form.name.trim()) { actions.toast('请填写配置名称', 'warning'); return; }
    if (!form.modelId.trim()) { actions.toast('请填写模型 ID', 'warning'); return; }
    if (!form.apiKey.trim()) { actions.toast('请填写 API Key', 'warning'); return; }
    setBusy(true);
    try {
      await apiAiCreateLlmConfig({
        name: form.name.trim(),
        provider: form.provider,
        baseUrl: form.baseUrl.trim(),
        modelId: form.modelId.trim(),
        apiKey: form.apiKey.trim(),
      });
      actions.toast('模型配置已保存', 'success');
      setForm({ name: '', provider: 'deepseek', baseUrl: '', modelId: '', apiKey: '' });
      setShowAdd(false);
      await load();
    } catch (error) {
      actions.toast(error.message || '保存失败', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const testConn = async (config) => {
    actions.toast('正在测试连接…');
    try {
      const res = await apiAiTestLlmConfig(config.id);
      if (res.ok) actions.toast(`连接正常（${res.latencyMs}ms）`, 'success');
      else actions.toast('连接失败：' + (res.error || '未知错误'), 'danger');
    } catch (error) {
      actions.toast(error.message || '测试失败', 'danger');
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
        <Button size="sm" variant="secondary" onPress={() => setShowAdd(v => !v)}>
          {showAdd ? '取消' : '添加模型'}
        </Button>
      </div>

      <div className="ai-tip">
        API Key 由你自己提供，保存在平台侧并加密存储，不会出现在配置列表、也不会被写入日志。
      </div>

      {showAdd ? (
        <div className="ai-form">
          <TextField value={form.name} onChange={v => set('name', v)}>
            <Label>配置名称</Label>
            <Input placeholder="如：我的 DeepSeek" />
          </TextField>
          <Select
            aria-label="提供商"
            selectedKey={form.provider}
            onSelectionChange={k => set('provider', String(k))}
          >
            <Label>提供商</Label>
            <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
            <Select.Popover>
              <ListBox>
                {providers.map(p => <ListBoxItem key={p.id} id={p.id}>{p.label}</ListBoxItem>)}
              </ListBox>
            </Select.Popover>
          </Select>
          <TextField value={form.modelId} onChange={v => set('modelId', v)}>
            <Label>模型 ID</Label>
            <Input placeholder="如：deepseek-chat" />
          </TextField>
          <TextField
            value={form.baseUrl}
            onChange={v => set('baseUrl', v)}
            isDisabled={form.provider !== 'custom'}
          >
            <Label>Base URL</Label>
            <Input placeholder={providerMeta?.base_url || '使用默认地址'} />
          </TextField>
          <TextField value={form.apiKey} onChange={v => set('apiKey', v)} type="password">
            <Label>API Key</Label>
            <Input placeholder="sk-..." />
          </TextField>
          <div className="ai-row">
            <Button size="sm" variant="primary" onPress={submit} isDisabled={busy}>保存</Button>
          </div>
        </div>
      ) : null}

      <div className="ai-cfg-list">
        {configs.length ? configs.map(c => (
          <div key={c.id} className="ai-cfg">
            <div className="ai-cfg-main">
              <b>{c.name}</b>
              <span className="ai-tip">
                {c.provider} · {c.modelId} · Key {c.apiKeyHint}
              </span>
            </div>
            <div className="ai-row">
              {c.isDefault ? <Chip size="sm" color="success" variant="soft">默认</Chip> : null}
              <Button size="sm" variant="ghost" onPress={() => testConn(c)}>测试连接</Button>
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
