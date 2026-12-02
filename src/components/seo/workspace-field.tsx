"use client";

import { useEffect, useRef } from "react";

import styles from "./workspace-field.module.css";

/**
 * Slow field behind the agreement. Three lights drift the way Hark’s
 * wallpaper does. The contract itself is drawn by the page, not here.
 */
export function WorkspaceField({ caption }: { caption: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let stopped = false;

    const draw = (time: number) => {
      if (stopped) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.max(1, Math.floor(width * ratio));
      const pixelHeight = Math.max(1, Math.floor(height * ratio));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#121826";
      context.fillRect(0, 0, width, height);

      const t = reduced ? 0 : time / 1000;
      const reach = Math.max(width, height);
      const lights = [
        { x: 0.78 + Math.sin(t / 9) * 0.04, y: 0.22, color: "rgba(60, 95, 154, 0.55)", radius: 0.62 },
        { x: 0.14 + Math.cos(t / 11) * 0.03, y: 0.8, color: "rgba(141, 59, 74, 0.36)", radius: 0.46 },
        { x: 0.5, y: 0.48 + Math.sin(t / 13) * 0.04, color: "rgba(198, 163, 106, 0.16)", radius: 0.7 },
      ];
      for (const light of lights) {
        const glow = context.createRadialGradient(
          width * light.x,
          height * light.y,
          0,
          width * light.x,
          height * light.y,
          reach * light.radius,
        );
        glow.addColorStop(0, light.color);
        glow.addColorStop(1, "rgba(20, 20, 20, 0)");
        context.fillStyle = glow;
        context.fillRect(0, 0, width, height);
      }

      if (!reduced) frame = window.requestAnimationFrame(draw);
    };

    frame = window.requestAnimationFrame(draw);
    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className={styles.field}>
      <canvas ref={canvasRef} />
      {caption ? <p>{caption}</p> : null}
    </div>
  );
}
