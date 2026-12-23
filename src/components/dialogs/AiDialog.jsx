import React from 'react';
import { Tabs } from '@heroui/react';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import { useApp } from '../../app/AppProvider.jsx';
import { useToast } from '../../app/AppProvider.jsx';
import AiWorkspace from '../ai/AiWorkspace.jsx';
import AiLlmSettings from '../ai/AiLlmSettings.jsx';
import AiPromptSettings from '../ai/AiPromptSettings.jsx';
import { findProject, findPlatform, findVersion, findFile } from '../../lib/model.js';
import { relPathOfFile } from '../../lib/diff.js';
import { toCSV, ensureCaseNos } from '../../lib/csv.js';

/**
 * AI 弹窗：把生成结果写进平台既有的目录树。
 *
 * 落库策略（复用平台既有 CSV 契约）：
 *   - 目标文件已存在 → 读出原用例、按名称去重合并后整份覆写；
 *   - 目标文件不存在 → 新建文件并写入。
 * 这样 AI 产物与手工导入/Agent 上传的用例在平台里完全同构。
 */
export default function AiDialog({ dialog, actions }){
  const { domain, useServer } = useApp();
  const toast = useToast();
  const [tab, setTab] = React.useState('generate');

  // 落点：优先用当前选中的文件；否则用当前选中的目录；再否则不指定
  const target = React.useMemo(() => {
    const sel = dialog.target || null;
    if (!sel) return null;
    const pr = findProject(domain, sel.prid);
    if (!pr) return null;
    const parts = { project: pr.name };
    if (sel.pid) {
      const p = findPlatform(domain, sel.prid, sel.pid);
      if (p) {
        parts.platform = p.name;
        if (sel.vid) {
          const v = findVersion(domain, sel.prid, sel.pid, sel.vid);
          if (v) parts.version = v.name;
        }
      }
    }
    if (sel.fid) {
      const f = findFile(domain, sel.prid, sel.pid || null, sel.vid || null, sel.fid);
      if (f) {
        parts.file = f.name;
        const rel = relPathOfFile(domain, sel.prid, sel.pid || null, sel.vid || null, sel.fid, findFile);
        if (rel) parts.rel = rel;
      }
    }
    return parts;
  }, [domain, dialog.target]);

  /**
   * 写入用例：合并到目标文件或新建文件。
   * 目录不存在时先 mkdir（平台接口 /api/mkdir 会按路径逐级创建）。
   */
  const commitCases = async (cases) => {
    if (!target) {
      actions.toast('请先在左侧选择一个用例文件或目录作为落点', 'warning');
      return;
    }
    if (!target.file) {
      actions.toast('请选择一个具体的用例文件作为落点', 'warning');
      return;
    }
    try {
      const rel = target.rel;
      const relPath = rel.replace(/\.csv$/i, '');
      // 已存在则合并
      const existing = dialog.existingCases || [];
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
        actions.toast('所选用例已全部存在于目标文件，未重复写入', 'warning');
        return;
      }
      ensureCaseNos(merged);
      const csv = toCSV(merged.map(c => ({ c })), true);
      const ok = await actions.writeFileToPath(relPath, csv);
      if (!ok) throw new Error('写入失败');
      actions.toast(`已写入 ${added} 条用例到 ${rel}`, 'success');
      actions.closeDialog();
    } catch (error) {
      actions.toast(error.message || '写入用例失败', 'danger');
    }
  };

  return (
    <DialogShell
      title="AI 用例生成"
      maxWidth={900}
      height="86vh"
      className="ai-dialog"
      footer={
        <>
          <DialogButton onPress={actions.closeDialog}>关闭</DialogButton>
        </>
      }
    >
      <Tabs selectedKey={tab} onSelectionChange={k => setTab(String(k))}>
        <Tabs.List>
          <Tabs.Tab id="generate">生成</Tabs.Tab>
          <Tabs.Tab id="models">模型设置</Tabs.Tab>
          <Tabs.Tab id="prompts">提示词</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel id="generate">
          <AiWorkspace
            actions={actions}
            target={target}
            onCasesReady={commitCases}
          />
        </Tabs.Panel>
        <Tabs.Panel id="models">
          <AiLlmSettings actions={actions} />
        </Tabs.Panel>
        <Tabs.Panel id="prompts">
          <AiPromptSettings actions={actions} />
        </Tabs.Panel>
      </Tabs>
    </DialogShell>
  );
}
