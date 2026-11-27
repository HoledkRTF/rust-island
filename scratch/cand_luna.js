/**
 * Pastel Moon-Silk & Dewdrop Pearl Scrubber
 * Candidate for the Scrubber Animation Tournament
 *
 * Theme: "Pastel Moon-Silk & Dewdrop Pearl"
 * Aesthetic: Pure cute minimalism — delicate lines, soft pastel luminescence,
 *            intertwined gossamer silk threads, and a lustrous floating pearl dewdrop.
 *
 * Features:
 * - Whispering Gossamer Silk Threads: Dual intertwined flowing lines (1.8px primary,
 *   1.0px secondary echo) with organic breathing harmonics and soft opalescent gradient.
 * - Ethereal Translucent Silk Veil: A gossamer pastel gradient wash softly cradling the wave.
 * - Pearlescent Dewdrop Playhead: Spherical 3D mother-of-pearl rendering with multi-layered
 *   diffuse corona bloom, glass reflection crescent, and tiny crystalline specular micro-glint.
 * - Celestial Floating Micro-Motes: Two tiny weightless stardust dew-motes orbiting in
 *   tilted elliptical perspective with gentle alpha breathing.
 * - Wake Ripple Physics: Subtle, tender liquid displacement trailing right behind the dewdrop.
 * - Serene Resting State: When paused, ripples settle into a calm horizontal breathing thread
 *   with peaceful, slow luminosity pulse.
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
   * Helper: Linear interpolation
   */
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  /**
   * Helper: Parse CSS color or hex to rgba
   */
  function hexOrRgbToRgba(color, alpha) {
    if (!color) return `rgba(255, 209, 220, ${alpha})`;
    if (color.startsWith('#')) {
      let c = color.substring(1);
      if (c.length === 3) c = c.split('').map(ch => ch + ch).join('');
      const r = parseInt(c.substring(0, 2), 16) || 255;
      const g = parseInt(c.substring(2, 4), 16) || 209;
      const b = parseInt(c.substring(4, 6), 16) || 220;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    if (color.startsWith('rgb')) {
      const match = color.match(/\(([^)]+)\)/);
      if (match) {
        const parts = match[1].split(',').map(s => parseFloat(s.trim()));
        return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`;
      }
    }
    return color;
  }

  /**
   * Main render function for Luna's Scrubber
   * @param {CanvasRenderingContext2D} ctx - Canvas 2D context
   * @param {number} w - Display width in CSS pixels
   * @param {number} h - Display height in CSS pixels
   * @param {Object} state - Scrubber state
   *   @param {number} [state.progress=0.35] - Audio progress (0.0 to 1.0)
   *   @param {boolean} [state.playing=true] - Playback status
   *   @param {boolean|number} [state.hover=false] - Hover status or intensity (0 to 1)
   *   @param {number} [state.time=0] - Animation time (seconds or milliseconds)
   *   @param {string} [state.accent='#ffd1dc'] - Base accent color fallback
   */
  function renderLunaScrubber(ctx, w, h, state) {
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
    const padX = 6;
    const trackWidth = w - padX * 2;
    const headX = padX + trackWidth * progress;

    // Organic breathing rate (~0.25 Hz)
    const breath = 1.0 + 0.14 * Math.sin(t * 1.6);
    const motionWeight = playing ? 1.0 : 0.22;
    const hoverBoost = 1.0 + hoverVal * 0.25;

    // -----------------------------------------------------------------
    // 1. UNPLAYED BACKGROUND RAIL (Minimalist Frosted Glass Track)
    // -----------------------------------------------------------------
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(w - padX, midY);
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.stroke();

    // Subtle moonlit unplayed shimmer line (ultra-delicate 1.4px)
    if (headX < w - padX - 1) {
      ctx.beginPath();
      ctx.moveTo(Math.max(padX, headX), midY);
      ctx.lineTo(w - padX, midY);
      ctx.lineWidth = 1.5;
      const unplayedGrad = ctx.createLinearGradient(headX, midY, w - padX, midY);
      unplayedGrad.addColorStop(0, 'rgba(224, 212, 253, 0.26)'); // soft moonlit lavender
      unplayedGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.12)');
      unplayedGrad.addColorStop(1, 'rgba(255, 255, 255, 0.06)');
      ctx.strokeStyle = unplayedGrad;
      ctx.stroke();
    }

    // If progress is zero or negligible, draw resting pearl dewdrop and return
    const activeSpan = headX - padX;
    if (activeSpan < 1) {
      drawPearlDewdrop(ctx, headX, midY, hoverVal, playing, t, state.accent);
      ctx.restore();
      return;
    }

    // -----------------------------------------------------------------
    // 2. MATHEMATICAL SILK THREAD HARMONICS
    // -----------------------------------------------------------------
    // Delicate, controlled amplitude (never clunky, strictly 1.5 - 4.5px)
    const baseAmp = Math.min(h * 0.20, 5.0) * breath * motionWeight * hoverBoost;
    const k1 = 0.052; // primary spatial frequency
    const k2 = 0.115; // secondary harmonic frequency
    const speed1 = t * 2.8;
    const speed2 = t * -1.9;

    // Compute silk thread points along the active trajectory
    const step = 2.0;
    const numPoints = Math.max(2, Math.ceil(activeSpan / step));
    const pointsPrimary = new Array(numPoints + 1);
    const pointsEcho = new Array(numPoints + 1);

    for (let i = 0; i <= numPoints; i++) {
      const x = Math.min(headX, padX + i * step);
      const u = (x - padX) / activeSpan; // 0.0 to 1.0

      // Smooth sinusoidal envelope clamping edges seamlessly to 0
      const envelope = Math.pow(Math.sin(Math.PI * u), 0.92);

      // Primary silk wave
      const w1 = Math.sin(x * k1 - speed1);
      const w2 = Math.sin(x * k2 + speed2);
      const wavePrimary = (w1 * 0.72 + w2 * 0.28) * baseAmp * envelope;

      // Local wake ripple behind the playhead (tender liquid disturbance)
      const distFromHead = (headX - x);
      let wake = 0;
      if (distFromHead < 24 && distFromHead > 0) {
        const wakeFade = Math.cos((distFromHead / 24) * (Math.PI / 2));
        wake = Math.sin(distFromHead * 0.38 - t * 4.5) * 1.6 * wakeFade * motionWeight;
      }

      const yPrimary = midY + wavePrimary + wake;

      // Secondary whispering echo wave (slightly shifted phase and inverted secondary harmonic)
      const echoShift = Math.sin(x * (k1 * 0.85) - speed1 * 0.9) * 0.65;
      const waveEcho = (echoShift * 0.8 + Math.cos(x * k2 + speed2 * 1.2) * 0.2) * (baseAmp * 0.62) * envelope;
      const yEcho = midY + waveEcho;

      pointsPrimary[i] = { x, y: yPrimary };
      pointsEcho[i] = { x, y: yEcho };
    }

    // -----------------------------------------------------------------
    // 3. ETHEREAL TRANSLUCENT SILK VEIL (Soft Mesh Fill)
    // -----------------------------------------------------------------
    // Delicate translucent gradient between primary wave and baseline midY
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pointsPrimary[0].x, midY);
    for (let i = 0; i <= numPoints; i++) {
      ctx.lineTo(pointsPrimary[i].x, pointsPrimary[i].y);
    }
    ctx.lineTo(pointsPrimary[numPoints].x, midY);
    ctx.closePath();

    const veilGrad = ctx.createLinearGradient(padX, midY - 6, headX, midY + 6);
    veilGrad.addColorStop(0, 'rgba(255, 209, 220, 0.04)'); // blush pink
    veilGrad.addColorStop(0.4, 'rgba(224, 212, 253, 0.09)'); // soft lavender
    veilGrad.addColorStop(0.8, 'rgba(167, 243, 208, 0.08)'); // seafoam opal
    veilGrad.addColorStop(1.0, 'rgba(255, 240, 245, 0.13)'); // pearlescent crest
    ctx.fillStyle = veilGrad;
    ctx.fill();
    ctx.restore();

    // -----------------------------------------------------------------
    // 4. SECONDARY GOSSAMER ECHO THREAD (Whispering 1.0px Line)
    // -----------------------------------------------------------------
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pointsEcho[0].x, pointsEcho[0].y);
    for (let i = 1; i <= numPoints; i++) {
      ctx.lineTo(pointsEcho[i].x, pointsEcho[i].y);
    }
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const echoGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    echoGrad.addColorStop(0, 'rgba(224, 212, 253, 0.20)');
    echoGrad.addColorStop(0.5, 'rgba(167, 243, 208, 0.45)');
    echoGrad.addColorStop(1, 'rgba(255, 209, 220, 0.35)');
    ctx.strokeStyle = echoGrad;
    ctx.stroke();
    ctx.restore();

    // -----------------------------------------------------------------
    // 5. PRIMARY MOON-SILK THREAD (Crisp, Ultra-Aesthetic 1.8px Line)
    // -----------------------------------------------------------------
    ctx.save();
    // Ambient soft glow bloom behind the silk line
    ctx.shadowColor = 'rgba(224, 212, 253, 0.55)';
    ctx.shadowBlur = hoverVal > 0 ? 8 : 4.5;

    ctx.beginPath();
    ctx.moveTo(pointsPrimary[0].x, pointsPrimary[0].y);
    for (let i = 1; i <= numPoints; i++) {
      ctx.lineTo(pointsPrimary[i].x, pointsPrimary[i].y);
    }
    ctx.lineWidth = 1.85;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Opalescent silk gradient shifting along track
    const silkGrad = ctx.createLinearGradient(padX, midY, headX, midY);
    silkGrad.addColorStop(0.0, 'rgba(255, 206, 222, 0.85)'); // rosewater peach
    silkGrad.addColorStop(0.35, 'rgba(216, 204, 255, 0.95)'); // celestial lavender
    silkGrad.addColorStop(0.75, 'rgba(180, 245, 235, 0.95)'); // luminous seafoam opal
    silkGrad.addColorStop(1.0, 'rgba(255, 245, 250, 0.98)'); // iridescent pearl crest
    ctx.strokeStyle = silkGrad;
    ctx.stroke();

    // Delicate glassy crest highlight along the top spine
    ctx.shadowBlur = 0;
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.stroke();
    ctx.restore();

    // -----------------------------------------------------------------
    // 6. PEARLESCENT DEWDROP PLAYHEAD
    // -----------------------------------------------------------------
    const lastPt = pointsPrimary[numPoints] || { x: headX, y: midY };
    drawPearlDewdrop(ctx, lastPt.x, lastPt.y, hoverVal, playing, t, state.accent);

    ctx.restore();
  }

  /**
   * Render the cute minimalist Pearlescent Dewdrop
   */
  function drawPearlDewdrop(ctx, x, y, hover, playing, t, accentColor) {
    ctx.save();

    // Floating vertical harmonic oscillation (gentle floating pearl)
    const floatOffset = Math.sin(t * 2.2) * (playing ? 0.75 : 0.35);
    const drawY = y + floatOffset;

    // Radius sizing: refined, cute & minimalist (4.4px resting, 5.8px hover)
    const baseR = lerp(4.4, 5.8, hover);
    const pulse = 1.0 + 0.05 * Math.sin(t * 3.0);
    const r = baseR * pulse;

    // -------------------------------------------------------------
    // Layer 1: Ethereal Pastel Corona Aura (Soft Outer Bloom)
    // -------------------------------------------------------------
    const auraR = r * (hover > 0 ? 3.8 : 3.0);
    const auraGrad = ctx.createRadialGradient(x, drawY, r * 0.4, x, drawY, auraR);
    auraGrad.addColorStop(0, 'rgba(224, 212, 253, 0.38)'); // moonlit lavender
    auraGrad.addColorStop(0.5, 'rgba(255, 209, 220, 0.18)'); // soft rose blush
    auraGrad.addColorStop(1, 'rgba(167, 243, 208, 0.0)');
    ctx.beginPath();
    ctx.arc(x, drawY, auraR, 0, Math.PI * 2);
    ctx.fillStyle = auraGrad;
    ctx.fill();

    // -------------------------------------------------------------
    // Layer 2: Mother-of-Pearl Core Bead (True 3D Spherical Volume)
    // -------------------------------------------------------------
    // Offset light source for realistic glossy sphere (top-left)
    const lightX = x - r * 0.32;
    const lightY = drawY - r * 0.32;

    const pearlGrad = ctx.createRadialGradient(lightX, lightY, r * 0.1, x, drawY, r);
    pearlGrad.addColorStop(0.0, '#ffffff'); // pure specular white crest
    pearlGrad.addColorStop(0.25, '#fff0f5'); // warm pearl sheen
    pearlGrad.addColorStop(0.65, '#e9dff7'); // delicate lavender body
    pearlGrad.addColorStop(1.0, '#d1c2ea'); // shaded soft lilac rim

    ctx.save();
    ctx.shadowColor = 'rgba(216, 204, 255, 0.6)';
    ctx.shadowBlur = hover > 0 ? 7 : 4;
    ctx.beginPath();
    ctx.arc(x, drawY, r, 0, Math.PI * 2);
    ctx.fillStyle = pearlGrad;
    ctx.fill();
    ctx.restore();

    // -------------------------------------------------------------
    // Layer 3: Glassy Bottom Crescent Reflection (Translucent Glow)
    // -------------------------------------------------------------
    ctx.beginPath();
    ctx.arc(x, drawY + r * 0.18, r * 0.82, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.stroke();

    // -------------------------------------------------------------
    // Layer 4: Specular Micro-Glint (Tiny Crystalline White Reflection)
    // -------------------------------------------------------------
    const specR = Math.max(0.85, r * 0.22);
    ctx.beginPath();
    ctx.arc(lightX, lightY, specR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 3;
    ctx.fill();

    // Extra micro sparkle pinpoint on hover
    if (hover > 0.1) {
      const pingAlpha = hover * (0.6 + 0.4 * Math.sin(t * 6.0));
      ctx.beginPath();
      ctx.arc(lightX + 0.4, lightY - 0.4, 0.6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${pingAlpha})`;
      ctx.fill();
    }

    // -------------------------------------------------------------
    // Layer 5: Weightless Orbiting Dew-Motes (Celestial Micro-Satellites)
    // -------------------------------------------------------------
    // Two tiny floating stardust particles orbiting softly in tilted 3D
    const moteSpeed = t * (playing ? 2.0 : 0.8) + hover * 0.5;
    const orbitDistX = r + 4.8 + 1.0 * Math.sin(t * 2.5);
    const orbitDistY = orbitDistX * 0.55; // 3D oblique perspective

    for (let i = 0; i < 2; i++) {
      const angle = moteSpeed + i * Math.PI;
      const mx = x + Math.cos(angle) * orbitDistX;
      const my = drawY + Math.sin(angle) * orbitDistY;
      const alpha = 0.45 + 0.45 * Math.sin(t * 3.2 + i * 2.2);

      ctx.beginPath();
      ctx.arc(mx, my, i === 0 ? 0.95 : 0.8, 0, Math.PI * 2);
      ctx.fillStyle = i === 0
        ? `rgba(180, 245, 235, ${alpha})` // mint opal mote
        : `rgba(255, 206, 222, ${alpha})`; // rose quartz mote
      ctx.fill();
    }

    ctx.restore();
  }

  // Export to window for browser, and globalThis for node/testing
  if (typeof window !== 'undefined') {
    window.renderLunaScrubber = renderLunaScrubber;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.renderLunaScrubber = renderLunaScrubber;
    if (typeof globalThis.window === 'undefined') {
      globalThis.window = globalThis;
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { renderLunaScrubber };
  }
})();
