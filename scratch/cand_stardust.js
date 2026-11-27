/**
 * cand_stardust.js - Celestial Stardust & Orbiting Moons Canvas Audio Scrubber
 * 
 * Features:
 * - Ethereal floating sine wave with undulating harmonics and starry constellation points along the path
 * - Glowing stardust comet playhead with a pearlescent core and gentle pulsation
 * - 3 tiny micro-stars / moonlets orbiting the playhead in 3D elliptical perspective with twinkling opacity & z-depth sorting
 * - Soft cosmic particle trail that drifts backwards as the playhead advances
 * 
 * Export: window.renderStardustScrubber(ctx, w, h, state)
 * State: { progress, playing, hover, time, accent }
 */

(function () {
  'use strict';

  // Helper for deterministic fractional pseudo-randomness
  function fract(x) {
    return x - Math.floor(x);
  }

  // Draw a cute 4-point celestial star / sparkle flare
  function drawStarSparkle(ctx, cx, cy, outerR, innerR, color, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    ctx.quadraticCurveTo(cx, cy, cx + innerR, cy);
    ctx.lineTo(cx + outerR, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy + innerR);
    ctx.lineTo(cx, cy + outerR);
    ctx.quadraticCurveTo(cx, cy, cx - innerR, cy);
    ctx.lineTo(cx - outerR, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy - innerR);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function renderStardustScrubber(ctx, w, h, state) {
    if (!ctx || w < 20 || h < 6) return;

    state = state || {};
    const progress = typeof state.progress === 'number'
      ? Math.max(0, Math.min(1, state.progress))
      : 0.35;
    const isPlaying = state.playing !== false;
    const t = typeof state.time === 'number'
      ? (state.time > 1000 ? state.time * 0.001 : state.time)
      : (typeof performance !== 'undefined' ? performance.now() * 0.001 : 0);
    const accent = state.accent || '#c084fc'; // Default to radiant celestial purple/lilac

    const isHovered = Boolean(state.hover);
    const hoverX = typeof state.hover === 'number' && state.hover > 1 ? state.hover : null;

    const midY = h / 2;
    const splitX = Math.max(6, Math.min(w - 6, progress * w));

    // Wave parameters
    // k1: primary celestial wave, k2: gentle secondary ripple harmonic
    const k1 = 0.209; // lambda ~ 30px
    const k2 = 0.384; // secondary shiver harmonic
    const k3 = 0.618; // micro shimmer

    // Motion phase & amplitude modulation
    const phaseSpeed = isPlaying ? 3.4 : 0.45;
    const wavePhase = t * phaseSpeed;
    const breathLFO = isPlaying ? (1 + 0.22 * Math.sin(t * 2.2)) : 0.3;
    const maxWaveAmp = Math.min(5.0, Math.max(2.5, h * 0.24));
    const waveAmp = (isPlaying ? maxWaveAmp : 0.8) * breathLFO;

    // Helper to compute wave elevation at any x in [0, splitX]
    function getWaveY(x) {
      if (splitX <= 6) return midY;
      const u = Math.max(0, Math.min(1, x / splitX));
      // Smooth boundary envelope: zero at 0, zero at splitX, soft crest in between
      const env = Math.pow(Math.sin(u * Math.PI), 0.82);
      const elevation = env * waveAmp * (
        Math.sin(k1 * x - wavePhase) +
        0.28 * Math.sin(k2 * x + wavePhase * 0.7 + 0.9) +
        0.10 * Math.sin(k3 * x - wavePhase * 1.3)
      );
      return midY + elevation;
    }

    // -------------------------------------------------------------------------
    // 1. UNPLAYED TRACK: Star-chart celestial rail with faint constellation markers
    // -------------------------------------------------------------------------
    if (splitX < w - 4) {
      // Background cosmic track line
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(splitX, midY);
      ctx.lineTo(w - 4, midY);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Faint star-chart nodal markers along unplayed rail
      const starSpacing = 32;
      const startStarX = Math.ceil(splitX / starSpacing) * starSpacing;
      for (let sx = startStarX; sx < w - 8; sx += starSpacing) {
        const starTwinkle = 0.18 + 0.12 * Math.sin(t * 1.8 + sx * 0.1);
        ctx.fillStyle = `rgba(255, 255, 255, ${starTwinkle.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, midY, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hover preview target highlight if cursor is ahead of playhead
      if (hoverX !== null && hoverX > splitX) {
        const previewEnd = Math.min(w - 4, hoverX);
        ctx.beginPath();
        ctx.moveTo(splitX, midY);
        ctx.lineTo(previewEnd, midY);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // 2. SOFT COSMIC PARTICLE TRAIL (Drifting backwards as playhead advances)
    // -------------------------------------------------------------------------
    if (splitX > 8) {
      ctx.save();
      const numParticles = 22;
      const trailSpan = Math.min(100, splitX - 4);

      for (let i = 0; i < numParticles; i++) {
        // Individual speed and offset seeded deterministically
        const seed = fract(i * 1.6180339887);
        const seed2 = fract(i * 2.7182818284);
        const particleSpeed = isPlaying ? (32 + seed * 28) : 6;
        
        // Distance drifting backwards from the playhead
        const dist = (t * particleSpeed + i * (trailSpan / numParticles)) % trailSpan;
        const px = splitX - dist;
        if (px <= 4) continue;

        const lifeFrac = dist / trailSpan; // 0 at comet head, 1 at tail tip
        const py = getWaveY(px) + Math.sin(t * 3.2 + i * 2.1) * (2.0 + seed * 6.5) * lifeFrac;
        
        // Twinkling alpha that fades with distance
        const fade = Math.pow(1 - lifeFrac, 1.3);
        const twinkle = 0.5 + 0.5 * Math.sin(t * 6.5 + i * 3.3);
        const pAlpha = fade * twinkle * (isPlaying ? 0.85 : 0.4);

        if (pAlpha > 0.02) {
          const pRadius = Math.max(0.6, (1.6 - lifeFrac * 0.9) * (0.8 + 0.4 * seed2));
          // Alternate celestial palette for particles
          const colorChoice = i % 4;
          let pColor = '#ffffff';
          if (colorChoice === 1) pColor = '#a5f3fc'; // Cosmic cyan
          else if (colorChoice === 2) pColor = '#e9d5ff'; // Lavender dust
          else if (colorChoice === 3) pColor = accent;   // Accent rose/purple

          ctx.fillStyle = pColor;
          ctx.globalAlpha = Math.min(1, pAlpha);
          ctx.shadowColor = accent;
          ctx.shadowBlur = 3;
          ctx.beginPath();
          ctx.arc(px, py, pRadius, 0, Math.PI * 2);
          ctx.fill();

          // Occasional micro-sparkle along trail
          if (i % 5 === 0 && lifeFrac < 0.5 && twinkle > 0.75) {
            drawStarSparkle(ctx, px, py, 2.8 * (1 - lifeFrac), 0.7, '#ffffff', pAlpha * 0.9);
          }
        }
      }
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // 3. ETHEREAL FLOATING SINE WAVE WITH UNDULATING HARMONICS
    // -------------------------------------------------------------------------
    if (splitX > 4) {
      // 3A. Secondary soft celestial aura/mist underneath the wave
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(3, midY);
      for (let x = 3; x <= splitX; x += 2) {
        ctx.lineTo(x, getWaveY(x));
      }
      ctx.lineTo(splitX, midY);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.22 * (isPlaying ? breathLFO : 0.35);
      ctx.lineWidth = 5.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // 3B. Main Stardust Wave with Iridescent Celestial Gradient
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(3, midY);
      for (let x = 3; x <= splitX; x += 1) {
        ctx.lineTo(x, getWaveY(x));
      }
      ctx.lineTo(splitX, midY);

      const waveGrad = ctx.createLinearGradient(3, 0, splitX, 0);
      waveGrad.addColorStop(0, 'rgba(165, 243, 252, 0.75)'); // Soft cosmic cyan
      waveGrad.addColorStop(0.35, '#c084fc');                 // Ethereal lilac
      waveGrad.addColorStop(0.75, accent);                   // Celestial accent
      waveGrad.addColorStop(1, '#ffffff');                   // Luminous comet tip

      ctx.strokeStyle = waveGrad;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = accent;
      ctx.shadowBlur = isPlaying ? (6 + 3 * Math.sin(t * 3.0)) : 3;
      ctx.stroke();
      ctx.restore();

      // 3C. Starry Constellation Points along the Wave Path
      ctx.save();
      const nodeSpacing = 26;
      const numNodes = Math.floor((splitX - 10) / nodeSpacing);
      for (let n = 1; n <= numNodes; n++) {
        const nx = 4 + n * nodeSpacing;
        const ny = getWaveY(nx);
        const nodePhase = t * 3.2 + n * 1.5;
        const twinkle = 0.4 + 0.6 * Math.sin(nodePhase);
        
        // Draw tiny diamond constellation star
        const outerR = 2.4 + 0.8 * Math.max(0, Math.sin(nodePhase));
        const innerR = 0.6;
        const starColor = (n % 2 === 0) ? '#ffffff' : '#fef08a'; // Pale starlight gold
        drawStarSparkle(ctx, nx, ny, outerR, innerR, starColor, twinkle * 0.85);

        // Micro center node
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = Math.min(1, twinkle * 0.9);
        ctx.beginPath();
        ctx.arc(nx, ny, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // 4. MICRO-STARS / MOONS IN 3D ELLIPTICAL PERSPECTIVE ORBITS
    // -------------------------------------------------------------------------
    // We compute 3 moons with 3D depth z (-1 to +1).
    // Moons with z < 0 are drawn BEFORE the comet head (behind it).
    // Moons with z >= 0 are drawn AFTER the comet head (in front of it).
    const moons = [
      {
        id: 1,
        name: 'Luna Pearl',
        tilt: -0.32, // inclination in radians (~ -18 deg)
        a: 14.5,     // semi-major axis (px)
        b: 5.0,      // semi-minor axis (px)
        speed: 2.5,  // orbital angular velocity
        phase: 0.0,
        baseR: 1.6,
        color: '#ffffff',
        haloColor: '#a5f3fc',
        twinkleSpeed: 4.8
      },
      {
        id: 2,
        name: 'Rose Nebula Mote',
        tilt: 0.42,  // inclination (~ +24 deg)
        a: 11.0,
        b: 6.2,
        speed: -3.2, // counter-orbiting!
        phase: 2.1,
        baseR: 1.3,
        color: '#fbcfe8',
        haloColor: '#f472b6',
        twinkleSpeed: 5.6
      },
      {
        id: 3,
        name: 'Gold Stardust Spark',
        tilt: -0.10, // nearly horizontal
        a: 17.5,
        b: 3.8,
        speed: 1.8,
        phase: 4.2,
        baseR: 1.1,
        color: '#fef08a',
        haloColor: '#fde047',
        twinkleSpeed: 6.4
      }
    ];

    // Compute 3D positions for all moons
    const computedMoons = moons.map((m, idx) => {
      const theta = t * m.speed + m.phase;
      // Local orbital plane coordinates
      const ex = m.a * Math.cos(theta);
      const ey = m.b * Math.sin(theta);
      const z = Math.sin(theta); // Depth: negative is behind comet, positive is in front

      // Rotate by orbital tilt
      const cosT = Math.cos(m.tilt);
      const sinT = Math.sin(m.tilt);
      const dx = ex * cosT - ey * sinT;
      const dy = ex * sinT + ey * cosT;

      const x = splitX + dx;
      const y = midY + dy;

      // Twinkling opacity and 3D depth perspective scaling
      const depthScale = 1.0 + 0.35 * z; // Larger in front, smaller in back
      const depthAlpha = 0.45 + 0.45 * ((z + 1) * 0.5);
      const twinkle = 0.7 + 0.3 * Math.sin(t * m.twinkleSpeed + idx);
      const alpha = Math.min(1, Math.max(0.1, depthAlpha * twinkle));

      return {
        ...m,
        x,
        y,
        z,
        r: Math.max(0.7, m.baseR * depthScale),
        alpha
      };
    });

    function drawMoon(m) {
      ctx.save();
      // Soft micro-halo
      ctx.shadowColor = m.haloColor;
      ctx.shadowBlur = 4;
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();

      // Delicate 4-point cross twinkle if in front & twinkling
      if (m.z > 0.2 && m.alpha > 0.65) {
        drawStarSparkle(ctx, m.x, m.y, m.r * 2.4, m.r * 0.5, '#ffffff', m.alpha * 0.85);
      }
      ctx.restore();
    }

    // 4A. Draw moons that are BEHIND the comet (z < 0)
    computedMoons.filter(m => m.z < 0).forEach(drawMoon);

    // -------------------------------------------------------------------------
    // 5. GLOWING STARDUST COMET PLAYHEAD WITH PEARLESCENT CORE & PULSATION
    // -------------------------------------------------------------------------
    const hoverScale = isHovered ? 1.25 : 1.0;
    const pulseFactor = 1.0 + (isPlaying ? 0.09 * Math.sin(t * 3.5) : 0.03);
    const cometR = 4.8 * hoverScale * pulseFactor;

    // 5A. Broad Ethereal Aura Bloom
    ctx.save();
    const auraR = (13.5 + 2.5 * Math.sin(t * 2.8)) * hoverScale;
    const auraGrad = ctx.createRadialGradient(splitX, midY, 0, splitX, midY, auraR);
    auraGrad.addColorStop(0, '#ffffff');
    auraGrad.addColorStop(0.25, accent);
    auraGrad.addColorStop(0.65, 'rgba(192, 132, 252, 0.18)');
    auraGrad.addColorStop(1, 'transparent');

    ctx.globalAlpha = 0.45 + (isPlaying ? 0.2 * Math.sin(t * 2.8) : 0) + (isHovered ? 0.25 : 0);
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(splitX, midY, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 5B. Pearlescent Comet Core
    ctx.save();
    ctx.beginPath();
    ctx.arc(splitX, midY, cometR, 0, Math.PI * 2);

    // Iridescent pearlescent gradient across the comet core
    const coreGrad = ctx.createLinearGradient(
      splitX - cometR, midY - cometR,
      splitX + cometR, midY + cometR
    );
    coreGrad.addColorStop(0, '#ffffff');           // Pure starlight white
    coreGrad.addColorStop(0.45, '#fed7aa');        // Soft celestial peach / starlight gold
    coreGrad.addColorStop(0.80, '#f472b6');        // Nebula pink
    coreGrad.addColorStop(1, accent);              // Cosmic purple

    ctx.fillStyle = coreGrad;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 7 + (isHovered ? 4 : 0);
    ctx.fill();

    // 5C. Pearlescent Gloss Specular Reflection
    ctx.beginPath();
    ctx.arc(splitX - cometR * 0.32, midY - cometR * 0.32, Math.max(0.8, cometR * 0.25), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.shadowBlur = 0;
    ctx.fill();

    // 5D. Central Comet 4-Point Star Sparkle
    const flareR = cometR * (1.5 + 0.35 * Math.sin(t * 4.0));
    drawStarSparkle(ctx, splitX, midY, flareR, cometR * 0.28, '#ffffff', 0.85);
    ctx.restore();

    // 4B. Draw moons that are IN FRONT of the comet (z >= 0)
    computedMoons.filter(m => m.z >= 0).forEach(drawMoon);
  }

  // Global export (works in browser window, web workers, and node global)
  if (typeof window !== 'undefined') {
    window.renderStardustScrubber = renderStardustScrubber;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.renderStardustScrubber = renderStardustScrubber;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { renderStardustScrubber };
  }
})();

