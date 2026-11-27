/**
 * Hydrangea Silk Wave & Floating Opal Dewdrop Scrubber
 * Candidate: Curator Kai
 *
 * Theme: "Hydrangea Silk & Opal Dewdrop"
 * Aesthetic: Ultra-clean, cute minimalist liquid silk harmonic scrubber.
 *
 * Visual & Mathematical Architecture:
 * 1. Dual-Filament Silk Waves:
 *    - Two interwoven gossamer silk lines (1.8px primary, 1.1px secondary harmonic)
 *    - Mathematically anchored via smooth sinusoidal boundary envelope E(u) = sin(π·u)^0.92
 *      ensuring flawless convergence at track start (0) and playhead (progress).
 *    - Iridescent pastel flowing gradient: Sakura Blush (#fbcfe8) -> Hydrangea Periwinkle (#c4b5fd) -> Opal Mint (#a7f3d0).
 *    - Gossamer sheer wash fill between the two filaments with organic breathing amplitude (0.22 Hz).
 * 2. Unplayed Track:
 *    - Minimalist frosted glass hairline (1.5px, 8% white) with faint lavender anticipation glow.
 * 3. Floating Opal Dewdrop Playhead:
 *    - Minimalist delicate bead (4.2px base radius, 5.4px hover), no cartoon clunkiness.
 *    - Serene weightless levitation harmonic (±1.1px vertical breathing float).
 *    - 3-tier pastel corona bloom (outer aura mist, inner pearlescent refraction, crisp specular micro-dot).
 *    - 3 microscopic trailing mist droplets floating along the silk ribbon wake.
 */

(function () {
  'use strict';

  /**
   * Helper: clamp value between min and max
   */
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  /**
   * Render function for Curator Kai's Scrubber
   * @param {CanvasRenderingContext2D} ctx - Canvas 2D context
   * @param {number} w - Canvas display width in CSS pixels
   * @param {number} h - Canvas display height in CSS pixels
   * @param {Object} state - Scrubber state
   *   @param {number} [state.progress=0] - Audio progress (0.0 to 1.0)
   *   @param {boolean} [state.playing=true] - Playback status
   *   @param {boolean|number} [state.hover=false] - Hover status or hover intensity (0 to 1)
   *   @param {number} [state.time=0] - Animation time (seconds or milliseconds)
   *   @param {string} [state.accent] - Optional accent color fallback
   */
  function renderKaiScrubber(ctx, w, h, state) {
    if (!ctx || w <= 0 || h <= 0) return;

    state = state || {};
    const progress = clamp(typeof state.progress === 'number' ? state.progress : 0.35, 0, 1);
    const playing = state.playing !== undefined ? !!state.playing : true;
    const hoverVal = typeof state.hover === 'number' ? clamp(state.hover, 0, 1) : (state.hover ? 1 : 0);

    // Normalize time to seconds
    let t = typeof state.time === 'number' ? state.time : 0;
    if (t > 10000) t = t / 1000;

    ctx.save();

    const midY = h / 2;
    const padX = 4;
    const trackWidth = w - padX * 2;
    const headX = padX + trackWidth * progress;

    // -------------------------------------------------------------
    // 1. UNPLAYED / BACKGROUND FROSTED TRACK
    // -------------------------------------------------------------
    // Translucent glass hairline track
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(w - padX, midY);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.stroke();

    // Soft lavender anticipation aura along remaining unplayed rail
    if (headX < w - padX - 1) {
      ctx.beginPath();
      ctx.moveTo(Math.max(padX, headX), midY);
      ctx.lineTo(w - padX, midY);
      ctx.lineWidth = 1.6;
      const unplayedGrad = ctx.createLinearGradient(headX, midY, w - padX, midY);
      unplayedGrad.addColorStop(0, 'rgba(196, 181, 253, 0.22)');
      unplayedGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.10)');
      unplayedGrad.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
      ctx.strokeStyle = unplayedGrad;
      ctx.stroke();
    }

    // Playhead floating harmonic offset
    const floatSpeed = playing ? 2.2 : 1.1;
    const floatAmp = playing ? 1.1 : 0.4;
    const headFloatY = midY + Math.sin(t * floatSpeed) * floatAmp;

    // Early exit if progress is near zero
    const activeSpan = headX - padX;
    if (activeSpan < 1) {
      drawOpalDewdrop(ctx, headX, headFloatY, hoverVal, playing, t, state.accent);
      ctx.restore();
      return;
    }

    // -------------------------------------------------------------
    // 2. LIQUID SILK HARMONIC WAVE PARAMETERS
    // -------------------------------------------------------------
    // Organic liquid breathing LFO (0.25 Hz)
    const breath = 1.0 + 0.14 * Math.sin(t * 1.55);
    const playWeight = playing ? 1.0 : 0.22; // serene restful ripple when paused

    // Delicate wave amplitudes (kept minimalist & subtle: 1.5 - 5.5px max)
    const maxAmp1 = Math.min(h * 0.22, 5.5) * breath * playWeight;
    const maxAmp2 = maxAmp1 * 0.68;

    // Silk wavenumbers & phase velocities
    const k1 = 0.042;
    const k2 = 0.084;
    const speed1 = 2.1;
    const speed2 = 1.4;

    // -------------------------------------------------------------
    // 3. SAMPLE DUAL-FILAMENT HARMONIC PATHS
    // -------------------------------------------------------------
    const step = 2; // high precision sampling
    const count = Math.ceil(activeSpan / step) + 1;
    const wave1 = new Array(count);
    const wave2 = new Array(count);

    for (let i = 0; i < count; i++) {
      const curX = Math.min(headX, padX + i * step);
      const u = (curX - padX) / activeSpan; // normalized 0..1

      // Sinusoidal boundary envelope: anchors perfectly at 0 and headX
      const envelope = Math.sin(Math.PI * u);
      const shapedEnv = Math.pow(envelope, 0.92);

      // Primary silk filament calculation
      const phase1 = k1 * curX - t * speed1;
      const phase1Sub = k2 * curX + t * speed2 + 1.2;
      const y1 = midY + shapedEnv * maxAmp1 * (Math.sin(phase1) + 0.28 * Math.sin(phase1Sub));

      // Secondary whisper filament (weaving out of phase)
      const phase2 = k1 * curX - t * speed1 - 0.95;
      const phase2Sub = k2 * curX + t * speed2 - 0.4;
      const y2 = midY + shapedEnv * maxAmp2 * (Math.sin(phase2) + 0.35 * Math.sin(phase2Sub));

      wave1[i] = { x: curX, y: y1 };
      wave2[i] = { x: curX, y: y2 };
    }

    // -------------------------------------------------------------
    // 4. PALETTE GRADIENTS (HYDRANGEA PASTEL)
    // -------------------------------------------------------------
    // Soft flowing linear gradient across the active track
    const silkGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    silkGrad.addColorStop(0, '#fbcfe8'); // sakura pink
    silkGrad.addColorStop(0.48, '#c4b5fd'); // hydrangea lavender
    silkGrad.addColorStop(1, '#a7f3d0'); // celestial mint opal

    // Sheer watercolor body wash gradient
    const washGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    washGrad.addColorStop(0, 'rgba(251, 207, 232, 0.14)');
    washGrad.addColorStop(0.5, 'rgba(196, 181, 253, 0.18)');
    washGrad.addColorStop(1, 'rgba(167, 243, 208, 0.22)');

    // -------------------------------------------------------------
    // 5. RENDER LAYER 1: AMBIENT VEIL UNDERGLOW
    // -------------------------------------------------------------
    ctx.save();
    ctx.shadowBlur = 10 + hoverVal * 4;
    ctx.shadowColor = 'rgba(196, 181, 253, 0.45)';
    ctx.beginPath();
    ctx.moveTo(wave1[0].x, wave1[0].y);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(wave1[i].x, wave1[i].y);
    }
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.28)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();

    // -------------------------------------------------------------
    // 6. RENDER LAYER 2: GOSSAMER SILK MESH WASH
    // -------------------------------------------------------------
    if (count > 2 && (maxAmp1 > 0.4 || maxAmp2 > 0.4)) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(wave1[0].x, wave1[0].y);
      for (let i = 1; i < count; i++) {
        ctx.lineTo(wave1[i].x, wave1[i].y);
      }
      for (let i = count - 1; i >= 0; i--) {
        ctx.lineTo(wave2[i].x, wave2[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = washGrad;
      ctx.fill();
      ctx.restore();
    }

    // -------------------------------------------------------------
    // 7. RENDER LAYER 3: SECONDARY WHISPER FILAMENT
    // -------------------------------------------------------------
    ctx.beginPath();
    ctx.moveTo(wave2[0].x, wave2[0].y);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(wave2[i].x, wave2[i].y);
    }
    const whisperGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    whisperGrad.addColorStop(0, 'rgba(253, 230, 243, 0.35)');
    whisperGrad.addColorStop(0.5, 'rgba(233, 226, 255, 0.45)');
    whisperGrad.addColorStop(1, 'rgba(187, 247, 208, 0.55)');
    ctx.strokeStyle = whisperGrad;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.stroke();

    // -------------------------------------------------------------
    // 8. RENDER LAYER 4: PRIMARY SILK FILAMENT CREST
    // -------------------------------------------------------------
    ctx.beginPath();
    ctx.moveTo(wave1[0].x, wave1[0].y);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(wave1[i].x, wave1[i].y);
    }
    ctx.strokeStyle = silkGrad;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // -------------------------------------------------------------
    // 9. RENDER LAYER 5: TRAILING MICRO-MIST DROPLETS
    // -------------------------------------------------------------
    // 3 microscopic droplets condensing lazily behind the dewdrop playhead
    if (activeSpan > 25) {
      const dropOffsets = [7, 16, 26];
      for (let d = 0; d < dropOffsets.length; d++) {
        const off = dropOffsets[d];
        const dx = headX - off;
        const u = (dx - padX) / activeSpan;
        if (u > 0.05 && u < 0.98) {
          const env = Math.pow(Math.sin(Math.PI * u), 0.92);
          const dy = midY + env * maxAmp1 * Math.sin(k1 * dx - t * speed1);
          const dropFloatY = dy + Math.sin(t * 3.0 + d * 1.8) * 0.8;
          const dropR = 0.85 + (2 - d) * 0.15;
          const dropAlpha = (0.45 - d * 0.12) * (playing ? 1.0 : 0.5);

          ctx.beginPath();
          ctx.arc(dx, dropFloatY, dropR, 0, Math.PI * 2);
          ctx.fillStyle = d === 1
            ? `rgba(196, 181, 253, ${dropAlpha})`
            : `rgba(167, 243, 208, ${dropAlpha})`;
          ctx.fill();
        }
      }
    }

    // -------------------------------------------------------------
    // 10. RENDER FLOATING OPAL DEWDROP PLAYHEAD
    // -------------------------------------------------------------
    drawOpalDewdrop(ctx, headX, headFloatY, hoverVal, playing, t, state.accent);

    ctx.restore();
  }

  /**
   * Render the minimalist glowing Opal Dewdrop playhead
   */
  function drawOpalDewdrop(ctx, x, y, hoverVal, playing, t, accent) {
    ctx.save();

    // Organic breath pulse
    const pulseSpeed = playing ? 2.4 : 1.2;
    const pulse = Math.sin(t * pulseSpeed);
    const breatheR = 0.35 * pulse;

    // Minimalist scale: delicate, non-chunky (4.2px base -> 5.4px on hover)
    const baseR = 4.2 + hoverVal * 1.2 + breatheR;
    const bloomR = 14.0 + hoverVal * 4.0 + pulse * 1.5;

    // Layer A: Outer Ethereal Dewdrop Corona Bloom
    const haloGrad = ctx.createRadialGradient(x, y, 0, x, y, bloomR);
    haloGrad.addColorStop(0, 'rgba(196, 181, 253, 0.38)');
    haloGrad.addColorStop(0.4, 'rgba(251, 207, 232, 0.18)');
    haloGrad.addColorStop(0.75, 'rgba(167, 243, 208, 0.08)');
    haloGrad.addColorStop(1, 'rgba(167, 243, 208, 0)');

    ctx.beginPath();
    ctx.arc(x, y, bloomR, 0, Math.PI * 2);
    ctx.fillStyle = haloGrad;
    ctx.fill();

    // Layer B: Translucent Mid-Aura Ring
    const ringR = baseR + 2.2;
    const ringGrad = ctx.createRadialGradient(x, y, baseR * 0.5, x, y, ringR);
    ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0.40)');
    ringGrad.addColorStop(0.6, 'rgba(167, 243, 208, 0.28)');
    ringGrad.addColorStop(1, 'rgba(196, 181, 253, 0)');

    ctx.beginPath();
    ctx.arc(x, y, ringR, 0, Math.PI * 2);
    ctx.fillStyle = ringGrad;
    ctx.fill();

    // Layer C: Pearlescent Opal Dewdrop Core Body
    // Off-center spherical refraction gradient
    const lightOffsetX = x - baseR * 0.35;
    const lightOffsetY = y - baseR * 0.35;

    const beadGrad = ctx.createRadialGradient(
      lightOffsetX,
      lightOffsetY,
      0.3,
      x,
      y,
      baseR
    );
    beadGrad.addColorStop(0, '#ffffff'); // pure specular crest
    beadGrad.addColorStop(0.25, '#fdf4f9'); // soft pearl blush
    beadGrad.addColorStop(0.62, '#c4b5fd'); // luminous hydrangea periwinkle
    beadGrad.addColorStop(1, '#6ee7b7'); // crisp opal celadon rim

    // Subtle gentle droplet squash when playing
    const squash = playing ? 0.04 * Math.sin(t * 3.2) : 0;
    const rx = baseR * (1 + squash);
    const ry = baseR * (1 - squash);

    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = beadGrad;
    ctx.fill();

    // Crisp micro-rim for pristine glass definition
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.stroke();

    // Layer D: Pure Specular Reflection Pinprick
    const specR = Math.max(0.9, baseR * 0.25);
    ctx.beginPath();
    ctx.arc(lightOffsetX, lightOffsetY, specR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowBlur = 3;
    ctx.shadowColor = '#ffffff';
    ctx.fill();

    ctx.restore();
  }

  // Export to window for browser, and globalThis / module for node/testing
  if (typeof window !== 'undefined') {
    window.renderKaiScrubber = renderKaiScrubber;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.renderKaiScrubber = renderKaiScrubber;
    if (typeof globalThis.window === 'undefined') {
      globalThis.window = globalThis;
    }
  }
  if (typeof exports !== 'undefined') {
    exports.renderKaiScrubber = renderKaiScrubber;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = renderKaiScrubber;
    module.exports.renderKaiScrubber = renderKaiScrubber;
  }
})();
