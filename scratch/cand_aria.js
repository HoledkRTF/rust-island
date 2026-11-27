/**
 * Pastel Opal Gossamer & Luminous Moon-Pearl Scrubber
 * Candidate for the Scrubber Animation Tournament
 * Creator: Curator Aria
 *
 * Theme: "Opalescent Silk Gossamer & Luminous Moon-Pearl"
 * Aesthetic: Pure cute minimalism, silky pastel luminescence, delicate 1.8px filament
 * lines, harmonic liquid breathing, and a floating glass-dewdrop pearl playhead.
 *
 * Mathematical & Visual Architecture:
 * - Dual-filament gossamer ribbon: primary traveling wave and secondary counter-phase echo
 *   coupled through a smooth sinusoidal boundary envelope E(u) = sin(pi * u)^0.85
 * - Translucent opalescent pastel veil fill (peach blossom -> rose quartz -> lilac -> celestial aqua)
 * - Luminous Moon-Pearl Playhead: multi-layered radial corona, nacre luster gradient,
 *   specular catchlight glint, and buoyant water-tension micro-float.
 * - Whisper Pearl Motes: tiny minimalist trailing luminescence drifting behind the pearl.
 */

(function () {
  'use strict';

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  /**
   * Main render function for Aria's Scrubber
   * @param {CanvasRenderingContext2D} ctx - 2D rendering context
   * @param {number} w - Canvas CSS width
   * @param {number} h - Canvas CSS height
   * @param {Object} state - Scrubber state { progress, playing, hover, time, accent }
   */
  function renderAriaScrubber(ctx, w, h, state) {
    if (!ctx || w <= 0 || h <= 0) return;

    state = state || {};
    const progress = clamp(typeof state.progress === 'number' ? state.progress : 0.38, 0, 1);
    const playing = state.playing !== undefined ? !!state.playing : true;
    const hoverVal = typeof state.hover === 'number' ? clamp(state.hover, 0, 1) : (state.hover ? 1 : 0);

    // Normalize time to seconds
    let t = typeof state.time === 'number' ? state.time : 0;
    if (t > 10000) t = t / 1000;

    ctx.save();

    const midY = h / 2;
    const padX = 8;
    const trackWidth = w - padX * 2;
    const headX = padX + trackWidth * progress;

    // -------------------------------------------------------------
    // 1. UNPLAYED / FROSTED RAIL
    // -------------------------------------------------------------
    // Hairline minimalist guide rail (1.6px) with frosted glass tone
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(w - padX, midY);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.stroke();

    // Subtle ambient forward sheen along unplayed portion
    if (headX < w - padX - 1) {
      ctx.beginPath();
      ctx.moveTo(headX, midY);
      ctx.lineTo(w - padX, midY);
      ctx.lineWidth = 1.4;
      const unplayedGrad = ctx.createLinearGradient(headX, midY, w - padX, midY);
      unplayedGrad.addColorStop(0, 'rgba(224, 231, 255, 0.22)');
      unplayedGrad.addColorStop(0.3, 'rgba(243, 232, 255, 0.12)');
      unplayedGrad.addColorStop(1, 'rgba(255, 255, 255, 0.03)');
      ctx.strokeStyle = unplayedGrad;
      ctx.stroke();
    }

    // -------------------------------------------------------------
    // 2. PLAYED TRACK: OPALESCENT SILK GOSSAMER
    // -------------------------------------------------------------
    const activeSpan = headX - padX;

    if (activeSpan >= 1.0) {
      // Harmonic breathing LFO (~0.25 Hz)
      const breath = 1.0 + 0.14 * Math.sin(t * 1.6);
      const motionScale = playing ? 1.0 : 0.22;
      const hoverScale = 1.0 + 0.18 * hoverVal;

      // Amplitudes kept strictly delicate & cute (never chunky)
      const maxAmp1 = Math.min(h * 0.22, 5.2) * breath * motionScale * hoverScale;
      const maxAmp2 = Math.min(h * 0.18, 4.0) * (1.0 + 0.12 * Math.cos(t * 1.9)) * motionScale * hoverScale;

      const stepPx = 2.0;
      const pointCount = Math.max(10, Math.ceil(activeSpan / stepPx));
      const wave1 = [];
      const wave2 = [];

      for (let i = 0; i <= pointCount; i++) {
        const x = padX + (activeSpan * i) / pointCount;
        const u = i / pointCount; // normalized 0 -> 1

        // Smooth sinusoidal boundary envelope: zero at start & playhead
        // Using exponent 0.82 to create an elegant, full-bodied yet tapered ribbon curve
        const env = Math.pow(Math.sin(Math.PI * u), 0.82);

        // Spatial frequencies
        const k1 = 0.052;
        const k2 = 0.078;
        const speed1 = t * 2.4;
        const speed2 = t * 1.85;

        // Primary silk harmonic
        const dy1 = (Math.sin(x * k1 - speed1) * 0.75 + Math.cos(x * 0.026 + speed1 * 0.6) * 0.25) * maxAmp1 * env;

        // Secondary counter-phase gossamer harmonic (weaves over and under)
        const dy2 = (Math.sin(x * k2 + speed2 + Math.PI * 0.85) * 0.65 + Math.sin(x * 0.04 - speed2 * 0.8) * 0.35) * maxAmp2 * env;

        wave1.push({ x, y: midY + dy1 });
        wave2.push({ x, y: midY + dy2 });
      }

      // Layer A: Translucent Opalescent Silk Veil (polygon between wave1 & wave2)
      ctx.beginPath();
      ctx.moveTo(wave1[0].x, wave1[0].y);
      for (let i = 1; i < wave1.length; i++) {
        ctx.lineTo(wave1[i].x, wave1[i].y);
      }
      for (let i = wave2.length - 1; i >= 0; i--) {
        ctx.lineTo(wave2[i].x, wave2[i].y);
      }
      ctx.closePath();

      const veilGrad = ctx.createLinearGradient(padX, midY, headX, midY);
      veilGrad.addColorStop(0.0, 'rgba(254, 215, 170, 0.08)'); // Soft Peach Blossom
      veilGrad.addColorStop(0.35, 'rgba(244, 114, 182, 0.13)'); // Rose Quartz
      veilGrad.addColorStop(0.72, 'rgba(192, 132, 252, 0.15)'); // Fairy Lilac
      veilGrad.addColorStop(1.0, 'rgba(165, 243, 252, 0.18)'); // Celestial Aqua
      ctx.fillStyle = veilGrad;
      ctx.fill();

      // Layer B: Subtle Ambient Glow Under-Ribbon
      ctx.beginPath();
      ctx.moveTo(wave1[0].x, wave1[0].y);
      for (let i = 1; i < wave1.length; i++) {
        ctx.lineTo(wave1[i].x, wave1[i].y);
      }
      ctx.lineWidth = 3.6;
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.15)';
      ctx.stroke();

      // Layer C: Secondary Counter-Filament (Gossamer Echo)
      ctx.beginPath();
      ctx.moveTo(wave2[0].x, wave2[0].y);
      for (let i = 1; i < wave2.length; i++) {
        ctx.lineTo(wave2[i].x, wave2[i].y);
      }
      ctx.lineWidth = 1.2;
      const echoGrad = ctx.createLinearGradient(padX, midY, headX, midY);
      echoGrad.addColorStop(0.0, 'rgba(253, 186, 116, 0.35)');
      echoGrad.addColorStop(0.5, 'rgba(216, 180, 254, 0.45)');
      echoGrad.addColorStop(1.0, 'rgba(125, 211, 252, 0.50)');
      ctx.strokeStyle = echoGrad;
      ctx.stroke();

      // Layer D: Primary Silk Line (Crisp, delicate 1.8px)
      ctx.beginPath();
      ctx.moveTo(wave1[0].x, wave1[0].y);
      for (let i = 1; i < wave1.length; i++) {
        ctx.lineTo(wave1[i].x, wave1[i].y);
      }
      ctx.lineWidth = 1.8;
      const mainGrad = ctx.createLinearGradient(padX, midY, headX, midY);
      mainGrad.addColorStop(0.0, '#fbcfe8'); // Pastel Pink
      mainGrad.addColorStop(0.32, '#f472b6'); // Radiant Peony
      mainGrad.addColorStop(0.68, '#c084fc'); // Sweet Lilac
      mainGrad.addColorStop(1.0, '#67e8f9'); // Pastel Aqua Luminescence
      ctx.strokeStyle = mainGrad;
      ctx.shadowBlur = 5;
      ctx.shadowColor = 'rgba(244, 114, 182, 0.45)';
      ctx.stroke();
      ctx.shadowBlur = 0; // reset
    }

    // -------------------------------------------------------------
    // 3. LUMINOUS MOON-PEARL PLAYHEAD
    // -------------------------------------------------------------
    drawMoonPearl(ctx, headX, midY, hoverVal, playing, t);

    ctx.restore();
  }

  /**
   * Render the cute minimalist Moon-Pearl playhead & dewdrop motes
   */
  function drawMoonPearl(ctx, cx, cy, hoverVal, playing, t) {
    ctx.save();

    // Buoyant water-tension micro-float (~0.7px gentle floating)
    const floatY = cy + (playing ? Math.sin(t * 2.8) * 0.7 : Math.sin(t * 1.2) * 0.3);

    // Layer 1: Whispering pearl dewdrops trailing slightly behind
    const moteCount = 3;
    for (let i = 1; i <= moteCount; i++) {
      const moteX = cx - (i * 7.5 + Math.sin(t * 2.2 + i * 1.4) * 2.2);
      const moteY = cy + Math.sin(t * 2.6 + i * 1.9) * 2.4;
      const moteR = Math.max(0.6, 1.15 - i * 0.22);
      const moteAlpha = (0.42 / i) * (playing ? 1.0 : 0.3) * (0.8 + 0.2 * Math.sin(t * 3.0 + i));

      ctx.beginPath();
      ctx.arc(moteX, moteY, moteR, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0
        ? `rgba(165, 243, 252, ${moteAlpha})`
        : `rgba(244, 114, 182, ${moteAlpha})`;
      ctx.shadowBlur = 3;
      ctx.shadowColor = 'rgba(192, 132, 252, 0.5)';
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Layer 2: Ethereal Corona Bloom (Soft Luminescent Halo)
    const bloomR = 12.0 + 3.5 * hoverVal + 0.8 * Math.sin(t * 2.4);
    const auraGrad = ctx.createRadialGradient(cx, floatY, 0, cx, floatY, bloomR);
    auraGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.45)');
    auraGrad.addColorStop(0.35, 'rgba(244, 114, 182, 0.22)');
    auraGrad.addColorStop(0.70, 'rgba(192, 132, 252, 0.12)');
    auraGrad.addColorStop(1.0, 'rgba(165, 243, 252, 0.0)');

    ctx.beginPath();
    ctx.arc(cx, floatY, bloomR, 0, Math.PI * 2);
    ctx.fillStyle = auraGrad;
    ctx.fill();

    // Layer 3: Delicate Halo Ring
    const ringR = 5.6 + 0.9 * hoverVal;
    ctx.beginPath();
    ctx.arc(cx, floatY, ringR, 0, Math.PI * 2);
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.stroke();

    // Layer 4: Pearl Core (Nacre Luster)
    const coreR = 4.0 + 0.8 * hoverVal;
    const lightX = cx - 1.2;
    const lightY = floatY - 1.2;
    const pearlGrad = ctx.createRadialGradient(lightX, lightY, 0.4, cx, floatY, coreR);
    pearlGrad.addColorStop(0.0, '#ffffff'); // pure luster specular
    pearlGrad.addColorStop(0.38, '#fdf2f8'); // blush nacre
    pearlGrad.addColorStop(0.75, '#e0e7ff'); // periwinkle silk tone
    pearlGrad.addColorStop(1.0, '#c7d2fe'); // delicate shaded edge

    ctx.beginPath();
    ctx.arc(cx, floatY, coreR, 0, Math.PI * 2);
    ctx.fillStyle = pearlGrad;
    ctx.shadowBlur = 6;
    ctx.shadowColor = 'rgba(244, 114, 182, 0.4)';
    ctx.fill();
    ctx.shadowBlur = 0;

    // Crisp micro-rim
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.stroke();

    // Layer 5: Specular Glass Water Catchlight (Kawaii Sparkle)
    const specR = 1.0;
    ctx.beginPath();
    ctx.arc(lightX, lightY, specR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowBlur = 3;
    ctx.shadowColor = '#ffffff';
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  // Export to window for browser, and globalThis / module for node & harnesses
  if (typeof window !== 'undefined') {
    window.renderAriaScrubber = renderAriaScrubber;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.renderAriaScrubber = renderAriaScrubber;
    if (typeof globalThis.window === 'undefined') {
      globalThis.window = globalThis;
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { renderAriaScrubber };
  }
})();
