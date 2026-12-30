import { useEffect, useState } from 'react';
import type { EnclosureComponentType } from '../types/pack';
import { getComponentThumbnail, hasComponentThumbnail } from '../three/componentThumbnails';

/**
 * 组件变体缩略图：空闲时离屏渲染模型快照（缓存），
 * 生成前/失败时显示深色占位，不阻塞主视口。
 */
export function ComponentThumb(props: { type: EnclosureComponentType; variantId?: string }) {
  const [url, setUrl] = useState<string | null>(() =>
    hasComponentThumbnail(props.type, props.variantId)
      ? getComponentThumbnail(props.type, props.variantId)
      : null,
  );
  useEffect(() => {
    if (hasComponentThumbnail(props.type, props.variantId)) {
      setUrl(getComponentThumbnail(props.type, props.variantId));
      return;
    }
    let cancelled = false;
    const run = () => {
      if (!cancelled) setUrl(getComponentThumbnail(props.type, props.variantId));
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (ric) {
      const id = ric(run);
      return () => {
        cancelled = true;
        (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
      };
    }
    const t = window.setTimeout(run, 30);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [props.type, props.variantId]);

  return (
    <div className="flex h-[54px] w-full items-center justify-center overflow-hidden rounded-md bg-[#1b2430]">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <span className="text-[10px] text-[#64748b]">模型预览…</span>
      )}
    </div>
  );
}
