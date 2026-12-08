import React from 'react';
import { Button } from '@heroui/react';
import DialogShell from './DialogShell.jsx';
import { apiGetKey, apiCreateKey, apiRevokeKey } from '../../lib/auth.js';

export default function ApiKeyDialog({ actions }) {
  const [info, setInfo] = React.useState(null);
  const [newKey, setNewKey] = React.useState('');
  const [busy, setBusy] = React.useState(true);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setBusy(true); setError('');
    try { setInfo((await apiGetKey()).api_key); }
    catch (e) { setError(e.message || '读取失败'); }
    finally { setBusy(false); }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const create = async () => {
    if (!window.confirm(info ? '重新生成后，旧密钥会立即失效，确定继续吗？' : '确定生成永久 API 密钥吗？')) return;
    setBusy(true); setError('');
    try { const data = await apiCreateKey(); setInfo({ prefix: data.prefix, created_at: data.created_at }); setNewKey(data.api_key); }
    catch (e) { setError(e.message || '生成失败'); }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!window.confirm('撤销后使用该密钥的自动上传将立即失效，确定撤销吗？')) return;
    setBusy(true); setError('');
    try { await apiRevokeKey(); setInfo(null); setNewKey(''); }
    catch (e) { setError(e.message || '撤销失败'); }
    finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(newKey); actions.toast('API 密钥已复制', 'success'); }
    catch { setError('复制失败，请手动复制'); }
  };

  return <DialogShell title="我的 API" maxWidth={500}
    footer={<Button size="sm" variant="ghost" onPress={actions.closeDialog}>关闭</Button>}>
    <div className="api-key-form">
      <p className="account-hint">用于自动上传用例。密钥永久有效，只有创建时完整显示一次，请妥善保存。</p>
      {busy && !info && !newKey ? <p className="account-hint">读取中…</p> : info ? <>
        <div className="api-key-status"><span>当前密钥</span><code>{info.prefix}…</code><span className="api-key-date">已创建 {new Date(info.created_at).toLocaleDateString()}</span></div>
        {newKey && <div className="api-key-reveal"><textarea readOnly value={newKey} aria-label="新生成的 API 密钥"/><div className="api-key-actions"><Button size="sm" variant="primary" onPress={copy}>复制密钥</Button></div><p className="account-hint">请立即复制保存。关闭此窗口后将无法再次查看完整密钥。</p></div>}
        <div className="api-key-actions"><Button size="sm" variant="secondary" onPress={create} isDisabled={busy}>重新生成</Button><Button size="sm" variant="danger-soft" onPress={revoke} isDisabled={busy}>撤销密钥</Button></div>
      </> : <Button size="sm" variant="primary" onPress={create} isDisabled={busy}>生成永久 API 密钥</Button>}
      {error && <p className="account-error" role="alert">{error}</p>}
    </div>
  </DialogShell>;
}
