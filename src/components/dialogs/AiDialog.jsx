import React from 'react';
import { Tabs } from '@heroui/react';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import { useApp } from '../../app/AppProvider.jsx';
import AiWorkspace from '../ai/AiWorkspace.jsx';
import AiLlmSettings from '../ai/AiLlmSettings.jsx';
import AiPromptSettings from '../ai/AiPromptSettings.jsx';
import AiFormatRules from '../ai/AiFormatRules.jsx';
import { findFile } from '../../lib/model.js';
import { toCSV, ensureCaseNos } from '../../lib/csv.js';

/**
 * AI 弹窗：生成结果写入平台目录树。
 *
 * 落点由 AiWorkspace 的「生成位置」决定（项目/平台/版本目录 + 文件名），
 * 这里只负责实际的写入与去重合并：
 *   - 选中已有文件 → 与其原用例按名称去重后整份覆写；
 *   - 选了目录 + 新文件名 → 新建文件。
 * 写入后弹窗不自动关闭，让用户看到「已写入 N 条 → 路径」的确认提示。
 */
export default function AiDialog({ dialog, actions }){
  const { domain } = useApp();
  const [tab, setTab] = React.useState('generate');

  /**
   * 写入用例。
   * @param {Array} cases 待写入的平台用例
   * @param {object} tgt AiWorkspace 解析出的落点 {sel, rel, label, file}
   * @returns {Promise<{ok:boolean, added?:number, error?:string}>}
   */
  const commitCases = React.useCallback(async (cases, tgt) => {
    if (!tgt || !tgt.rel) return { ok: false, error: '没有可用的生成位置' };
    try {
      // 目标是已有文件则先取回原用例，按名称去重合并，避免覆盖手工维护的内容
      const existing = tgt.sel && tgt.sel.fid
        ? (findFile(domain, tgt.sel.prid, tgt.sel.pid || null, tgt.sel.vid || null, tgt.sel.fid)?.cases || [])
        : [];
      const names = new Set(existing.map(c => String(c.name || '').trim()));
      const merged = [...existing];
      let added = 0;
      for (const c of cases) {
        const name = String(c.name || '').trim();
        if (!name || names.has(name)) continue;
        names.add(name);
        merged.push(c);
        added++;
      }
      if (!added) {
        return { ok: false, added: 0, error: '所选用例在目标文件中都已存在，未重复写入' };
      }
      ensureCaseNos(merged);
      const csv = toCSV(merged.map(c => ({ c })), true);
      // rel 形如 "项目/平台/版本/文件名.csv"，接口需要不带扩展名的路径
      const relNoExt = tgt.rel.replace(/\.csv$/i, '');
      const ok = await actions.writeFileToPath(relNoExt, csv);
      if (!ok) return { ok: false, error: '写入文件失败，请检查登录状态后重试' };
      return { ok: true, added };
    } catch (error) {
      return { ok: false, error: error.message || '写入失败' };
    }
  }, [domain, actions]);

  return (
    <DialogShell
      title="AI 用例生成"
      maxWidth={900}
      height="86vh"
      className="ai-dialog"
      footer={<DialogButton onPress={actions.closeDialog}>关闭</DialogButton>}
    >
      <Tabs selectedKey={tab} onSelectionChange={k => setTab(String(k))}>
        <Tabs.List>
          <Tabs.Tab id="generate">生成</Tabs.Tab>
          <Tabs.Tab id="models">模型设置</Tabs.Tab>
          <Tabs.Tab id="prompts">提示词</Tabs.Tab>
          <Tabs.Tab id="format">格式规则</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel id="generate">
          <AiWorkspace
            actions={actions}
            initialTarget={dialog.target}
            onCommitCases={commitCases}
          />
        </Tabs.Panel>
        <Tabs.Panel id="models">
          <AiLlmSettings actions={actions} />
        </Tabs.Panel>
        <Tabs.Panel id="prompts">
          <AiPromptSettings actions={actions} />
        </Tabs.Panel>
        <Tabs.Panel id="format">
          <AiFormatRules actions={actions} />
        </Tabs.Panel>
      </Tabs>
    </DialogShell>
  );
}
