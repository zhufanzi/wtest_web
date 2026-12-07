import React from 'react';
import { Modal, Button } from '@heroui/react';
import { useDialogApi } from '../../app/AppProvider.jsx';

export function DialogFooter({children}){ return <>{children}</>; }
export function DialogButton({children,variant='ghost',onPress,isDisabled}){
  return <Button size="sm" variant={variant} onPress={onPress} isDisabled={isDisabled}>{children}</Button>;
}

export default function DialogShell({title,children,footer,size='md',scroll='inside',height,maxWidth,className,backdrop='blur'}){
  const dialogApi=useDialogApi();
  const close=()=>dialogApi.pop();
  // 注意：HeroUI 的 size 尺寸类作用在 Modal.Dialog 上，所以 maxWidth 也必须给 Dialog 才生效，
  // 只给 Container 会因为容器是 w-fit 而被 Dialog 自身的 max-w-* 卡住。
  const dialogStyle=maxWidth?{maxWidth,width:'100%'}:undefined;
  // backdrop="flat"：闭合全屏毛玻璃，仅保留半透明遮罩。
  // 全屏 backdrop-filter 会在下层内容（例如大表格）每次重绘时重新做一次高斯模糊，
  // 高频切换场景下是主要掉帧来源；执行弹窗因此使用轻量遮罩。
  const flat=backdrop==='flat';
  return <Modal isOpen onOpenChange={open=>{if(!open)close();}}>
    <Modal.Backdrop variant={flat?'opaque':'blur'} className={flat?'dialog-backdrop-flat':undefined}>
      <Modal.Container placement="center" size={size} scroll={scroll}
        style={height?{height}:undefined}>
        <Modal.Dialog className={className} style={dialogStyle}>
          <Modal.Header>
            <Modal.Heading>{title||''}</Modal.Heading>
            <Modal.CloseTrigger aria-label="关闭"/>
          </Modal.Header>
          <Modal.Body>{children}</Modal.Body>
          {footer?<Modal.Footer>{footer}</Modal.Footer>:null}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  </Modal>;
}
