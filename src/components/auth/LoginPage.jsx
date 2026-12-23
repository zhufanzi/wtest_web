import React from 'react';
import { Alert } from '@heroui/react';
import { useAuth } from '../../app/AuthProvider.jsx';
import logoUrl from '../../assets/logo-sidebar.png';

// 记住账号/密码的本地存储键（localStorage 持久化，除非用户清除浏览器数据）
const LS_REMEMBER_ACCOUNT = 'tc_login_remember_account';
const LS_REMEMBER_PASSWORD = 'tc_login_remember_password';

function readLocal(key) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}
function writeLocal(key, value) {
  try { localStorage.setItem(key, value); } catch { /* 忽略存储异常（如隐私模式） */ }
}
function removeLocal(key) {
  try { localStorage.removeItem(key); } catch { /* 忽略存储异常 */ }
}

export default function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = React.useState('login');
  const [username, setUsername] = React.useState(() => readLocal(LS_REMEMBER_ACCOUNT));
  const [password, setPassword] = React.useState(() => readLocal(LS_REMEMBER_PASSWORD));
  const [rememberAccount, setRememberAccount] = React.useState(() => !!readLocal(LS_REMEMBER_ACCOUNT));
  const [rememberPassword, setRememberPassword] = React.useState(() => !!readLocal(LS_REMEMBER_PASSWORD));
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  // 勾选「记住密码」时自动勾选「记住账号」
  const onToggleRememberPassword = (checked) => {
    setRememberPassword(checked);
    if (checked) setRememberAccount(true);
  };

  const persistRemembered = () => {
    if (rememberAccount) writeLocal(LS_REMEMBER_ACCOUNT, username.trim());
    else removeLocal(LS_REMEMBER_ACCOUNT);

    if (rememberPassword) writeLocal(LS_REMEMBER_PASSWORD, password);
    else removeLocal(LS_REMEMBER_PASSWORD);
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password.trim()) {
      setError('请输入用户名和密码');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(username.trim(), password);
      } else {
        await register(username.trim(), password);
      }
      persistRemembered();
    } catch (err) {
      setError(err.message || '操作失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-header">
          <img src={logoUrl} alt="" className="login-logo" />
          <h1 className="login-title">测试用例管理平台</h1>
          <p className="login-subtitle">{mode === 'login' ? '登录你的账户' : '注册新账户'}</p>
        </div>

        {error && (
          <div className="login-error">
            <Alert color="danger" variant="soft" className="w-full">
              {error}
            </Alert>
          </div>
        )}

        <form className="login-form" onSubmit={onSubmit}>
          <label className="login-field">
            <span className="login-label">用户名</span>
            <input
              className="login-input"
              type="text"
              placeholder="请输入用户名"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoComplete="username"
              disabled={loading}
              autoFocus
            />
          </label>
          <label className="login-field">
            <span className="login-label">密码</span>
            <input
              className="login-input"
              type="password"
              placeholder={mode === 'register' ? '至少 6 位' : '请输入密码'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              disabled={loading}
            />
          </label>
          {mode === 'login' && (
            <div className="login-options">
              <label className="login-check">
                <input
                  type="checkbox"
                  checked={rememberAccount}
                  onChange={e => {
                    const checked = e.target.checked;
                    setRememberAccount(checked);
                    if (!checked) setRememberPassword(false);
                  }}
                  disabled={loading}
                />
                <span>记住账号</span>
              </label>
              <label className="login-check">
                <input
                  type="checkbox"
                  checked={rememberPassword}
                  onChange={e => onToggleRememberPassword(e.target.checked)}
                  disabled={loading}
                />
                <span>记住密码</span>
              </label>
            </div>
          )}
          <button
            type="submit"
            className="login-btn"
            disabled={loading}
          >
            {loading ? '处理中…' : (mode === 'login' ? '登录' : '注册并登录')}
          </button>
        </form>

        <div className="login-switch">
          <button
            type="button"
            className="switch-btn"
            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}
            disabled={loading}
          >
            {mode === 'login' ? '没有账户？点此注册' : '已有账户？点此登录'}
          </button>
        </div>
      </div>
    </div>
  );
}
