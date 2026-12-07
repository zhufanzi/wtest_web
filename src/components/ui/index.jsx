import React from 'react';
import { Button, Chip, Card, Input, TextArea, Checkbox, Select, Modal, AlertDialog, Popover, Tooltip, Pagination, ProgressBar, Table, Badge } from '@heroui/react';

export function UiButton({children,variant='primary',size='sm',...props}){
  return <Button variant={variant} size={size} {...props}>{children}</Button>;
}
export function UiIconButton({label,children,variant='ghost',...props}){
  return <Tooltip><Button isIconOnly variant={variant} size="sm" aria-label={label} {...props}>{children}</Button><span>{label}</span></Tooltip>;
}
export function UiChip({children,color='default',...props}){ return <Chip color={color} size="sm" {...props}>{children}</Chip>; }
export function UiCard({children,...props}){ return <Card {...props}>{children}</Card>; }
export { Input as UiInput, TextArea as UiTextArea, Checkbox as UiCheckbox, Select as UiSelect,
  Modal as UiModal, AlertDialog as UiAlertDialog, Popover as UiPopover, Tooltip as UiTooltip,
  Pagination as UiPagination, ProgressBar as UiProgressBar, Table as UiTable, Badge as UiBadge };
