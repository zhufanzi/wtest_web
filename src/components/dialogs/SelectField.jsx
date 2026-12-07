import React from 'react';
import { Select, ListBox, Label } from '@heroui/react';

/**
 * 弹窗内的下拉字段。
 *
 * HeroUI 的 Select 默认把开关交给内部触发器状态管理，并在关闭时保留一层
 * 「退出动画保持」（usePopoverExitHold）——弹窗场景下偶发选中后下拉不收起、
 * 或收起后仍残留一层透明面板。这里改为受控开关：
 *   1. 选中立即 close（不依赖内部 shouldCloseOnSelect 链路）；
 *   2. shouldSkipAnimation 跳过退出动画保持，关闭即卸载；
 *   3. 仍然保留 onOpenChange，点击触发器/键盘打开照常工作。
 */
export default function SelectField({
  label, selectedKey, onSelectionChange, isDisabled, placeholder, children,
}) {
  const [open, setOpen] = React.useState(false);

  // 弹窗被关闭/卸载时不需要额外处理，组件一同销毁；这里只兜底「不可用即收起」
  React.useEffect(() => { if (isDisabled) setOpen(false); }, [isDisabled]);

  return <Select
    isOpen={open}
    onOpenChange={setOpen}
    selectedKey={selectedKey ?? null}
    onSelectionChange={k => { onSelectionChange?.(k); setOpen(false); }}
    isDisabled={isDisabled}
    placeholder={placeholder}
  >
    <Label>{label}</Label>
    <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
    <Select.Popover shouldSkipAnimation>
      <ListBox>{children}</ListBox>
    </Select.Popover>
  </Select>;
}
