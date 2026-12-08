import React from 'react';
import { Button } from '@heroui/react';
import DialogShell from './DialogShell.jsx';
import { useAuth } from '../../app/AuthProvider.jsx';

const MAX_SOURCE_SIZE = 20 * 1024 * 1024;
const MAX_STORED_SIZE = 390 * 1024;

// 头像统一裁剪为方形并压缩为 JPEG，确保最终 data URL 小于服务端 400KB 限制。
async function readAvatar(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('请选择 PNG、JPG 或 WebP 图片');
  if (file.size > MAX_SOURCE_SIZE) throw new Error('原始图片不能超过 20 MB');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.width, image.height);
    for (const size of [192, 160, 128]) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const context = canvas.getContext('2d', { alpha: false });
      context.fillStyle = '#fff';
      context.fillRect(0, 0, size, size);
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
      for (const quality of [0.82, 0.68, 0.54, 0.4]) {
        const result = canvas.toDataURL('image/jpeg', quality);
        const base64Length = result.length - result.indexOf(',') - 1;
        if (base64Length * 0.75 <= MAX_STORED_SIZE) return result;
      }
    }
    throw new Error('图片压缩失败，请更换图片后重试');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function AccountDialog({ dialog, actions }) {
  const { user, updateProfile, changePassword } = useAuth();
  const isPassword = dialog.kind === 'password';
  const [name, setName] = React.useState(user?.display_name || user?.username || '');
  const [avatar, setAvatar] = React.useState(user?.avatar || '');
  const [oldPassword, setOldPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [imageBusy, setImageBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const formId = React.useId();
  const uploadVersion = React.useRef(0);
  React.useEffect(() => () => { uploadVersion.current++; }, []);

  const selectAvatar = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const version = ++uploadVersion.current;
    setError('');
    setImageBusy(true);
    try {
      const result = await readAvatar(file);
      if (version === uploadVersion.current) setAvatar(result);
    } catch (err) {
      if (version === uploadVersion.current) setError(err.message || '图片读取失败');
    } finally {
      if (version === uploadVersion.current) setImageBusy(false);
    }
  };

  const submit = async e => {
    e.preventDefault();
    if (busy || imageBusy) return;
    setError('');
    if (isPassword) {
      if (!oldPassword || !newPassword || !confirmPassword) return setError('请填写旧密码、新密码和确认新密码');
      if (newPassword.length < 6 || newPassword.length > 128) return setError('新密码长度需为 6–128 位');
      if (newPassword !== confirmPassword) return setError('两次输入的新密码不一致');
      if (newPassword === oldPassword) return setError('新密码不能与旧密码相同');
    } else if (!name.trim() || name.trim().length > 40) {
      return setError('名字需为 1–40 个字符');
    }
    setBusy(true);
    try {
      if (isPassword) {
        await changePassword({ old_password: oldPassword, new_password: newPassword, confirm_password: confirmPassword });
        actions.closeAllDialogs();
        window.alert('密码修改成功，请使用新密码重新登录');
      } else {
        await updateProfile({ display_name: name.trim(), avatar });
        actions.closeDialog();
        actions.toast('个人信息已保存', 'success');
      }
    } catch (err) {
      setError(err.message || '保存失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return <DialogShell title={isPassword ? '修改密码' : '个人信息'} maxWidth={440}
    footer={<>
      <Button size="sm" variant="ghost" onPress={actions.closeDialog} isDisabled={busy}>取消</Button>
      <Button size="sm" variant="primary" type="submit" form={formId} isDisabled={busy || imageBusy}>{busy ? '保存中…' : '保存'}</Button>
    </>}>
    <form id={formId} className="account-form" onSubmit={submit}>
      {isPassword ? <>
        <p className="account-hint">修改成功后将退出所有设备，请使用新密码重新登录。</p>
        <label className="login-field"><span className="login-label">旧密码</span>
          <input className="login-input" type="password" autoComplete="current-password" value={oldPassword} onChange={e => setOldPassword(e.target.value)} disabled={busy} required autoFocus />
        </label>
        <label className="login-field"><span className="login-label">新密码</span>
          <input className="login-input" type="password" autoComplete="new-password" placeholder="请输入 6–128 位新密码" value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={busy} required minLength={6} maxLength={128} />
        </label>
        <label className="login-field"><span className="login-label">确认新密码</span>
          <input className="login-input" type="password" autoComplete="new-password" placeholder="请再次输入新密码" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} disabled={busy} required maxLength={128} />
        </label>
      </> : <>
        <div className="account-avatar-row">
          <span className="ph-user-avatar account-avatar">{avatar ? <img src={avatar} alt="头像预览" /> : (name || '?').slice(0, 1).toUpperCase()}</span>
          <div>
            <label className="account-upload">{imageBusy ? '处理图片中…' : '点击上传头像'}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={selectAvatar} disabled={busy || imageBusy} aria-label="修改头像" />
            </label>
            {avatar && <button type="button" className="account-remove-avatar" disabled={busy || imageBusy} onClick={() => setAvatar('')}>移除头像</button>}
          </div>
        </div>
        <label className="login-field"><span className="login-label">登录账号</span>
          <input className="login-input account-readonly" value={user?.username || ''} readOnly aria-readonly="true" tabIndex={-1} />
        </label>
        <label className="login-field"><span className="login-label">昵称</span><input className="login-input" value={name} onChange={e => setName(e.target.value)} maxLength={40} disabled={busy} required autoFocus /></label>
        <p className="account-hint">昵称仅用于页面展示，不会修改登录账号或已有数据。</p>
      </>}
      {error && <p className="account-error" role="alert">{error}</p>}
    </form>
  </DialogShell>;
}
