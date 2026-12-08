'use client';

import { useRef } from 'react';

export default function Joystick({ onChange }: { onChange: (x: number, y: number) => void }) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);

  const update = (clientX: number, clientY: number) => {
    const zone = zoneRef.current;
    const knob = knobRef.current;
    if (!zone || !knob) return;
    const rect = zone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const max = rect.width * 0.34;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    onChange(dx / max, dy / max);
  };

  const reset = () => {
    activeId.current = null;
    if (knobRef.current) knobRef.current.style.transform = 'translate(0px, 0px)';
    onChange(0, 0);
  };

  return (
    <div
      ref={zoneRef}
      className="joystick-zone"
      onPointerDown={(e) => {
        activeId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activeId.current === e.pointerId) update(e.clientX, e.clientY);
      }}
      onPointerUp={reset}
      onPointerCancel={reset}
    >
      <div ref={knobRef} className="joystick-knob" />
    </div>
  );
}
