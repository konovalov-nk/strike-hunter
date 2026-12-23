// Procedural VN character sprites (ported 1:1 from the shipped game).
// Everything draws through the passed context; no globals.
export type Pose = "neutral" | "smug" | "shock" | "angry" | "grin";

export function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawFace(ctx: CanvasRenderingContext2D, cx: number, cy: number, pose: Pose, OUT: string, iris: string): void {
  const ex = 10;
  if (pose === "smug") {
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx - ex, cy, 5, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + ex, cy, 5, Math.PI, 0);
    ctx.stroke();
    ctx.lineWidth = 3;
  } else {
    const r = pose === "shock" ? 6.5 : 5.5;
    for (const sx of [cx - ex, cx + ex]) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(sx, cy, r * 0.9, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = iris;
      ctx.beginPath();
      ctx.arc(sx, cy + (pose === "shock" ? 0 : 0.5), pose === "shock" ? 2.4 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(sx - 1, cy - 1.4, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 3;
    if (pose === "angry") {
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - ex - 5, cy - 9);
      ctx.lineTo(cx - ex + 4, cy - 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + ex + 5, cy - 9);
      ctx.lineTo(cx + ex - 4, cy - 6);
      ctx.stroke();
      ctx.lineWidth = 3;
    }
  }
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  if (pose === "shock") {
    ctx.arc(cx, cy + 11, 4, 0, Math.PI * 2);
  } else if (pose === "angry") {
    ctx.moveTo(cx - 6, cy + 13);
    ctx.quadraticCurveTo(cx, cy + 9, cx + 6, cy + 13);
  } else if (pose === "smug") {
    ctx.moveTo(cx - 4, cy + 10);
    ctx.quadraticCurveTo(cx + 3, cy + 14, cx + 7, cy + 8);
  } else {
    ctx.moveTo(cx - 5, cy + 10);
    ctx.quadraticCurveTo(cx, cy + 14, cx + 5, cy + 10);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(255,130,150,0.4)";
  ctx.beginPath();
  ctx.ellipse(cx - 16, cy + 7, 4, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + 16, cy + 7, 4, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawAngerMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.strokeStyle = "#ff4455";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x - 6, y - 2);
  ctx.quadraticCurveTo(x - 2, y - 6, x - 2, y - 10);
  ctx.moveTo(x + 6, y - 2);
  ctx.quadraticCurveTo(x + 2, y - 6, x + 2, y - 10);
  ctx.moveTo(x - 6, y + 2);
  ctx.quadraticCurveTo(x - 2, y + 6, x - 2, y + 10);
  ctx.moveTo(x + 6, y + 2);
  ctx.quadraticCurveTo(x + 2, y + 6, x + 2, y + 10);
  ctx.stroke();
}

export function drawMona(ctx: CanvasRenderingContext2D, pose: Pose, _t: number, OUT: string): void {
  ctx.fillStyle = "#2a3550";
  ctx.beginPath();
  ctx.moveTo(-34, 44);
  ctx.quadraticCurveTo(-30, 6, 0, 4);
  ctx.quadraticCurveTo(30, 6, 34, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#59d7ff";
  ctx.fillRect(-4, 10, 8, 26);
  ctx.fillStyle = "#41b8e0";
  ctx.beginPath();
  ctx.ellipse(-32, -14, 9, 26, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(32, -14, 9, 26, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffe3d0";
  ctx.beginPath();
  ctx.arc(0, -26, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#59d7ff";
  ctx.beginPath();
  ctx.arc(0, -30, 25, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-24, -32);
  ctx.lineTo(-14, -16);
  ctx.lineTo(-6, -32);
  ctx.lineTo(4, -16);
  ctx.lineTo(12, -32);
  ctx.lineTo(24, -30);
  ctx.lineTo(24, -40);
  ctx.lineTo(-24, -40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#22283a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -34, 26, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.fillStyle = "#22283a";
  ctx.fillRect(-30, -32, 8, 14);
  ctx.fillRect(22, -32, 8, 14);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(26, -20);
  ctx.quadraticCurveTo(18, -8, 8, -8);
  ctx.stroke();
  ctx.fillStyle = "#59d7ff";
  ctx.beginPath();
  ctx.arc(8, -8, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 3;
  drawFace(ctx, 0, -26, pose, OUT, "#2aa966");
  if (pose === "shock") {
    ctx.fillStyle = "#8ad4ff";
    ctx.beginPath();
    ctx.ellipse(20, -40, 3.5, 5, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (pose === "angry") drawAngerMark(ctx, 22, -46);
}

export function drawVolk(ctx: CanvasRenderingContext2D, pose: Pose, t: number, OUT: string): void {
  ctx.fillStyle = "#3a2c22";
  ctx.beginPath();
  ctx.moveTo(-36, 44);
  ctx.quadraticCurveTo(-32, 6, 0, 4);
  ctx.quadraticCurveTo(32, 6, 36, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#cc3344";
  ctx.beginPath();
  ctx.ellipse(0, 6, 22, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, 8);
  ctx.quadraticCurveTo(34 + Math.sin(t * 4) * 6, 20, 30 + Math.sin(t * 4) * 8, 44);
  ctx.lineTo(22, 42);
  ctx.quadraticCurveTo(26, 22, 10, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#f2c9a8";
  ctx.beginPath();
  ctx.arc(0, -26, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#7a4a22";
  ctx.beginPath();
  ctx.moveTo(-25, -30);
  ctx.lineTo(-20, -52);
  ctx.lineTo(-12, -38);
  ctx.lineTo(-6, -56);
  ctx.lineTo(2, -40);
  ctx.lineTo(10, -54);
  ctx.lineTo(16, -38);
  ctx.lineTo(24, -50);
  ctx.lineTo(25, -28);
  ctx.quadraticCurveTo(0, -44, -25, -30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#5a4632";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-24, -38);
  ctx.lineTo(24, -38);
  ctx.stroke();
  ctx.fillStyle = "#cfe3ff";
  ctx.beginPath();
  ctx.arc(-10, -40, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(10, -40, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 3;
  drawFace(ctx, 0, -26, pose, OUT, "#e8a020");
  ctx.strokeStyle = "#b07850";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, -18);
  ctx.lineTo(18, -12);
  ctx.stroke();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 3;
  if (pose === "angry") drawAngerMark(ctx, 22, -48);
  if (pose === "shock") {
    ctx.fillStyle = "#8ad4ff";
    ctx.beginPath();
    ctx.ellipse(-20, -40, 3.5, 5, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawArbiter(ctx: CanvasRenderingContext2D, pose: Pose, t: number, OUT: string): void {
  const bob = Math.sin(t * 3) * 3;
  ctx.translate(0, bob);
  ctx.fillStyle = "#f0f0f4";
  roundRectPath(ctx, -32, -62, 64, 60, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#141418";
  ctx.beginPath();
  ctx.moveTo(-32, -8);
  ctx.lineTo(-20, 0);
  ctx.lineTo(-8, -8);
  ctx.lineTo(4, 0);
  ctx.lineTo(16, -8);
  ctx.lineTo(28, 0);
  ctx.lineTo(32, -6);
  ctx.lineTo(32, -12);
  ctx.lineTo(-32, -12);
  ctx.closePath();
  ctx.fill();
  roundRectPath(ctx, -32, -14, 64, 52, 10);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#f0f0f4";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-30, -10);
  ctx.lineTo(-18, -2);
  ctx.lineTo(-6, -10);
  ctx.lineTo(6, -2);
  ctx.lineTo(18, -10);
  ctx.lineTo(30, -2);
  ctx.stroke();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 3;
  ctx.fillStyle = "#f0f0f4";
  ctx.beginPath();
  ctx.arc(-22, -64, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#141418";
  ctx.beginPath();
  ctx.arc(22, -64, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -62);
  ctx.lineTo(0, -76);
  ctx.stroke();
  ctx.fillStyle = Math.sin(t * 6) > 0 ? "#ff3344" : "#661122";
  ctx.beginPath();
  ctx.arc(0, -79, 4, 0, Math.PI * 2);
  ctx.fill();
  const squint = pose === "grin";
  ctx.fillStyle = "#141418";
  if (squint) {
    ctx.beginPath();
    ctx.arc(-14, -40, 7, Math.PI, 0);
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.lineWidth = 3;
  } else {
    ctx.beginPath();
    ctx.arc(-14, -40, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-16, -42, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ff3344";
  ctx.beginPath();
  ctx.arc(14, -40, squint ? 4 : 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,60,80,0.35)";
  ctx.beginPath();
  ctx.arc(14, -40, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pose === "grin" ? "#ff3344" : "#f0f0f4";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-16, 8);
  ctx.lineTo(-8, 14);
  ctx.lineTo(0, 8);
  ctx.lineTo(8, 14);
  ctx.lineTo(16, 8);
  ctx.stroke();
  if (pose === "shock") {
    ctx.fillStyle = "#8ad4ff";
    ctx.beginPath();
    ctx.ellipse(26, -52, 3.5, 5, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawChar(ctx: CanvasRenderingContext2D, who: string, cx: number, cy: number, s: number, pose: Pose, t: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (pose === "shock") ctx.translate(Math.sin(t * 37) * 2, Math.cos(t * 41) * 2);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  const OUT = "#14141e";
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 3;
  if (who === "mona") drawMona(ctx, pose, t, OUT);
  else if (who === "volk") drawVolk(ctx, pose, t, OUT);
  else drawArbiter(ctx, pose, t, OUT);
  ctx.restore();
}