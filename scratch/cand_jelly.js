/**
 * Boba Jelly Spring & Bubble Trail - Scrubber Animation
 * Candidate for the Scrubber Animation Tournament
 *
 * Theme: "Boba Jelly Spring & Bubble Trail"
 * Features:
 *   - Elastic squiggly cord with physical spring tension, candy gloss highlight & organic bounce
 *   - Cute squash-and-stretch Boba Jelly playhead with kawaii facial expressions (blinks, smiles, winks)
 *   - Inertial jiggle & tilt physics that dynamically respond to seeking and scrubbing
 *   - Effervescent floating bubble motes with micro-sparkle pop physics & fizzy upward drift
 *   - Seamless transition into a sleeping, breathing flat jelly pudding with floating "z"s when paused
 */

(function () {
  const root = typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this);

  // Persistent physics & animation state across frames
  const jellyState = {
    lastTime: null,
    currentX: null,
    targetX: null,
    velX: 0,
    springJiggle: 0,
    springVel: 0,
    playWeight: 0,     // 0 = paused/asleep, 1 = fully active
    hoverWeight: 0,    // smooth hover ease
    breathPhase: 0,
    blinkTimer: 2.5,
    isBlinking: false,
    sleepZTimer: 0,
    sleepZs: [],
    bubbles: [],
    lastSpawnX: 0,
    lastSpawnTime: 0
  };

  /**
   * Helper: Parse hex or CSS color into { r, g, b }
   */
  function hexToRgb(color, fallback) {
    if (!color || typeof color !== 'string') return fallback;
    color = color.trim();
    if (color.startsWith('#')) {
      let c = color.substring(1);
      if (c.length === 3) c = c.split('').map(ch => ch + ch).join('');
      const num = parseInt(c, 16);
      if (!isNaN(num) && c.length === 6) {
        return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
      }
    }
    return fallback;
  }

  /**
   * Main Render Entrypoint
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} w - canvas width
   * @param {number} h - canvas height
   * @param {Object} state - { progress, playing, hover, time, accent }
   */
  function renderJellyScrubber(ctx, w, h, state) {
    if (!ctx || w <= 0 || h <= 0) return;

    state = state || {};
    const progress = Math.max(0, Math.min(1, typeof state.progress === 'number' ? state.progress : 0));
    const isPlaying = Boolean(state.playing);
    const isHovered = Boolean(state.hover);
    const nowSec = typeof state.time === 'number' ? state.time : (performance.now() / 1000);
    const accentRgb = hexToRgb(state.accent, { r: 255, g: 110, b: 160 }); // cute strawberry pink default

    // Frame delta time calculation (clamped to prevent erratic jumps on lag)
    let dt = 0.016;
    if (jellyState.lastTime !== null) {
      dt = Math.max(0.001, Math.min(0.06, nowSec - jellyState.lastTime));
    }
    jellyState.lastTime = nowSec;

    const midY = h / 2;
    const paddingX = Math.max(8, Math.min(18, w * 0.04));
    const trackWidth = w - paddingX * 2;
    const trackStartX = paddingX;
    const trackEndX = w - paddingX;

    const targetHeadX = trackStartX + progress * trackWidth;
    if (jellyState.currentX === null) {
      jellyState.currentX = targetHeadX;
      jellyState.targetX = targetHeadX;
    }

    // Spring tension towards target progress
    const dx = targetHeadX - jellyState.currentX;
    jellyState.velX += dx * 28.0 * dt;
    jellyState.velX *= Math.pow(0.82, dt * 60); // friction damping
    jellyState.currentX += jellyState.velX * dt;

    // Trigger dynamic jelly wobble when moving
    if (Math.abs(jellyState.velX) > 2.0) {
      jellyState.springVel += (jellyState.velX * 0.02) * dt * 45;
    }
    // Damped harmonic oscillator for jelly jiggle
    const springK = 38.0;
    const springDamp = 6.8;
    const springAcc = -springK * jellyState.springJiggle - springDamp * jellyState.springVel;
    jellyState.springVel += springAcc * dt;
    jellyState.springJiggle += jellyState.springVel * dt;

    // Smooth state transitions
    const targetPlayWeight = isPlaying ? 1.0 : 0.0;
    jellyState.playWeight += (targetPlayWeight - jellyState.playWeight) * (isPlaying ? 0.12 : 0.06);

    const targetHoverWeight = isHovered ? 1.0 : 0.0;
    jellyState.hoverWeight += (targetHoverWeight - jellyState.hoverWeight) * 0.18;

    // Breathing phase
    jellyState.breathPhase += dt * (isPlaying ? 2.8 : 1.4);
    const breathLfo = Math.sin(jellyState.breathPhase);

    // Blinking logic
    jellyState.blinkTimer -= dt;
    if (jellyState.blinkTimer <= 0) {
      jellyState.isBlinking = true;
      if (jellyState.blinkTimer < -0.14) {
        jellyState.isBlinking = false;
        jellyState.blinkTimer = 2.5 + Math.random() * 3.5;
      }
    }

    const headX = Math.max(trackStartX, Math.min(trackEndX, jellyState.currentX));

    // ==========================================
    // 1. BACKGROUND UNPLAYED RAIL (Soft Jelly Bed)
    // ==========================================
    const railHeight = Math.max(3.2, Math.min(5.0, h * 0.12));
    ctx.save();
    ctx.lineCap = 'round';

    // Soft blurred outer groove
    ctx.beginPath();
    ctx.moveTo(trackStartX, midY);
    ctx.lineTo(trackEndX, midY);
    ctx.lineWidth = railHeight + 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.stroke();

    // Translucent frosted groove
    ctx.beginPath();
    ctx.moveTo(trackStartX, midY);
    ctx.lineTo(trackEndX, midY);
    ctx.lineWidth = railHeight;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();
    ctx.restore();

    // ==========================================
    // 2. ELASTIC SQUIGGLY CORD (Squishy Spring Cord)
    // ==========================================
    const playedLength = Math.max(0.1, headX - trackStartX);
    if (playedLength > 1) {
      const activePlay = jellyState.playWeight;
      const baseAmp = (3.5 + jellyState.hoverWeight * 1.5) * activePlay;
      // Cord bounce combines traveling harmonic wave + spring tension wobble
      const cordTensionBounce = jellyState.springJiggle * 1.8 * activePlay;

      // Sample curve points along played chord
      const points = [];
      const numSteps = Math.max(12, Math.floor(playedLength / 4));
      const k1 = 0.18;
      const k2 = 0.38;
      const omega1 = nowSec * 4.6;
      const omega2 = nowSec * -3.2;

      for (let i = 0; i <= numSteps; i++) {
        const px = trackStartX + (i / numSteps) * playedLength;
        const norm = (px - trackStartX) / playedLength; // 0 to 1

        // Smooth envelope: 0 at start, smooth hump, cleanly pinning to playhead at 1
        const envelope = Math.sin(Math.PI * Math.pow(norm, 0.85));

        // Dual harmonics + playful physical cord sag/whip
        const wave1 = Math.sin(px * k1 - omega1);
        const wave2 = Math.sin(px * k2 + omega2) * 0.35;
        const cordWhip = Math.sin(norm * Math.PI) * cordTensionBounce;
        const idleBreathe = Math.sin(norm * Math.PI * 2 + jellyState.breathPhase) * (0.8 * activePlay);

        const py = midY + envelope * (baseAmp * (wave1 + wave2) + cordWhip + idleBreathe);
        points.push({ x: px, y: py });
      }

      // 2A. Soft Glow Underlay
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = railHeight + 4.5;
      ctx.strokeStyle = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${0.18 + activePlay * 0.12})`;
      ctx.stroke();

      // 2B. Primary Chewy Jelly Cord (Linear Gradient from Peach to Strawberry)
      const gradCord = ctx.createLinearGradient(trackStartX, midY, headX, midY);
      gradCord.addColorStop(0, `rgba(255, 178, 193, 0.95)`);
      gradCord.addColorStop(0.5, `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.95)`);
      gradCord.addColorStop(1, `rgba(${Math.min(255, accentRgb.r + 25)}, ${accentRgb.g}, ${Math.min(255, accentRgb.b + 35)}, 1)`);

      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.lineWidth = Math.max(3.0, railHeight + 0.2);
      ctx.strokeStyle = gradCord;
      ctx.stroke();

      // 2C. Gummy Specular Ridge Highlight (Shiny candy sheen along top of wave)
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y - 1.1);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y - 1.1);
      }
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.stroke();
      ctx.restore();
    }

    // ==========================================
    // 3. EFFIRVESCENT FLOATING BUBBLE MOTES
    // ==========================================
    // Spawn bubbles behind the playhead when moving or actively breathing
    const spawnSpeedThreshold = 15;
    const shouldSpawnFromSpeed = Math.abs(jellyState.velX) > spawnSpeedThreshold && (nowSec - jellyState.lastSpawnTime > 0.05);
    const shouldSpawnFromPlay = isPlaying && (nowSec - jellyState.lastSpawnTime > (isHovered ? 0.18 : 0.32));

    if ((shouldSpawnFromSpeed || shouldSpawnFromPlay) && headX > trackStartX + 12) {
      jellyState.lastSpawnTime = nowSec;
      const bRad = 1.6 + Math.random() * 2.4;
      jellyState.bubbles.push({
        x: headX - 6 + (Math.random() - 0.5) * 6,
        y: midY + (Math.random() - 0.5) * 6,
        vx: -0.25 * Math.sign(jellyState.velX || 1) - (0.2 + Math.random() * 0.4),
        vy: -(0.5 + Math.random() * 0.8),
        wobbleSpeed: 4.0 + Math.random() * 5.0,
        wobblePhase: Math.random() * Math.PI * 2,
        radius: bRad,
        life: 1.0,
        decay: 0.45 + Math.random() * 0.45,
        popping: false,
        popProgress: 0
      });
    }

    // Update and draw bubbles
    ctx.save();
    for (let i = jellyState.bubbles.length - 1; i >= 0; i--) {
      const b = jellyState.bubbles[i];

      if (!b.popping) {
        b.life -= b.decay * dt;
        b.wobblePhase += b.wobbleSpeed * dt;
        b.x += (b.vx + Math.sin(b.wobblePhase) * 0.45) * dt * 60;
        b.y += b.vy * dt * 60;

        // Trigger gentle pop near end of life or if floated high
        if (b.life <= 0 || b.y < midY - 26) {
          b.popping = true;
          b.popProgress = 0;
        } else {
          // Draw glossy translucent bubble
          const alpha = Math.min(1, b.life * 1.5) * 0.85;
          ctx.save();
          ctx.fillStyle = `rgba(${Math.min(255, accentRgb.r + 40)}, ${Math.min(255, accentRgb.g + 50)}, 255, ${alpha * 0.35})`;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
          ctx.fill();

          // Bubble rim
          ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.75})`;
          ctx.lineWidth = 0.75;
          ctx.stroke();

          // Bubble specular glint
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.9})`;
          ctx.beginPath();
          ctx.arc(b.x - b.radius * 0.35, b.y - b.radius * 0.35, b.radius * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        // Bubble pop animation: tiny expanding sparkle ring
        b.popProgress += dt * 7.0;
        if (b.popProgress >= 1.0) {
          jellyState.bubbles.splice(i, 1);
          continue;
        }
        const popAlpha = (1.0 - b.popProgress) * 0.8;
        const popRad = b.radius * (1.0 + b.popProgress * 1.2);

        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${popAlpha})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(b.x, b.y, popRad, 0, Math.PI * 2);
        ctx.stroke();

        // 3 tiny pop sparkle dots
        for (let sp = 0; sp < 3; sp++) {
          const ang = sp * ((Math.PI * 2) / 3) + b.wobblePhase;
          const dist = popRad + b.popProgress * 3.5;
          const sx = b.x + Math.cos(ang) * dist;
          const sy = b.y + Math.sin(ang) * dist;
          ctx.fillStyle = `rgba(255, 230, 245, ${popAlpha})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    ctx.restore();

    // ==========================================
    // 4. CUTE BOBA JELLY PLAYHEAD (Squash & Stretch)
    // ==========================================
    const baseRadius = Math.max(7.5, Math.min(10.5, h * 0.28));
    const activePulse = 1.0 + (isPlaying ? breathLfo * 0.05 : 0) + (jellyState.hoverWeight * 0.12);

    // Dynamic Squash & Stretch:
    // When dragging/moving horizontally, it stretches along X and squashes Y.
    // When settling or sleeping, it squashes vertically into a relaxed flat pudding!
    const sleepFactor = 1.0 - jellyState.playWeight; // 1 = fully asleep, 0 = awake
    const speedRatio = Math.min(1.0, Math.abs(jellyState.velX) / 80.0);

    // Horizontal stretch from velocity, vertical squash from sleep
    let scaleX = (1.0 + speedRatio * 0.35 + jellyState.springJiggle * 0.22) * (1.0 + sleepFactor * 0.25);
    let scaleY = (1.0 / (1.0 + speedRatio * 0.35) - jellyState.springJiggle * 0.18) * (1.0 - sleepFactor * 0.22);

    // Subtle playful tilt with movement direction
    const tiltAngle = (jellyState.velX * 0.0035 + jellyState.springJiggle * 0.08) * (1.0 - sleepFactor * 0.7);

    // Vertical resting center (slight sink when sleepy)
    const headY = midY + sleepFactor * 1.5;

    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(tiltAngle);
    ctx.scale(scaleX * activePulse, scaleY * activePulse);

    // 4A. Boba Jelly Outer Drop Shadow / Halo
    const haloRadius = baseRadius + 4.5 + jellyState.hoverWeight * 3.0;
    const gradHalo = ctx.createRadialGradient(0, 0, baseRadius * 0.5, 0, 0, haloRadius);
    gradHalo.addColorStop(0, `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${0.35 * jellyState.playWeight + 0.15})`);
    gradHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradHalo;
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    // 4B. Boba Translucent Body (Layered Gelatin Orb)
    const bodyGrad = ctx.createRadialGradient(-baseRadius * 0.3, -baseRadius * 0.35, baseRadius * 0.15, 0, 0, baseRadius);
    if (sleepFactor > 0.6) {
      // Cozy pastel sleeping pudding hue
      bodyGrad.addColorStop(0, '#fff2f6');
      bodyGrad.addColorStop(0.45, `rgb(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b})`);
      bodyGrad.addColorStop(1, `rgb(${Math.max(0, accentRgb.r - 45)}, ${Math.max(0, accentRgb.g - 30)}, ${Math.max(0, accentRgb.b - 10)})`);
    } else {
      // Lively translucent boba jelly orb
      bodyGrad.addColorStop(0, '#ffffff');
      bodyGrad.addColorStop(0.28, `rgb(${Math.min(255, accentRgb.r + 45)}, ${Math.min(255, accentRgb.g + 30)}, ${Math.min(255, accentRgb.b + 35)})`);
      bodyGrad.addColorStop(0.75, `rgb(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b})`);
      bodyGrad.addColorStop(1, `rgb(${Math.max(0, accentRgb.r - 40)}, ${Math.max(0, accentRgb.g - 35)}, ${Math.max(0, accentRgb.b - 15)})`);
    }

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius, 0, Math.PI * 2);
    ctx.fill();

    // Boba Glass Rim Sheen
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.stroke();

    // 4C. Kawaii Facial Expression
    const eyeOffsetX = baseRadius * 0.36;
    const eyeOffsetY = -baseRadius * 0.05 + sleepFactor * 0.8;

    if (sleepFactor > 0.5) {
      // --- SLEEPING FACE ( - ‿ - ) ---
      // Soft blush cheeks
      ctx.fillStyle = 'rgba(255, 120, 150, 0.5)';
      ctx.beginPath();
      ctx.arc(-eyeOffsetX - 1.2, eyeOffsetY + 2.0, 1.8, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX + 1.2, eyeOffsetY + 2.0, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Sleeping closed eye curves
      ctx.strokeStyle = '#4a2530';
      ctx.lineWidth = 1.0;
      ctx.lineCap = 'round';

      // Left eye curved line
      ctx.beginPath();
      ctx.arc(-eyeOffsetX, eyeOffsetY + 0.4, 1.6, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();

      // Right eye curved line
      ctx.beginPath();
      ctx.arc(eyeOffsetX, eyeOffsetY + 0.4, 1.6, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();

      // Peaceful tiny sleeping mouth
      ctx.beginPath();
      ctx.arc(0, eyeOffsetY + 2.2, 1.1, 0.1, Math.PI - 0.1);
      ctx.stroke();

    } else if (jellyState.isBlinking) {
      // --- BLINKING FACE ( > ‿ < ) or ( - ‿ - ) ---
      ctx.strokeStyle = '#4a2530';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(-eyeOffsetX - 1.4, eyeOffsetY);
      ctx.lineTo(-eyeOffsetX + 1.4, eyeOffsetY);
      ctx.moveTo(eyeOffsetX - 1.4, eyeOffsetY);
      ctx.lineTo(eyeOffsetX + 1.4, eyeOffsetY);
      ctx.stroke();

      // Cheerful mouth
      ctx.beginPath();
      ctx.arc(0, eyeOffsetY + 1.8, 1.3, 0.2, Math.PI - 0.2);
      ctx.stroke();

    } else if (isHovered) {
      // --- HAPPY EXCITED FACE ( ^ ‿ ^ ) ---
      // Rosy cheeks
      ctx.fillStyle = 'rgba(255, 110, 150, 0.65)';
      ctx.beginPath();
      ctx.arc(-eyeOffsetX - 1.5, eyeOffsetY + 2.2, 2.0, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX + 1.5, eyeOffsetY + 2.2, 2.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#3d1c26';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';

      // Happy arch eyes
      ctx.beginPath();
      ctx.arc(-eyeOffsetX, eyeOffsetY + 0.6, 1.8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(eyeOffsetX, eyeOffsetY + 0.6, 1.8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // Open happy smile
      ctx.beginPath();
      ctx.arc(0, eyeOffsetY + 1.5, 1.6, 0.1, Math.PI - 0.1);
      ctx.stroke();

    } else {
      // --- AWAKE KAWAII BOBA FACE ( • ‿ • ) ---
      // Cheeks
      ctx.fillStyle = 'rgba(255, 120, 160, 0.45)';
      ctx.beginPath();
      ctx.arc(-eyeOffsetX - 1.4, eyeOffsetY + 2.0, 1.7, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX + 1.4, eyeOffsetY + 2.0, 1.7, 0, Math.PI * 2);
      ctx.fill();

      // Shiny boba bead eyes
      ctx.fillStyle = '#2f141e';
      ctx.beginPath();
      ctx.arc(-eyeOffsetX, eyeOffsetY, 1.25, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX, eyeOffsetY, 1.25, 0, Math.PI * 2);
      ctx.fill();

      // White eye catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-eyeOffsetX - 0.4, eyeOffsetY - 0.4, 0.45, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX - 0.4, eyeOffsetY - 0.4, 0.45, 0, Math.PI * 2);
      ctx.fill();

      // Cute kitten smile (ω)
      ctx.strokeStyle = '#2f141e';
      ctx.lineWidth = 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-0.65, eyeOffsetY + 2.0, 0.85, 0.1, Math.PI - 0.2);
      ctx.arc(0.65, eyeOffsetY + 2.0, 0.85, 0.2, Math.PI - 0.1);
      ctx.stroke();
    }

    // 4D. Boba Top Gloss Highlights (Distinctive gelatin shine spots)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-baseRadius * 0.42, -baseRadius * 0.45, baseRadius * 0.32, baseRadius * 0.16, -Math.PI / 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.arc(-baseRadius * 0.18, -baseRadius * 0.62, baseRadius * 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // ==========================================
    // 5. SLEEPING "Z z z" DRIFTING PARTICLES
    // ==========================================
    if (sleepFactor > 0.4) {
      jellyState.sleepZTimer -= dt;
      if (jellyState.sleepZTimer <= 0) {
        jellyState.sleepZTimer = 1.1 + Math.random() * 0.6;
        jellyState.sleepZs.push({
          x: headX + 4 + Math.random() * 3,
          y: midY - baseRadius - 2,
          size: 7 + Math.random() * 3,
          vx: 0.3 + Math.random() * 0.4,
          vy: -(0.6 + Math.random() * 0.5),
          alpha: 1.0,
          char: Math.random() > 0.5 ? 'z' : 'Z'
        });
      }
    }

    // Render sleeping Zs
    ctx.save();
    ctx.font = 'bold 9px sans-serif';
    ctx.fillStyle = 'rgba(255, 205, 225, 0.8)';
    for (let i = jellyState.sleepZs.length - 1; i >= 0; i--) {
      const z = jellyState.sleepZs[i];
      z.x += z.vx * dt * 50;
      z.y += z.vy * dt * 50;
      z.alpha -= dt * 0.6;
      if (z.alpha <= 0) {
        jellyState.sleepZs.splice(i, 1);
        continue;
      }
      ctx.font = `bold ${Math.round(z.size)}px "Comic Sans MS", "Chalkboard SE", sans-serif`;
      ctx.fillStyle = `rgba(255, 215, 235, ${z.alpha * sleepFactor})`;
      ctx.fillText(z.char, z.x, z.y);
    }
    ctx.restore();
  }

  // Export to global window scope
  root.renderJellyScrubber = renderJellyScrubber;
})();
