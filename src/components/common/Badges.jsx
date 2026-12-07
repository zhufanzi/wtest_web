import React from 'react';
import { Chip } from '@heroui/react';
import { normPriority } from '../../lib/csv.js';

export function PriorityBadge({priority}){
  const p=normPriority(priority);
  const color=p==='P0'?'danger':p==='P1'?'warning':'accent';
  return <Chip color={color} size="sm" variant="soft">{p}</Chip>;
}
export function StatusBadge({status}){
  const s=status||'未执行';
  const color=s==='通过'?'success':s==='失败'?'danger':s==='阻塞'?'warning':'default';
  return <Chip color={color} size="sm" variant="soft">{s}</Chip>;
}
