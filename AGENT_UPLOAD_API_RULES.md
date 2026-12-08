# 测试用例生成与上传规则

> **规则文件使用要求（必须执行）**
>
> 请将本文档的完整内容复制到生成测试用例 Agent 的规则文件、系统提示词或长期指令中。Agent 每次开始生成测试用例前，必须先读取并执行本文档规则；生成完成后必须按照本文档完成 CSV 整理、API 密钥检查和文件上传。
>
> 本规则不是一次性参考说明，而是每次生成测试用例时都必须执行的固定流程。除非用户明确要求停止上传，否则不得跳过 API 密钥检查、路径确认或上传结果检查。

当测试用例生成完成后，Agent 需要将用例整理为 CSV 文本，并调用测试用例管理平台接口上传。

## 0. 每次生成前必须执行

每次收到生成测试用例的请求时，Agent 必须按以下顺序执行：

1. 先读取或确认本文档已加载到当前 Agent 的规则中。
2. 确认本次用例的项目名、平台名、版本名和文件名；缺少必要信息时先询问用户。
3. 确认上传所需的 API 密钥是否已通过安全环境变量或当前会话提供。
4. 如果没有 API 密钥，先生成用例也可以，但生成完成后不得上传，必须按照“缺少密钥提示”引导用户进入“个人中心 → 我的 API”。
5. 生成用例时使用适合 CSV 的字段结构，避免在字段中产生未处理的换行、引号或逗号问题。
6. 生成完成后，继续执行本文档的 CSV 整理、上传和结果确认流程。

## 1. 上传接口

```text
POST https://api.wtest.online/api/import
```

请求头：

```http
Content-Type: application/json
X-API-Key: 用户的 API 密钥
```

接口接收 JSON，不使用 `multipart/form-data`。

平台正式入口使用自定义域名，部署时必须将它绑定到现有 Worker `wlw`，保留原有 D1 数据库 `tcmp` 和身份校验。域名须完成 Cloudflare 激活并提供有效 HTTPS；仅修改本规则中的地址不会自动启用入口。不要自动回退到 `workers.dev` 或未确认归属的转发地址。若此域名仍无法连接，保留 CSV 并报告上传未确认；只有 HTTP 状态为 2xx 且业务 JSON 的 `ok` 严格为 `true` 才算上传成功。

## 2. API 密钥获取方式

调用上传接口必须使用 API 密钥。

如果当前没有 API 密钥，必须提示用户：

> 请先登录系统，然后进入右上角个人信息气泡，点击“我的 API”，生成并复制 API 密钥，再继续上传。

API 密钥是长期密钥，用于替代会过期的 `Authorization: Bearer token`。不要使用过期 token 代替 `X-API-Key`。

API 密钥不能放在 URL 参数中，也不要写入 CSV 内容中。

## 3. 请求体格式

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

字段规则：

- `files`：非空文件数组，可以一次上传多个 CSV 文件；空数组不算文件上传。
- `relPath`：文件在系统中的归属路径。
- 路径可以使用以下两种格式：
  - `项目名/平台名/文件名.csv`
  - `项目名/平台名/版本名/文件名.csv`
- `text`：CSV 文件的完整文本内容，必须包含表头和所有用例数据。
- 路径中的中文、空格和特殊字符需要进行 URL 编码；每个路径段单独编码，路径层级之间保留 `/`。
- 同一用户上传相同路径和文件名时，会覆盖原有文件。
- API 密钥对应哪个用户，上传的数据就归属于哪个用户。不得修改或猜测用户归属。
- 各路径段不能为空，也不能为 `.`、`..` 或包含 `/`、`\`；文件名必须以 `.csv` 结尾。
- CSV 使用 UTF-8，建议表头为 `用例名称,前置条件,步骤,预期`。`用例名称` 为必需列；有逗号、双引号或换行的字段须按 CSV 规则加双引号，字段中的双引号写成 `""`。
- 同一账号的写入按顺序执行；避免 Agent 上传时同时在网页编辑同一批文件。

## 4. Agent 执行流程

1. 生成测试用例。
2. 将测试用例转换为项目要求的 CSV 格式。
3. 检查是否已有 API 密钥。
4. 如果没有 API 密钥，停止上传并提示：

   ```text
   当前上传需要 API 密钥。
   请进入个人中心（右上角个人信息气泡）→ 我的 API，生成并复制 API 密钥后再重试。
   ```

5. 对项目名、平台名、版本名和 CSV 文件名进行路径编码。
6. 调用 `POST /api/import`。
7. 检查 HTTP 状态码和返回结果。禁用自动重定向，避免将 API 密钥转发到其他入口。
8. 只有 HTTP 2xx 且 JSON 返回 `{"ok":true}` 才能提示上传成功；HTTP 200 HTML、空响应、`{"ok":false}` 或 JSON 解析失败都不算成功。
9. 如果返回 `401`，提示 API 密钥无效、已撤销或未提供，并引导用户重新进入“个人中心 → 我的 API”获取。
10. 若 CONNECT 502、TLS 失败、超时或没有业务响应，说明上传未确认，保留原 CSV，不要盲目自动重试。请求可能已经写入时，先由用户在平台核对同名文件再重试。
11. `X-API-Key` 仅允许导入，不能用它请求 `/api/load` 读回；需要核对时由用户登录平台查看。
12. 不得在最终回复、日志或普通文本中展示完整 API 密钥。

## 5. JavaScript 调用示例

```js
async function uploadCases({
  apiKey,
  projectName,
  platformName,
  versionName,
  fileName,
  csvText,
}) {
  if (!apiKey) {
    throw new Error(
      "当前上传需要 API 密钥，请进入个人中心（右上角个人信息气泡）→ 我的 API 获取。"
    );
  }

  const pathParts = [
    projectName,
    platformName,
    ...(versionName ? [versionName] : []),
    fileName.endsWith(".csv") ? fileName : `${fileName}.csv`,
  ];

  const relPath = pathParts
    .map(part => encodeURIComponent(String(part)))
    .join("/");

  const response = await fetch(
    "https://api.wtest.online/api/import",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify({
        files: [
          {
            relPath,
            text: csvText,
          },
        ],
      }),
    }
  );

  const result = await response.json().catch(() => ({}));

  if (response.status === 401) {
    throw new Error(
      "API 密钥无效或已失效，请进入个人中心 → 我的 API 重新获取。"
    );
  }

  if (!response.ok || result.ok !== true) {
    throw new Error(result.error || `上传失败，HTTP ${response.status}`);
  }

  return result;
}
```

## 6. curl 调用示例

以下示例用于 Bash。密钥从安全环境变量读取，不在命令中填写真实值；不要开启 `-v`、`--trace` 或自动重定向 `-L`。命令退出成功仍需检查 JSON 的 `ok` 是否为 `true`。

```bash
curl --fail-with-body --connect-timeout 10 --max-time 30 \
  -X POST "https://api.wtest.online/api/import" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: ${TCMP_API_KEY}" \
  --data-binary '{
    "files": [
      {
        "relPath": "%E7%A4%BA%E4%BE%8B%E9%A1%B9%E7%9B%AE/%E7%BD%91%E7%AB%99/%E5%9B%9E%E5%BD%92/%E7%99%BB%E5%BD%95%E7%94%A8%E4%BE%8B.csv",
        "text": "用例名称,前置条件,步骤,预期\n登录成功,,输入正确账号密码,进入首页"
      }
    ]
  }'
```

## 7. 规则文件安装说明

将本文档完整复制到生成测试用例 Agent 的规则文件中。推荐作为该 Agent 的固定规则或系统级指令保存，不要只作为普通对话附件临时发送。

安装完成后，Agent 应遵守以下要求：

- 每次生成测试用例前，先执行本文档第 0 节的检查流程。
- 每次生成测试用例后，执行本文档第 3 至第 6 节的 CSV 整理、上传和结果检查流程。
- 如果 API 密钥缺失、无效或已撤销，必须停止自动上传并显示本文档第 8 节的固定提示。
- 不得因为用户只要求“生成用例”就永久跳过本规则；本规则在下一次生成请求时仍然需要执行。
- 用户明确要求只生成、不上传时，可以不调用上传接口，但仍应完成 CSV 格式整理，并明确说明未上传的原因。

## 8. Agent 缺少密钥时的固定提示

```text
用例已经生成，但上传需要 API 密钥。

请登录系统后，点击右上角个人信息气泡 → 我的 API，生成并复制 API 密钥，然后把密钥提供给我或配置到当前 Agent 的安全环境变量中。获取密钥后，我可以继续上传用例文件。
```

建议将 API 密钥配置为 Agent 的安全环境变量，例如：

```text
TCMP_API_KEY=tcmp_xxxxxxxxxxxxxxxxx
```

Agent 调用时读取 `TCMP_API_KEY`，不要把密钥硬编码到代码、提示词、日志或 CSV 文件中。
