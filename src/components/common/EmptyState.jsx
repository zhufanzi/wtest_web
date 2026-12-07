import React from 'react';
import { Button } from '@heroui/react';

export default function EmptyState({title='暂无数据',description,actionText,onAction}){
  return <div style={{padding:'60px 20px',textAlign:'center',color:'#86868b'}}>
    <div style={{fontSize:40,marginBottom:10}}>📂</div>
    <div style={{fontSize:14,fontWeight:600,color:'#1d1d1f'}}>{title}</div>
    {description&&<div style={{fontSize:12,marginTop:8}}>{description}</div>}
    {actionText&&onAction&&<div style={{marginTop:16}}><Button variant="primary" size="sm" onPress={onAction}>{actionText}</Button></div>}
  </div>;
}
