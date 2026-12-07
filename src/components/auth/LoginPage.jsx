import React from 'react';
import { Button, Input, Alert } from '@heroui/react';
import { useAuth } from '../../app/AuthProvider.jsx';

export default function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = React.useState('login'); // 'login' | 'register'
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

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
          <h1 className="login-title">🧪 测试用例管理平台</h1>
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
          <Input
            label="用户名"
            placeholder="请输入用户名"
            value={username}
            onValueChange={setUsername}
            autoComplete="username"
            size="lg"
            isDisabled={loading}
            autoFocus
          />
          <Input
            label="密码"
            type="password"
            placeholder={mode === 'register' ? '至少 6 位' : '请输入密码'}
            value={password}
            onValueChange={setPassword}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            size="lg"
            isDisabled={loading}
          />
          <Button
            type="submit"
            color="primary"
            size="lg"
            isLoading={loading}
            className="w-full"
          >
            {mode === 'login' ? '登录' : '注册并登录'}
          </Button>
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
