/**
 * Sakura Gossamer Silk & Luminescent Pearl Dewdrop Scrubber
 * Candidate: Miso (@curator-miso)
 * 
 * Concept: "Sakura Gossamer Silk"
 * Aesthetic: Ultra-aesthetic, cute minimalist liquid ribbon.
 * - Delicate 1.8px primary fluid ribbon with secondary whisper harmonic (1.0px) for a sheer silk gauze texture.
 * - Dreamy pastel luminescence: Warm peach blossom (#fed7aa) -> Sakura blush (#fbcfe8) -> Lavender mist (#e9d5ff).
 * - Organic liquid breathing: Calm 0.24 Hz resting respiratory harmonic modulating wave amplitude & soft aura glow.
 * - Luminescent Pearl Dewdrop playhead: Specular jewel highlight, soft celestial corona, and twin micro-pollen motes orbiting in tilted 3D perspective.
 * - Smooth sinusoidal boundary tapering: strictly vanishes to midY at track start and thumb center.
 */

(function (root) {
  'use strict';

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  /**
   * Main render function for Miso Scrubber
   * @param {CanvasRenderingContext2D} ctx - Target 2D rendering context
   * @param {number} w - Canvas CSS width
   * @param {number} h - Canvas CSS height
   * @param {Object} state - State bag { progress, playing, hover, time, accent }
   */
  function renderMisoScrubber(ctx, w, h, state) {
    if (!ctx || w <= 0 || h <= 0) return;

    state = state || {};
    const progress = clamp(typeof state.progress === 'number' ? state.progress : 0.42, 0, 1);
    const playing = state.playing !== undefined ? !!state.playing : true;
    const hoverVal = typeof state.hover === 'number' ? clamp(state.hover, 0, 1) : (state.hover ? 1 : 0);

    // Convert time to seconds if in milliseconds
    let t = typeof state.time === 'number' ? state.time : 0;
    if (t > 10000) t = t / 1000;

    const midY = h / 2;
    const padX = 5;
    const trackWidth = Math.max(10, w - padX * 2);
    const headX = padX + trackWidth * progress;

    ctx.save();

    // -------------------------------------------------------------
    // 1. UNPLAYED / BACKGROUND RAIL
    // -------------------------------------------------------------
    // Subtle frosted hairline track
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(w - padX, midY);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.stroke();

    // Soft celestial gradient tint trailing ahead of playhead
    if (headX < w - padX - 2) {
      ctx.beginPath();
      ctx.moveTo(headX, midY);
      ctx.lineTo(w - padX, midY);
      ctx.lineWidth = 1.6;
      const unplayedGrad = ctx.createLinearGradient(headX, midY, w - padX, midY);
      unplayedGrad.addColorStop(0, 'rgba(249, 168, 212, 0.22)');
      unplayedGrad.addColorStop(0.35, 'rgba(233, 213, 255, 0.12)');
      unplayedGrad.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
      ctx.strokeStyle = unplayedGrad;
      ctx.stroke();
    }

    const activeSpan = headX - padX;

    // If near zero progress, render resting bead and return
    if (activeSpan < 1.5) {
      drawPearlDewdrop(ctx, headX, midY, hoverVal, playing, t, state.accent);
      ctx.restore();
      return;
    }

    // -------------------------------------------------------------
    // 2. LIQUID HARMONIC DYNAMICS & BREATHING LFO
    // -------------------------------------------------------------
    // Breathing cycle (~0.24 Hz, period ~4.16s)
    const breath = 1.0 + 0.16 * Math.sin(t * 1.51);
    const playWeight = playing ? 1.0 : 0.20; // gentle quiet ripple when paused
    const hoverBoost = 1.0 + hoverVal * 0.15;

    // Amplitude scale capped relative to canvas height
    const maxAmp = Math.min(h * 0.24, 6.2) * breath * playWeight * hoverBoost;

    // Travelling wavenumbers:
    // lambda1 ~ 38px, lambda2 ~ 21px
    const k1 = (2 * Math.PI) / 38;
    const k2 = (2 * Math.PI) / 21;
    const w1 = 3.2; // rad/s forward drift
    const w2 = 1.9; // rad/s counter drift

    // -------------------------------------------------------------
    // 3. COLOR PALETTES & GRADIENTS
    // -------------------------------------------------------------
    // Silk Ribbon Gradient
    const silkGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    if (state.accent && state.accent.startsWith('#')) {
      // Soft pastel infusion of custom accent
      silkGrad.addColorStop(0, '#fde68a'); // soft morning amber
      silkGrad.addColorStop(0.3, state.accent);
      silkGrad.addColorStop(0.7, '#f472b6'); // sakura rose
      silkGrad.addColorStop(1, '#e9d5ff'); // soft lavender
    } else {
      silkGrad.addColorStop(0, 'rgba(254, 215, 170, 0.95)'); // peach blossom
      silkGrad.addColorStop(0.35, 'rgba(249, 168, 212, 0.95)'); // sakura pink
      silkGrad.addColorStop(0.75, 'rgba(233, 213, 255, 0.95)'); // lavender mist
      silkGrad.addColorStop(1, 'rgba(255, 241, 242, 1.0)'); // pearlescent white tip
    }

    // Secondary whisper sheen gradient (sheer gossamer veil)
    const whisperGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    whisperGrad.addColorStop(0, 'rgba(254, 215, 170, 0.15)');
    whisperGrad.addColorStop(0.4, 'rgba(244, 114, 182, 0.28)');
    whisperGrad.addColorStop(0.85, 'rgba(192, 132, 252, 0.25)');
    whisperGrad.addColorStop(1, 'rgba(255, 255, 255, 0.45)');

    // -------------------------------------------------------------
    // 4. SOFT AMBIENT LUMINESCENCE (UNDERGLOW)
    // -------------------------------------------------------------
    // Subtle diffused halo under the flowing silk ribbon
    ctx.save();
    ctx.beginPath();
    const stepSize = Math.max(2, Math.min(4, Math.floor(activeSpan / 40)));
    for (let x = padX; x <= headX; x += stepSize) {
      const u = (x - padX) / activeSpan;
      const env = Math.pow(Math.sin(u * Math.PI), 0.92);
      const wave = Math.sin(k1 * x - w1 * t) + 0.22 * Math.cos(k2 * x + w2 * t);
      const y = midY + env * maxAmp * wave;
      if (x === padX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    // Finish to headX
    const envEnd = Math.pow(Math.sin(1.0 * Math.PI), 0.92);
    ctx.lineTo(headX, midY + envEnd * maxAmp);
    ctx.lineWidth = 6.0;
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.14)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // -------------------------------------------------------------
    // 5. SECONDARY WHISPER HARMONIC (GOSSAMER SILK SHEEN)
    // -------------------------------------------------------------
    // Counter-phase wave with slight offset to evoke translucent silk threads
    ctx.save();
    ctx.beginPath();
    const phaseShift = Math.PI * 0.45;
    for (let x = padX; x <= headX; x += stepSize) {
      const u = (x - padX) / activeSpan;
      const env = Math.pow(Math.sin(u * Math.PI), 0.88);
      // Secondary harmonic slightly faster with phase offset
      const wave2 = Math.sin(k1 * 1.15 * x - (w1 * 0.9) * t + phaseShift) + 
                    0.28 * Math.sin(k2 * x - w2 * t);
      const y = midY + env * (maxAmp * 0.65) * wave2;
      if (x === padX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(headX, midY);
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = whisperGrad;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // -------------------------------------------------------------
    // 6. PRIMARY LIQUID SILK RIBBON
    // -------------------------------------------------------------
    ctx.save();
    ctx.beginPath();
    for (let x = padX; x <= headX; x += stepSize) {
      const u = (x - padX) / activeSpan;
      const env = Math.pow(Math.sin(u * Math.PI), 0.92);
      const wave = Math.sin(k1 * x - w1 * t) + 0.22 * Math.cos(k2 * x + w2 * t);
      const y = midY + env * maxAmp * wave;
      if (x === padX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(headX, midY);
    ctx.lineWidth = 1.8 + hoverVal * 0.2;
    ctx.strokeStyle = silkGrad;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(244, 114, 182, 0.42)';
    ctx.shadowBlur = 4.5;
    ctx.stroke();
    ctx.restore();

    // -------------------------------------------------------------
    // 7. LUMINESCENT PEARL DEWDROP PLAYHEAD
    // -------------------------------------------------------------
    drawPearlDewdrop(ctx, headX, midY, hoverVal, playing, t, state.accent);

    ctx.restore();
  }

  /**
   * Draws the cute minimalist Pearl Dewdrop playhead
   */
  function drawPearlDewdrop(ctx, x, y, hoverVal, playing, t, accent) {
    ctx.save();

    const breath = 1.0 + 0.12 * Math.sin(t * 2.2);
    const rBase = 4.0;
    const rCurrent = (rBase + hoverVal * 1.2) * (playing ? breath : 1.0);

    // 1. Soft Outer Corona (Aura Bloom)
    const haloRadius = (11.5 + hoverVal * 3.5) * breath;
    const halo = ctx.createRadialGradient(x, y, 0, x, y, haloRadius);
    halo.addColorStop(0, 'rgba(251, 207, 232, 0.48)'); // soft pink bloom
    halo.addColorStop(0.45, 'rgba(233, 213, 255, 0.22)'); // lilac corona
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    // 2. Orbiting Twin Fairy Motes (Cute micro-sparkles)
    const moteSpeed = playing ? 2.2 : 0.6;
    for (let i = 0; i < 2; i++) {
      const angle = t * moteSpeed + i * Math.PI;
      // Elliptical 3D orbit around the dewdrop
      const orbitRx = 8.5 + hoverVal * 2.0;
      const orbitRy = 4.0 + hoverVal * 1.0;
      const mx = x + Math.cos(angle) * orbitRx;
      const my = y + Math.sin(angle) * orbitRy;
      
      // Z-depth modulation for perspective
      const z = Math.sin(angle);
      const moteAlpha = clamp(0.35 + 0.55 * ((z + 1) / 2), 0.15, 0.95);
      const moteSize = 0.95 + 0.4 * ((z + 1) / 2);

      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${moteAlpha})`;
      ctx.shadowColor = 'rgba(254, 215, 170, 0.8)';
      ctx.shadowBlur = 3;
      ctx.beginPath();
      ctx.arc(mx, my, moteSize, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Pearlescent Dewdrop Bead Body
    const beadGrad = ctx.createLinearGradient(x - rCurrent, y - rCurrent, x + rCurrent, y + rCurrent);
    beadGrad.addColorStop(0, '#ffffff'); // pure morning dew highlight
    beadGrad.addColorStop(0.5, '#fce7f3'); // soft rose milk
    beadGrad.addColorStop(1, '#e0e7ff'); // opalescent sky tint

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, rCurrent, 0, Math.PI * 2);
    ctx.fillStyle = beadGrad;
    ctx.shadowColor = 'rgba(244, 114, 182, 0.55)';
    ctx.shadowBlur = 6.0;
    ctx.fill();

    // Micro-border for crisp jewelry finish
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.stroke();
    ctx.restore();

    // 4. Specular Curved Reflection (Morning Dew Glint)
    const specOffX = -rCurrent * 0.32;
    const specOffY = -rCurrent * 0.35;
    const specR = rCurrent * 0.35;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + specOffX, y + specOffY, specR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  // Export to window for browser, and globalThis for node/testing
  if (typeof window !== 'undefined') {
    window.renderMisoScrubber = renderMisoScrubber;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.renderMisoScrubber = renderMisoScrubber;
    if (typeof globalThis.window === 'undefined') {
      globalThis.window = globalThis;
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { renderMisoScrubber };
  }
})();
