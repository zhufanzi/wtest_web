# 测试用例生成与上传规则

> 本文件是项目内 Agent 的固定规则文件。每次生成测试用例前必须先执行本文件；生成完成后必须按本文件整理 CSV 并上传，除非用户明确要求只生成、不上传。

## 正式上传接口

```text
POST https://api.wtest.online/api/import
```

请求头：

```http
Content-Type: application/json
X-API-Key: 用户的 API 密钥
```

**不得使用旧的 Worker 默认域名或任何未确认的备用地址。**

当前正式入口只能使用 `https://api.wtest.online/api/import`。如果正式域名无法连接，必须保留生成的 CSV，并报告“上传未确认”，不得自动切换到备用地址。

## API 密钥

上传必须使用长期 API 密钥，不使用会过期的 `Authorization: Bearer token` 替代。

如果没有 API 密钥，必须停止上传并提示：

```text
用例已经生成，但上传需要 API 密钥。
请登录系统后，点击右上角个人信息气泡 → 我的 API，生成并复制 API 密钥，然后把密钥提供给我或配置到当前 Agent 的安全环境变量中。获取密钥后，我可以继续上传用例文件。
```

推荐从安全环境变量读取：

```text
TCMP_API_KEY=tcmp_xxxxxxxxxxxxxxxxx
```

不要把完整 API 密钥写入代码、日志、普通对话记录或 CSV 文件。

## 每次执行流程

1. 读取并执行本规则文件。
2. 确认项目名、平台名、版本名和 CSV 文件名；信息缺失时先询问。
3. 生成测试用例，并整理为完整 CSV 文本，包含表头和所有用例行。
4. 检查 `TCMP_API_KEY` 或用户提供的 API 密钥。
5. 对路径的每一段单独进行 URL 编码，段之间保留 `/`。
6. 调用正式接口上传。
7. 只有 HTTP 状态为 2xx 且响应 JSON 中 `ok` 严格为 `true`，才报告上传成功。
8. 返回 `401` 时提示 API 密钥无效、撤销或未提供，并引导用户进入“个人中心 → 我的 API”。
9. 网络超时、TLS 错误、网关错误或没有业务 JSON 响应时，报告“上传未确认”，保留 CSV，不得声称上传成功。
10. 用户明确要求只生成、不上传时，可以跳过接口调用，但必须明确说明未上传原因。

## 请求体格式

```json
{
  "files": [
    {
      "relPath": "项目名/平台名/版本名/文件名.csv",
      "text": "完整的 CSV 文件内容"
    }
  ]
}
```

路径可使用：

```text
项目名/平台名/文件名.csv
项目名/平台名/版本名/文件名.csv
```

同一用户上传相同路径和文件名时会覆盖原文件。上传数据归属于 `X-API-Key` 对应的用户，不得通过请求体、URL 参数或其他字段伪造用户归属。

## JavaScript 示例

```js
async function uploadCases({ apiKey, projectName, platformName, versionName, fileName, csvText }) {
  if (!apiKey) {
    throw new Error(
      '请进入个人中心（右上角个人信息气泡）→ 我的 API，生成并复制 API 密钥后再上传。'
    );
  }

  const parts = [
    projectName,
    platformName,
    ...(versionName ? [versionName] : []),
    fileName.endsWith('.csv') ? fileName : `${fileName}.csv`,
  ];
  const relPath = parts.map(part => encodeURIComponent(String(part))).join('/');

  const response = await fetch('https://api.wtest.online/api/import', {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
    body: JSON.stringify({
      files: [{ relPath, text: csvText }],
    }),
  });

  const result = await response.json().catch(() => ({}));
  if (response.status === 401) {
    throw new Error('API 密钥无效或已失效，请进入个人中心 → 我的 API 重新获取。');
  }
  if (!response.ok || result.ok !== true) {
    throw new Error(result.error || `上传未确认，HTTP ${response.status}`);
  }
  return result;
}
```

## 维护要求

本文件与 `AGENT_UPLOAD_API_RULES.md` 的上传地址必须保持一致。修改接口地址时必须同时更新这两个文件；不得重新引入 `workers.dev` 地址。
