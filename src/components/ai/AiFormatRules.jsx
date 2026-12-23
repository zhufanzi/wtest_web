import React from 'react';
import { Button, Chip } from '@heroui/react';
import { apiAiFormatSpec } from '../../lib/api.js';
import { toCSV } from '../../lib/csv.js';
import {
  FORMAT_VERSION, FALLBACK_FIELDS, FALLBACK_HEADERS, FALLBACK_RULES_TEXT,
  headersMatchContract, normalizeCaseForWrite,
} from '../../lib/formatSpec.js';

/**
 * 格式规则（只读）。
 *
 * 契约唯一事实来源在后端 formatSpec.js；这里优先读接口，失败时用同构的兜底副本，
 * 保证没部署接口的环境也能看到规则。展示顺序与写入时的校验顺序一致：
 * 字段表 → 表头顺序 → 规则全文 → CSV 样例。
 */
const SAMPLE = {
  product: '趣耕田', module: '农场管理', req: '需求 3.2', scenario: '农场通知',
  name: '通知内容超过 500 字时提示长度超限', precondition: '已登录且已建档农场',
  steps: '1. 进入农场通知页\n2. 输入 501 字并发送',
  expected: '1. 进入页面成功\n2. 提示内容不得超过 500 字，通知未发送',
  priority: 'P1', type: '边界测试', phase: '功能测试阶段', status: '未执行', note: '', no: 1, executedAt: 0,
};

export default function AiFormatRules({ actions }){
  const [spec, setSpec] = React.useState(null);
  const [source, setSource] = React.useState('loading');   // loading | api | fallback

  const load = React.useCallback(async () => {
    setSource('loading');
    try {
      const res = await apiAiFormatSpec();
      if (res && Array.isArray(res.fields) && res.fields.length) {
        setSpec({
          version: Number(res.version) || FORMAT_VERSION,
          fields: res.fields,
          headers: Array.isArray(res.headers) && res.headers.length ? res.headers : res.fields.map(f => f.label),
          rulesText: res.rulesText || FALLBACK_RULES_TEXT,
          statusValues: Array.isArray(res.statusValues) && res.statusValues.length ? res.statusValues : undefined,
          priorityValues: Array.isArray(res.priorityValues) && res.priorityValues.length ? res.priorityValues : undefined,
        });
        setSource('api');
        return;
      }
      throw new Error('接口未返回字段表');
    } catch (error) {
      setSpec({
        version: FORMAT_VERSION,
        fields: FALLBACK_FIELDS,
        headers: FALLBACK_HEADERS,
        rulesText: FALLBACK_RULES_TEXT,
      });
      setSource('fallback');
    }
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const fields = (spec && spec.fields) || FALLBACK_FIELDS;
  const headers = (spec && spec.headers) || FALLBACK_HEADERS;
  const rulesText = (spec && spec.rulesText) || FALLBACK_RULES_TEXT;
  const version = (spec && spec.version) || FORMAT_VERSION;
  const matched = headersMatchContract(fields);
  const csvSample = React.useMemo(() => toCSV([{ c: normalizeCaseForWrite(SAMPLE) }], true), []);

  return (
    <div className="ai-settings ai-format">
      <div className="ai-panel-title">
        用例格式规则
        <Chip size="sm" variant="soft">{'契约 v' + version}</Chip>
        <Chip size="sm" color={source === 'api' ? 'success' : 'warning'} variant="soft">
          {source === 'api' ? '来自后端' : (source === 'loading' ? '读取中…' : '离线兜底副本')}
        </Chip>
        <Button size="sm" variant="ghost" onPress={load}>{source === 'loading' ? '刷新中' : '刷新'}</Button>
      </div>
      <div className="ai-tip">
        生成用例时会自动把下面的硬性要求注入提示词（变量 <code>{'{format_rules}'}</code>），
        写入前平台还会按同一份字段表做归一化与校验：硬性错误会阻止写入，格式偏差会先自动修正。
      </div>

      <div className="ai-panel-title">字段表（顺序即 CSV 列顺序）</div>
      <table className="ai-format-table">
        <thead>
          <tr><th>#</th><th>列名</th><th>字段</th><th>必填</th><th>规则</th></tr>
        </thead>
        <tbody>
          {fields.map((f, i) => (
            <tr key={f.key || i}>
              <td>{i + 1}</td>
              <td>{f.label}</td>
              <td><code>{f.key}</code></td>
              <td>{f.required ? <b className="ai-req">必填</b> : <span className="ai-opt">可选</span>}</td>
              <td>{f.rule}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ai-panel-title">
        表头顺序
        <Chip size="sm" color={matched ? 'success' : 'danger'} variant="soft">
          {matched ? '与平台 CSV 表头一致' : '与平台 CSV 表头不一致'}
        </Chip>
      </div>
      <div className="ai-format-headers">
        {headers.map((h, i) => (
          <span key={h + i} className={'ai-header-chip' + (h === FALLBACK_HEADERS[i] ? '' : ' ai-header-bad')}>
            {i + 1}. {h}
          </span>
        ))}
      </div>
      {matched ? null : (
        <div className="ai-tip ai-tip-warn">
          契约与 src/lib/constants.js 的 HDR_FULL 不一致：请同步 formatSpec.js 与 constants.js 后再生成，否则列会错位。
        </div>
      )}

      <div className="ai-panel-title">提示词内的规则全文</div>
      <pre className="ai-format-rules">{rulesText}</pre>

      <div className="ai-panel-title">CSV 落盘样例（首行表头 + 1 条用例）</div>
      <pre className="ai-format-rules">{csvSample}</pre>
    </div>
  );
}
