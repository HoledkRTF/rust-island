/**
 * Pastel Aurora Borealis Liquid Ribbon Scrubber
 * Candidate for the Scrubber Animation Tournament
 *
 * Theme: "Pastel Aurora Borealis Liquid Ribbon"
 * Aesthetic: Dreamy, silky, ultra-aesthetic canvas audio scrubber
 *
 * Features:
 * - Dual-frequency liquid fluid wave with iridescent flowing pastel gradient
 *   (blush pink #ffb3d9 -> soft lavender #c4b5fd -> celestial mint cyan #6ee7b7).
 * - Silky layered ribbon sheen (interlocking secondary harmonic wave forming a translucent 3D flowing ribbon mesh).
 * - Ethereal ambient northern lights glow underneath the ribbon.
 * - Glowing liquid dewdrop playhead with multi-layered aura bloom, specular glass highlight,
 *   organic breathing pulse, and hover expansion.
 * - Perfectly seamless boundary tapering to midY at track edges via smooth sinusoidal envelope.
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
   * Render function for the Aurora Scrubber
   * @param {CanvasRenderingContext2D} ctx - Canvas 2D context
   * @param {number} w - Canvas display width in CSS pixels
   * @param {number} h - Canvas display height in CSS pixels
   * @param {Object} state - Scrubber state
   *   @param {number} [state.progress=0] - Audio progress (0.0 to 1.0)
   *   @param {boolean} [state.playing=true] - Playback status
   *   @param {boolean|number} [state.hover=false] - Hover status or hover intensity (0 to 1)
   *   @param {number} [state.time=0] - Animation time (seconds or milliseconds)
   *   @param {string} [state.accent='#f3a6be'] - Base accent color fallback
   */
  function renderAuroraScrubber(ctx, w, h, state) {
    if (!ctx || w <= 0 || h <= 0) return;

    state = state || {};
    const progress = clamp(typeof state.progress === 'number' ? state.progress : 0.35, 0, 1);
    const playing = state.playing !== undefined ? !!state.playing : true;
    const hoverVal = typeof state.hover === 'number' ? clamp(state.hover, 0, 1) : (state.hover ? 1 : 0);

    // Normalize time to seconds
    let t = typeof state.time === 'number' ? state.time : 0;
    if (t > 10000) t = t / 1000; // auto-convert ms timestamps

    ctx.save();

    const midY = h / 2;
    const padX = 4;
    const trackWidth = w - padX * 2;
    const headX = padX + trackWidth * progress;

    // -------------------------------------------------------------
    // 1. UNPLAYED / BACKGROUND TRACK
    // -------------------------------------------------------------
    // Dreamy translucent frosted track with rounded caps
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(w - padX, midY);
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.stroke();

    // Soft celestial ambient glow along the unplayed track
    if (headX < w - padX - 1) {
      ctx.beginPath();
      ctx.moveTo(Math.max(padX, headX), midY);
      ctx.lineTo(w - padX, midY);
      ctx.lineWidth = 2.0;
      const unplayedGrad = ctx.createLinearGradient(headX, midY, w - padX, midY);
      unplayedGrad.addColorStop(0, 'rgba(196, 181, 253, 0.28)'); // soft lavender tint near head
      unplayedGrad.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
      ctx.strokeStyle = unplayedGrad;
      ctx.stroke();
    }

    // If progress is near zero, draw the resting playhead dot and return
    const activeSpan = headX - padX;
    if (activeSpan < 1) {
      drawDewdrop(ctx, headX, midY, hoverVal, playing, t);
      ctx.restore();
      return;
    }

    // -------------------------------------------------------------
    // 2. DUAL-FREQUENCY WAVE PARAMETERS & DYNAMICS
    // -------------------------------------------------------------
    // Breathing LFO (~0.28 Hz) gives organic life to the liquid ribbon
    const breath = 1.0 + 0.18 * Math.sin(t * 1.75);
    const playWeight = playing ? 1.0 : 0.22; // subtle silky resting ripple when paused

    // Primary wave amplitude
    const maxAmp1 = Math.min(h * 0.28, 7.5) * breath * playWeight;
    // Secondary echo harmonic amplitude (slightly smaller, creates depth ribbon)
    const maxAmp2 = maxAmp1 * 0.72;

    // Frequencies and wave numbers (smooth aesthetic undulating ribbon)
    const k1 = 0.048; // primary wavenumber
    const k2 = 0.092; // secondary harmonic wavenumber
    const speed1 = 2.4; // forward wave speed
    const speed2 = 1.6; // counter drift

    // -------------------------------------------------------------
    // 3. COMPUTE POINTS FOR BOTH WAVES WITH BOUNDARY TAPERING
    // -------------------------------------------------------------
    const step = 2; // high-fidelity sampling
    const count = Math.ceil(activeSpan / step) + 1;
    const wave1 = new Array(count);
    const wave2 = new Array(count);

    for (let i = 0; i < count; i++) {
      const curX = Math.min(headX, padX + i * step);
      const u = (curX - padX) / activeSpan; // 0 to 1

      // Seamless sinusoidal boundary taper envelope E(u)
      // Smoothly forces both crests to midY at x = padX and x = headX
      const envelope = Math.sin(Math.PI * u);
      const shapedEnv = Math.pow(envelope, 0.88);

      // Primary wave calculation
      const phase1 = k1 * curX - t * speed1;
      const phase1Sub = k2 * curX + t * speed2 + 0.9;
      const y1 = midY + shapedEnv * maxAmp1 * (Math.sin(phase1) + 0.32 * Math.sin(phase1Sub));

      // Secondary echo wave (phase shifted & harmonic nuance for 3D silk ribbon depth)
      const phase2 = k1 * curX - t * speed1 - 0.78;
      const phase2Sub = k2 * curX + t * speed2 - 0.65;
      const y2 = midY + shapedEnv * maxAmp2 * (Math.sin(phase2) + 0.38 * Math.sin(phase2Sub));

      wave1[i] = { x: curX, y: y1 };
      wave2[i] = { x: curX, y: y2 };
    }

    // -------------------------------------------------------------
    // 4. IRIDESCENT PASTEL GRADIENTS
    // -------------------------------------------------------------
    // Dynamic color stops drifting smoothly with time (Blush Pink -> Lavender -> Mint Cyan)
    const colorCycle = (t * 0.08) % 1.0;
    const ribbonGrad = ctx.createLinearGradient(padX, midY - 10, headX, midY + 10);

    // Ethereal pastel palette
    ribbonGrad.addColorStop(0, 'rgba(255, 179, 217, 0.42)'); // blush pink
    ribbonGrad.addColorStop(clamp(0.35 + 0.15 * Math.sin(t * 0.9), 0.1, 0.9), 'rgba(196, 181, 253, 0.46)'); // lavender
    ribbonGrad.addColorStop(1, 'rgba(110, 231, 183, 0.52)'); // mint cyan

    // -------------------------------------------------------------
    // 5. RENDER LAYER 1: AMBIENT AURORA VEIL / GLOW
    // -------------------------------------------------------------
    ctx.save();
    ctx.shadowBlur = 14;
    ctx.shadowColor = 'rgba(196, 181, 253, 0.55)';
    ctx.beginPath();
    ctx.moveTo(wave1[0].x, wave1[0].y);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(wave1[i].x, wave1[i].y);
    }
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.35)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();

    // -------------------------------------------------------------
    // 6. RENDER LAYER 2: SILKY LAYERED RIBBON BODY (MESH FILL)
    // -------------------------------------------------------------
    // Filling the polygon between Wave 1 and Wave 2 creates the authentic
    // undulating 3D liquid silk ribbon effect.
    if (count > 2 && (maxAmp1 > 0.5 || maxAmp2 > 0.5)) {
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
      ctx.fillStyle = ribbonGrad;
      ctx.fill();
      ctx.restore();
    }

    // -------------------------------------------------------------
    // 7. RENDER LAYER 3: SECONDARY HARMONIC SHEEN LINE
    // -------------------------------------------------------------
    ctx.beginPath();
    ctx.moveTo(wave2[0].x, wave2[0].y);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(wave2[i].x, wave2[i].y);
    }
    const sheenGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    sheenGrad.addColorStop(0, 'rgba(255, 214, 236, 0.38)');
    sheenGrad.addColorStop(0.5, 'rgba(224, 215, 255, 0.48)');
    sheenGrad.addColorStop(1, 'rgba(167, 243, 208, 0.58)');
    ctx.strokeStyle = sheenGrad;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // -------------------------------------------------------------
    // 8. RENDER LAYER 4: PRIMARY CREST HIGHLIGHT STROKE
    // -------------------------------------------------------------
    ctx.beginPath();
    ctx.moveTo(wave1[0].x, wave1[0].y);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(wave1[i].x, wave1[i].y);
    }
    const crestGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    crestGrad.addColorStop(0, '#fbcfe8'); // glowing soft blush
    crestGrad.addColorStop(0.48, '#c4b5fd'); // vibrant pastel lavender
    crestGrad.addColorStop(1, '#6ee7b7'); // radiant mint cyan
    ctx.strokeStyle = crestGrad;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // -------------------------------------------------------------
    // 9. RENDER LIQUID DEWDROP PLAYHEAD
    // -------------------------------------------------------------
    drawDewdrop(ctx, headX, midY, hoverVal, playing, t);

    ctx.restore();
  }

  /**
   * Render the glowing liquid dewdrop playhead with multi-layered aura bloom,
   * specular highlights, and organic breathing pulses.
   */
  function drawDewdrop(ctx, x, y, hoverVal, playing, t) {
    ctx.save();

    // Dynamic pulse frequency and amplitude
    const pulseSpeed = playing ? 2.8 : 1.2;
    const pulse = Math.sin(t * pulseSpeed);
    const breatheRadius = 0.5 * pulse;

    // Base radius scales up gently on hover
    const baseR = 5.2 + hoverVal * 2.2 + breatheRadius;
    const bloomRadius = 18 + hoverVal * 6 + pulse * 2.0;

    // Layer A: Outer Ethereal Aurora Bloom Halo
    const haloGrad = ctx.createRadialGradient(x, y, 0, x, y, bloomRadius);
    haloGrad.addColorStop(0, 'rgba(196, 181, 253, 0.42)');
    haloGrad.addColorStop(0.45, 'rgba(110, 231, 183, 0.22)');
    haloGrad.addColorStop(0.8, 'rgba(255, 179, 217, 0.09)');
    haloGrad.addColorStop(1, 'rgba(255, 179, 217, 0)');

    ctx.beginPath();
    ctx.arc(x, y, bloomRadius, 0, Math.PI * 2);
    ctx.fillStyle = haloGrad;
    ctx.fill();

    // Layer B: Mid Aura Corona Ring
    const midRingR = baseR + 2.8;
    const ringGrad = ctx.createRadialGradient(x, y, baseR * 0.6, x, y, midRingR);
    ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    ringGrad.addColorStop(0.6, 'rgba(167, 243, 208, 0.35)');
    ringGrad.addColorStop(1, 'rgba(196, 181, 253, 0)');

    ctx.beginPath();
    ctx.arc(x, y, midRingR, 0, Math.PI * 2);
    ctx.fillStyle = ringGrad;
    ctx.fill();

    // Layer C: Pearlescent Liquid Dewdrop Core Body
    // Offset radial gradient for authentic 3D spherical refraction
    const lightOffsetX = x - baseR * 0.32;
    const lightOffsetY = y - baseR * 0.32;

    const beadGrad = ctx.createRadialGradient(
      lightOffsetX,
      lightOffsetY,
      0.5,
      x,
      y,
      baseR
    );
    beadGrad.addColorStop(0, '#ffffff'); // pure refraction highlight
    beadGrad.addColorStop(0.28, '#fdf2f8'); // iridescent blush white
    beadGrad.addColorStop(0.65, '#c4b5fd'); // luminous lavender
    beadGrad.addColorStop(1, '#5eead4'); // crisp mint rim

    // Subtle liquid squash-and-stretch when playing
    const squash = playing ? 0.06 * Math.sin(t * 3.6) : 0;
    const rx = baseR * (1 + squash);
    const ry = baseR * (1 - squash);

    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = beadGrad;
    ctx.fill();

    // Crisp iridescent perimeter rim
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.stroke();

    // Layer D: Specular Micro-droplet Reflection Highlight
    const specR = Math.max(1.1, baseR * 0.26);
    ctx.beginPath();
    ctx.arc(lightOffsetX, lightOffsetY, specR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowBlur = 4;
    ctx.shadowColor = '#ffffff';
    ctx.fill();

    // Layer E: Delicate Floating Aurora Micro-Motes (orbiting luminescence)
    const moteAngles = [t * 1.8, t * 1.8 + (Math.PI * 2) / 3, t * 1.8 + (Math.PI * 4) / 3];
    const moteDist = baseR + 5.5 + 1.5 * Math.sin(t * 2.2);

    for (let i = 0; i < 3; i++) {
      const angle = moteAngles[i];
      const mx = x + Math.cos(angle) * moteDist;
      const my = y + Math.sin(angle) * (moteDist * 0.65); // 3D oblique tilt
      const moteOpacity = 0.35 + 0.35 * Math.sin(t * 2.5 + i * 2.0);

      ctx.beginPath();
      ctx.arc(mx, my, 0.95, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0
        ? `rgba(167, 243, 208, ${moteOpacity})`
        : `rgba(244, 114, 182, ${moteOpacity})`;
      ctx.fill();
    }

    ctx.restore();
  }

  // Export to window for browser, and globalThis for node/testing
  if (typeof window !== 'undefined') {
    window.renderAuroraScrubber = renderAuroraScrubber;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.renderAuroraScrubber = renderAuroraScrubber;
    if (typeof globalThis.window === 'undefined') {
      globalThis.window = globalThis;
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { renderAuroraScrubber };
  }
})();
