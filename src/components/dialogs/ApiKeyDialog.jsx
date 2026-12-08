import React from 'react';
import { Button } from '@heroui/react';
import DialogShell from './DialogShell.jsx';
import { apiGetKey, apiCreateKey, apiRevokeKey } from '../../lib/auth.js';
import uploadRules from '../../../AGENT_UPLOAD_API_RULES.md?raw';

export default function ApiKeyDialog({ actions }) {
  const [info, setInfo] = React.useState(null);
  const [newKey, setNewKey] = React.useState('');
  const [busy, setBusy] = React.useState(true);
  const [error, setError] = React.useState('');
  const [confirmRegenerate, setConfirmRegenerate] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [currentCopied, setCurrentCopied] = React.useState(false);

  const load = React.useCallback(async () => {
    setBusy(true); setError('');
    try { setInfo((await apiGetKey()).api_key); }
    catch (e) { setError(e.message || '读取失败'); }
    finally { setBusy(false); }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const create = async () => {
    setConfirmRegenerate(false);
    setBusy(true); setError('');
    try { const data = await apiCreateKey(); setInfo({ key: data.api_key, prefix: data.prefix, created_at: data.created_at }); setNewKey(data.api_key); setCopied(false); setCurrentCopied(false); }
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
  const copyText = async (value, setSuccess) => {
    setError('');
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const input = document.createElement('textarea');
        input.value = value;
        input.style.position = 'fixed'; input.style.opacity = '0';
        document.body.appendChild(input); input.focus(); input.select();
        const ok = document.execCommand('copy');
        input.remove();
        if (!ok) throw new Error('copy failed');
      }
      setSuccess(true);
    } catch { setError('复制失败，请手动复制'); }
  };
  const downloadRules = () => {
    const blob = new Blob([uploadRules], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'AGENT_UPLOAD_API_RULES.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    actions.toast('规则文档已下载', 'success');
  };

  return <DialogShell title="我的 API" maxWidth={500}
    footer={<Button size="sm" variant="ghost" onPress={actions.closeDialog}>关闭</Button>}>
    <div className="api-key-form">
      <p className="account-hint">用于自动上传用例。密钥永久有效，只有创建时完整显示一次，请妥善保存。</p>
      <div className="api-rules-download"><p>将当前规则文档和API密钥发送给生成测试用例的 Agent，即可在 Agent 生成用例后快速上传到平台。</p><Button size="sm" variant="secondary" onPress={downloadRules}>下载规则文档</Button></div>
      {busy && !info && !newKey ? <p className="account-hint">读取中…</p> : info ? <>
        <div className="api-key-status"><span>当前密钥</span><code>{info.key || `${info.prefix}…`}</code>{info.key && <button type="button" className="api-key-copy-icon" onClick={()=>copyText(info.key, setCurrentCopied)} aria-label={currentCopied ? '复制成功' : '复制密钥'} title={currentCopied ? '复制成功' : '复制密钥'}><svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">{currentCopied ? <path d="M6.956 2.905a.7.7 0 0 1 .989.99l-3.2 3.2a.7.7 0 0 1-.99 0l-1.7-1.7a.7.7 0 0 1 .99-.99l.265.264c.419.419.628.628.886.649a1 1 0 0 0 .11 0c.257-.02.466-.23.885-.649z"/> : <path d="M4.543 3.95c.676 0 1.015 0 1.239.191a1 1 0 0 1 .089.089c.191.224.191.563.191 1.24v.96c0 .676 0 1.015-.191 1.24a1 1 0 0 1-.089.087c-.224.192-.563.193-1.24.193h-.96c-.676 0-1.015-.001-1.24-.193a1 1 0 0 1-.088-.088c-.192-.224-.192-.563-.192-1.24v-.96c0-.676 0-1.015.192-1.239a1 1 0 0 1 .089-.089c.224-.192.563-.191 1.24-.191zm1.875-1.9c.676 0 1.015 0 1.239.192a1 1 0 0 1 .089.089c.191.224.192.562.192 1.239a.687.687 0 0 1-.395.233l-.282.02a.34.34 0 0 1-.165-.132V4.9c0-.191.002-.407-.02-.59a1.34 1.34 0 0 0-.221-.614l-.07-.091-.07-.074-.074-.07-.09-.07a1.34 1.34 0 0 0-.615-.22h-.681c-.176 0-.263 0-.333-.041a.33.33 0 0 1-.132-.161c-.027-.077-.013-.147.015-.285a.7.7 0 0 1 .237-.421c.225-.192.563-.192 1.24-.192z"/>}</svg></button>}<span className="api-key-date">已创建 {new Date(info.created_at).toLocaleDateString()}</span></div>
        {newKey && <div className="api-key-reveal"><div className="api-key-copy-row"><textarea readOnly value={newKey} aria-label="新生成的 API 密钥"/><button type="button" className="api-key-copy-icon" onClick={copy} aria-label={copied ? '复制成功' : '复制密钥'} title={copied ? '复制成功' : '复制密钥'}><svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">{copied ? <path d="M6.956 2.905a.7.7 0 0 1 .989.99l-3.2 3.2a.7.7 0 0 1-.99 0l-1.7-1.7a.7.7 0 0 1 .99-.99l.265.264c.419.419.628.628.886.649a1 1 0 0 0 .11 0c.257-.02.466-.23.885-.649z"/> : <path d="M4.543 3.95c.676 0 1.015 0 1.239.191a1 1 0 0 1 .089.089c.191.224.191.563.191 1.24v.96c0 .676 0 1.015-.191 1.24a1 1 0 0 1-.089.087c-.224.192-.563.193-1.24.193h-.96c-.676 0-1.015-.001-1.24-.193a1 1 0 0 1-.088-.088c-.192-.224-.192-.563-.192-1.24v-.96c0-.676 0-1.015.192-1.239a1 1 0 0 1 .089-.089c.224-.192.563-.191 1.24-.191zm1.875-1.9c.676 0 1.015 0 1.239.192a1 1 0 0 1 .089.089c.191.224.192.562.192 1.239v.96c0 .676 0 1.015-.192 1.239a.687.687 0 0 1-.395.233c-.136.03-.203.046-.282.02a.34.34 0 0 1-.165-.132c-.042-.07-.042-.158-.042-.334V4.9c0-.191.002-.407-.02-.59a1.34 1.34 0 0 0-.221-.614l-.07-.091-.07-.074-.074-.07-.09-.07a1.34 1.34 0 0 0-.615-.22c-.183-.023-.399-.021-.59-.021h-.681c-.176 0-.263 0-.333-.041a.33.33 0 0 1-.132-.161c-.027-.077-.013-.147.015-.285a.7.7 0 0 1 .237-.421c.225-.192.563-.192 1.24-.192z"/>}</svg></button><span className="sr-only" role="status">{copied ? '复制成功' : ''}</span></div><p className="account-hint">请立即复制保存。关闭此窗口后将无法再次查看完整密钥。</p></div>}
        {confirmRegenerate ? <div className="api-key-confirm"><p>重新生成后，旧密钥会立即失效，确定继续吗？</p><div className="api-key-actions"><Button size="sm" variant="ghost" onPress={()=>setConfirmRegenerate(false)} isDisabled={busy}>取消</Button><Button size="sm" variant="danger-soft" onPress={create} isDisabled={busy}>确认重新生成</Button></div></div> : <div className="api-key-actions"><Button size="sm" variant="secondary" onPress={()=>setConfirmRegenerate(true)} isDisabled={busy}>重新生成</Button><Button size="sm" variant="danger-soft" onPress={revoke} isDisabled={busy}>撤销密钥</Button></div>}
      </> : <Button size="sm" variant="primary" onPress={create} isDisabled={busy}>生成永久 API 密钥</Button>}
      {error && <p className="account-error" role="alert">{error}</p>}
    </div>
  </DialogShell>;
}
