import { useEffect, useState } from 'react';

export function useAnchoredPosition(open, anchorRef, estimatedHeight = 360) {
  const [position, setPosition] = useState(null);

  useEffect(() => {
    if (!open) return undefined;

    function update() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(rect.width, 280), window.innerWidth - 16);
      let left = rect.left;
      if (left + width > window.innerWidth - 8) {
        left = Math.max(8, window.innerWidth - width - 8);
      }
      let top = rect.bottom + 6;
      if (top + estimatedHeight > window.innerHeight - 8 && rect.top > estimatedHeight + 8) {
        top = Math.max(8, rect.top - estimatedHeight - 6);
      }
      setPosition({ top, left, width });
    }

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, anchorRef, estimatedHeight]);

  return position;
}
