# Agent 文件导入入口部署

平台提供受认证的服务器入口：`POST https://api.wtest.online/api/import`，Agent 将 CSV 作为 JSON 的 `files[].text` 提交，使用 `X-API-Key`。它应直接绑定现有 Worker `wlw`，复用 D1 `tcmp`，保持原来的用户归属。

## 当前线上状态（2026-12-08）

通过 Cloudflare 管理 API 只读确认：

- `api.wtest.online` 已绑定 `wlw` 的 production 环境。
- 线上 `DB` 绑定为现有 `tcmp`（database ID `0417696d-1078-43d9-9427-e83d690733eb`），与本地 Worker 配置一致。
- `wtest.online` 区域状态为 `pending`，尚未激活。
- Cloudflare 分配的域名服务器为 `cesar.ns.cloudflare.com` 和 `gene.ns.cloudflare.com`。
- Cloudflare 记录的原域名服务器为 `nasty.dnspod.net` 和 `okra.dnspod.net`，注册商为 DNSPod。
- 本机访问正式导入入口出现 TLS 握手失败，未取得业务响应。本轮没有向线上导入任何用户文件。

配置自定义域名不代表已恢复网络访问。父域名激活、HTTPS 可用、无凭据请求返回预期 401 后，才能继续带密钥的真实导入验证。

## 启用正式域名

1. 在域名注册商确认 `wtest.online` 的所有现有 DNS 记录，尤其是网站、邮箱和 TXT 验证记录，均已正确添加至 Cloudflare。
2. 在注册商修改该域名的权威域名服务器为上面列出的两个 Cloudflare NS。此操作影响整个域名的 DNS，应由域名持有人完成；仅在 DNSPod 添加普通 NS 子记录不能替代注册商设置。
3. 在 Cloudflare 等待区域状态从 `pending` 变为 `active`，并确认 `api.wtest.online` 的证书已签发、绑定目标仍是 `wlw`。项目中的 `cloudflare/worker/wrangler.toml` 已声明该自定义域名；不要为同一入口新建独立数据库。
4. 从 Agent 实际运行的网络执行下文无凭据探测。若区域已 active，但仍是 CONNECT 502 或 TLS 错误，需要继续处理该网络到此正式域名的链路；修改本地接口地址不能保证所有网络可访问。

## 本地验证与代码部署

前端与 `cloudflare/` 后端属于两个独立 Git 仓库，需要分别保存、审查和发布改动。根仓库的提交不会包含后端目录。

在项目根目录：

```powershell
node --test src/lib/api.test.js cloudflare/worker/src/api-key.test.js cloudflare/worker/src/index.test.js
npm run build
npx wrangler deploy --dry-run --config cloudflare/worker/wrangler.toml
```

测试和 dry-run 不应写入线上用户数据。完成审查并获得发布授权后，可部署当前 Worker：

```powershell
npx wrangler deploy --config cloudflare/worker/wrangler.toml
```

前端通过现有的生产发布流程发布构建产物。`.env.production`、前端默认 API 地址、Vite 代理默认目标和 Agent 上传规则已统一使用 `https://api.wtest.online`。如果域名尚未启用，不要声称新入口已经可用。

## 无凭据连通性验证

在 PowerShell 执行，不提供密钥，不会写入文件：

```powershell
curl.exe --silent --show-error --include --connect-timeout 10 --max-time 20 `
  -X POST "https://api.wtest.online/api/import" `
  -H "Content-Type: application/json" `
  --data '{"files":[]}'
```

期望收到 HTTP 401 和 Worker JSON 错误（例如 `{"error":"未登录或登录已过期"}`）。它只证明网络已到达受认证接口，不能证明某个 API 密钥有效，也不能算上传成功。TLS 失败、CONNECT 502、HTML 网关响应均不满足此项检查。不要关闭 TLS 校验。

## Agent 上传与结果确认

Agent 使用 `AGENT_UPLOAD_API_RULES.md`。API 密钥从 `TCMP_API_KEY` 安全环境变量或用户授权的安全上下文读取，只发送给正式入口，不自动跟随重定向。每个路径段单独编码；文件名相同会覆盖原文件。

- 后端按 API 密钥所属用户写入数据，不能通过 `user_id` 指定其他用户。
- 只在 HTTP 2xx 且业务 JSON 的 `ok` 为布尔值 `true` 时提示成功。
- 网络中断或无业务响应时，状态应为“上传未确认”，保留 CSV；由用户登录平台核对后再重试。
- API 密钥仅允许调用导入，不能用它请求 `/api/load`。读回核对在网页登录后进行。
- 当前存储以用户全量状态保存，仍存在并发编辑覆盖的风险；同一账号的 Agent 上传应串行进行，并避免同时在网页修改相同文件。并发版本控制不属于此次入口修复。

网页在服务端模式导入失败时会明确报错，不再回退为本地数据并显示导入完成。本地模式仍可导入，但会明确注明未上传到平台。
