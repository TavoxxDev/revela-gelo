(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const fileInput = $('fileInput'), chooseButton = $('chooseButton'), changeButton = $('changePhotoButton');
  const photo = $('photo'), canvas = $('iceLayer'), stage = $('stage'), resetButton = $('resetButton');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const flame = $('flame'), progressText = $('progressText'), progressFill = $('progressFill');
  const progressBar = $('progressBar'), progressCaption = $('progressCaption'), stageBadge = $('stageBadge');
  const completeCard = $('completeCard'), errorMessage = $('errorMessage'), toast = $('toast');
  const MAX_BYTES = 20 * 1024 * 1024, REVEAL_AT = 96;
  let objectUrl = '', bounds = null, painting = false, lastPoint = null, toastTimer = 0;
  let baseAlpha = 255, completed = false, lastSparkAt = 0, lastMeasureAt = 0, lastDropAt = -Infinity;
  let iceVolume = null, iceVolumeUnavailable = false;
  const soundButton = $('soundButton');
  let audioContext = null, audioMaster = null, audioUnavailable = false;
  let lastSoundAt = -Infinity;
  const activeAudioSources = new Set();
  function readSoundPreference() {
    try { return localStorage.getItem('gelo-revela-sound') !== 'off'; }
    catch (_) { return true; }
  }
  let soundEnabled = readSoundPreference();
  function updateSoundButton() {
    soundButton.setAttribute('aria-pressed', String(soundEnabled));
    soundButton.setAttribute('aria-label', soundEnabled ? 'Desativar sons do maçarico' : 'Ativar sons do maçarico');
    soundButton.textContent = soundEnabled ? 'Som ligado' : 'Som desligado';
  }
  function getAudioContext() {
    if (audioUnavailable || document.hidden || !soundEnabled) return null;
    try {
      if (!audioContext) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) { audioUnavailable = true; return null; }
        audioContext = new AudioContextClass();
        audioMaster = audioContext.createGain();
        audioMaster.gain.value = 0;
        audioMaster.connect(audioContext.destination);
      }
      if (audioContext.state === 'suspended') {
        const resumeResult = audioContext.resume();
        if (resumeResult && typeof resumeResult.catch === 'function') resumeResult.catch(() => {});
      }
      return audioContext;
    } catch (_) {
      audioUnavailable = true;
      return null;
    }
  }
  function trackAudioSource(source) {
    activeAudioSources.add(source);
    source.onended = () => activeAudioSources.delete(source);
  }
  function playMeltSound() {
    if (!soundEnabled || document.hidden) return;
    const now = performance.now();
    if (now - lastSoundAt < 165) return;
    const audio = getAudioContext();
    if (!audio || !audioMaster) return;
    lastSoundAt = now;
    try {
      const start = audio.currentTime + .008;
      audioMaster.gain.cancelScheduledValues(audio.currentTime);
      audioMaster.gain.setTargetAtTime(.34, audio.currentTime, .012);
      const addTone = (frequency, peak, duration, type) => {
        const oscillator = audio.createOscillator(), envelope = audio.createGain();
        oscillator.type = type; oscillator.frequency.value = frequency;
        envelope.gain.setValueAtTime(.0001, start);
        envelope.gain.exponentialRampToValueAtTime(peak, start + .004);
        envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
        oscillator.connect(envelope); envelope.connect(audioMaster);
        trackAudioSource(oscillator); oscillator.start(start); oscillator.stop(start + duration + .008);
      };
      // Estalo cristalino, um sopro áspero curto e um toque grave bem discreto.
      addTone(1750 + Math.random() * 720, .052, .038, 'sine');
      addTone(2550 + Math.random() * 520, .018, .027, 'triangle');
      addTone(285 + Math.random() * 115, .026, .052, 'sine');
      const sampleCount = Math.max(1, Math.floor(audio.sampleRate * .042));
      const noiseBuffer = audio.createBuffer(1, sampleCount, audio.sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
      const noise = audio.createBufferSource(), filter = audio.createBiquadFilter(), noiseGain = audio.createGain();
      noise.buffer = noiseBuffer; filter.type = 'highpass'; filter.frequency.value = 1450 + Math.random() * 400;
      noiseGain.gain.setValueAtTime(.0001, start);
      noiseGain.gain.exponentialRampToValueAtTime(.022, start + .004);
      noiseGain.gain.exponentialRampToValueAtTime(.0001, start + .036);
      noise.connect(filter); filter.connect(noiseGain); noiseGain.connect(audioMaster);
      trackAudioSource(noise); noise.start(start); noise.stop(start + .044);
    } catch (_) {
      // Áudio é opcional: falha de Web Audio nunca interrompe a revelação.
    }
  }
  function silenceAudio() {
    lastSoundAt = -Infinity;
    if (audioContext && audioMaster) {
      try {
        const now = audioContext.currentTime;
        audioMaster.gain.cancelScheduledValues(now);
        audioMaster.gain.setValueAtTime(0, now);
        activeAudioSources.forEach((source) => { try { source.stop(now); } catch (_) {} });
        activeAudioSources.clear();
      } catch (_) { /* O contexto pode já ter sido encerrado pelo navegador. */ }
    }
  }
  function saveSoundPreference() {
    try { localStorage.setItem('gelo-revela-sound', soundEnabled ? 'on' : 'off'); }
    catch (_) { /* A preferência continua valendo nesta sessão. */ }
  }
  function setSoundEnabled(enabled) {
    soundEnabled = Boolean(enabled);
    updateSoundButton(); saveSoundPreference();
    if (soundEnabled) getAudioContext(); else silenceAudio();
  }
  updateSoundButton();
  soundButton.addEventListener('click', () => setSoundEnabled(!soundEnabled));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function clearDrops() {
    stage.querySelectorAll('.water-drop').forEach((drop) => drop.remove());
    lastDropAt = -Infinity;
  }

  function openPicker() { fileInput.click(); }
  chooseButton.addEventListener('click', openPicker);
  changeButton.addEventListener('click', openPicker);
  resetButton.addEventListener('click', resetIce);
  $('completeReset').addEventListener('click', resetIce);
  fileInput.addEventListener('change', () => { if (fileInput.files && fileInput.files[0]) loadFile(fileInput.files[0]); fileInput.value = ''; });

  function showError(message) { errorMessage.textContent = message; errorMessage.hidden = false; }
  function clearError() { errorMessage.hidden = true; errorMessage.textContent = ''; }
  function announce(message) {
    toast.textContent = message; toast.hidden = false; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
  }
  function loadFile(file) {
    clearError();
    if (!file.type.startsWith('image/')) return showError('Esse arquivo não parece ser uma imagem. Escolha JPG, PNG, GIF ou WebP.');
    if (file.size > MAX_BYTES) return showError('Essa imagem passa de 20 MB. Escolha um arquivo menor para funcionar bem no celular.');
    const nextUrl = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      if (probe.naturalWidth > 16000 || probe.naturalHeight > 16000) {
        URL.revokeObjectURL(nextUrl);
        showError('Essa imagem tem dimensões grandes demais para revelar com segurança.');
        return;
      }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = nextUrl;
      bounds = null; // Uma foto nova começa com gelo intacto.
      clearDrops();
      photo.hidden = false;
      photo.onload = () => requestAnimationFrame(resizeCanvas);
      photo.src = objectUrl;
      $('emptyState').hidden = true; canvas.hidden = false; stage.classList.add('has-photo');
      changeButton.hidden = false; resetButton.disabled = false; stageBadge.hidden = false;
      completeCard.hidden = true; completed = false;
      if (photo.complete && photo.naturalWidth) requestAnimationFrame(resizeCanvas);
    };
    probe.onerror = () => { URL.revokeObjectURL(nextUrl); showError('Não consegui abrir essa imagem. Tente outro arquivo.'); };
    probe.src = nextUrl;
  }
  function resizeCanvas() {
    if (photo.hidden || !photo.naturalWidth) return;
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    // Guarde o gelo já derretido em relação à área da foto para não perder o progresso ao girar o celular.
    let savedIce = null;
    if (bounds && canvas.width && canvas.height) {
      savedIce = document.createElement('canvas');
      savedIce.width = Math.max(1, Math.round(bounds.width * bounds.dpr));
      savedIce.height = Math.max(1, Math.round(bounds.height * bounds.dpr));
      savedIce.getContext('2d').drawImage(canvas, Math.round(bounds.x * bounds.dpr), Math.round(bounds.y * bounds.dpr), savedIce.width, savedIce.height, 0, 0, savedIce.width, savedIce.height);
    }
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    canvas.style.width = `${rect.width}px`; canvas.style.height = `${rect.height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Reserva espaço ao redor da foto para o volume do bloco de gelo.
    const scale = Math.min(rect.width * .88 / photo.naturalWidth, rect.height * .88 / photo.naturalHeight);
    const width = photo.naturalWidth * scale, height = photo.naturalHeight * scale;
    bounds = { x: (rect.width - width) / 2, y: (rect.height - height) / 2, width, height, cssWidth: rect.width, cssHeight: rect.height, dpr };
    if (!iceVolume && !iceVolumeUnavailable && window.Ice3D) {
      try { iceVolume = window.Ice3D.init({ stage, iceLayer: canvas, getBounds: () => bounds }); }
      catch (_) { iceVolumeUnavailable = true; }
    }
    drawIce();
    baseAlpha = measureMeanAlpha();
    if (savedIce) {
      // A camada salva contém áreas transparentes já derretidas; limpe antes de restaurar.
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.drawImage(savedIce, bounds.x, bounds.y, bounds.width, bounds.height);
    }
    const pct = baseAlpha ? (1 - measureMeanAlpha() / baseAlpha) * 100 : 0;
    if (completed) setProgress(100);
    else { setProgress(pct); if (pct >= REVEAL_AT) finishReveal(); }
  }
  function drawIce() {
    if (!bounds) return;
    const b = bounds, w = b.width, h = b.height, x = b.x, y = b.y;
    ctx.clearRect(0, 0, b.cssWidth, b.cssHeight);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const grad = ctx.createLinearGradient(x, y, x + w * .72, y + h);
    grad.addColorStop(0, 'rgba(194,239,253,.88)'); grad.addColorStop(.38, 'rgba(128,203,229,.91)'); grad.addColorStop(.72, 'rgba(179,231,245,.88)'); grad.addColorStop(1, 'rgba(111,183,211,.91)');
    ctx.fillStyle = grad; ctx.fillRect(x, y, w, h);
    const glow = ctx.createRadialGradient(x + w * .24, y + h * .12, 0, x + w * .24, y + h * .12, Math.max(w, h) * .8);
    glow.addColorStop(0, 'rgba(255,255,255,.46)'); glow.addColorStop(.52, 'rgba(255,255,255,.08)'); glow.addColorStop(1, 'rgba(19,92,127,.2)');
    ctx.fillStyle = glow; ctx.fillRect(x, y, w, h);
    // Grãos e veios são gerados em canvas; não há textura ou recurso remoto.
    let seed = 73129; const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const count = Math.round(Math.min(210, Math.max(65, w * h / 2300)));
    for (let i = 0; i < count; i++) {
      const px = x + rand() * w, py = y + rand() * h, r = .35 + rand() * 1.7;
      ctx.beginPath(); ctx.ellipse(px, py, r * 1.9, r, rand() * 3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${.13 + rand() * .38})`; ctx.fill();
    }
    const crackCount = Math.max(5, Math.round((w + h) / 135));
    for (let c = 0; c < crackCount; c++) {
      let px = x + rand() * w, py = y + rand() * h;
      const angle = rand() * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(px, py);
      const steps = 3 + Math.floor(rand() * 5);
      for (let j = 0; j < steps; j++) {
        px += Math.cos(angle + (rand() - .5) * .9) * w * (.025 + rand() * .035);
        py += Math.sin(angle + (rand() - .5) * .9) * h * (.025 + rand() * .035);
        ctx.lineTo(px, py);
      }
      ctx.strokeStyle = `rgba(247,254,255,${.12 + rand() * .22})`; ctx.lineWidth = .45 + rand() * .65; ctx.stroke();
    }
    // Facetas, bolhas e cristais ficam na mesma camada que derrete.
    for (let i = 0; i < 18; i++) {
      const px = x + rand() * w, py = y + rand() * h;
      const s = Math.min(w, h) * (.045 + rand() * .12);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + s * 1.3, py - s * .35);
      ctx.lineTo(px + s * .65, py + s * .55); ctx.closePath();
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(32,118,162,.05)'; ctx.fill();
    }
    const bubbles = Math.min(65, Math.max(20, Math.round(w * h / 8000)));
    for (let i = 0; i < bubbles; i++) {
      const px = x + rand() * w, py = y + rand() * h, r = 1 + rand() * 4;
      ctx.beginPath(); ctx.ellipse(px, py, r * .72, r, .2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232,251,255,.12)'; ctx.fill();
      ctx.strokeStyle = 'rgba(245,255,255,.36)'; ctx.lineWidth = .7; ctx.stroke();
      ctx.beginPath(); ctx.arc(px - r * .18, py - r * .4, Math.max(.35, r * .14), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fill();
    }
    for (let i = 0; i < 18; i++) {
      const px = x + rand() * w, py = y + rand() * h, size = 3 + rand() * 7;
      ctx.save(); ctx.translate(px, py); ctx.rotate(rand() * Math.PI);
      ctx.strokeStyle = 'rgba(239,253,255,.35)'; ctx.lineWidth = .7;
      for (let ray = 0; ray < 6; ray++) {
        ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -size);
        ctx.moveTo(0, -size * .65); ctx.lineTo(-size * .2, -size * .8);
        ctx.moveTo(0, -size * .65); ctx.lineTo(size * .2, -size * .8); ctx.stroke();
      }
      ctx.restore();
    }
    const edge = Math.min(14, w * .035, h * .035);
    ctx.strokeStyle = 'rgba(29,102,142,.16)'; ctx.lineWidth = edge; ctx.strokeRect(x + edge / 2, y + edge / 2, Math.max(0, w - edge), Math.max(0, h - edge));
    ctx.strokeStyle = 'rgba(242,254,255,.55)'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2));
    ctx.restore();
  }
  function resetIce() {
    silenceAudio();
    painting = false; lastPoint = null; hideFlame();
    if (!bounds) return;
    clearDrops();
    completed = false; completeCard.hidden = true; drawIce(); baseAlpha = measureMeanAlpha();
    stage.classList.remove('is-burning'); stageBadge.innerHTML = '<span></span> GELO INTACTO'; stageBadge.hidden = false;
    setProgress(0); announce('Gelo refeito. A surpresa está escondida de novo.');
  }
  function measureMeanAlpha() {
    if (!bounds) return 255;
    const b = bounds, step = Math.max(7, Math.round(Math.max(b.width, b.height) / 105));
    // Uma única leitura da imagem inteira evita milhares de chamadas lentas em celulares.
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let alpha = 0, samples = 0;
    for (let y = b.y + step / 2; y < b.y + b.height; y += step) {
      const py = Math.min(canvas.height - 1, Math.max(0, Math.floor(y * b.dpr)));
      for (let x = b.x + step / 2; x < b.x + b.width; x += step) {
        const px = Math.min(canvas.width - 1, Math.max(0, Math.floor(x * b.dpr)));
        alpha += pixels[(py * canvas.width + px) * 4 + 3]; samples++;
      }
    }
    return samples ? alpha / samples : 255;
  }
  function measureProgress() {
    if (!bounds || completed) return;
    const remaining = measureMeanAlpha();
    const pct = baseAlpha > 0 ? (1 - remaining / baseAlpha) * 100 : 0;
    const rounded = Math.max(0, Math.min(100, Math.round(pct)));
    setProgress(rounded);
    if (pct >= REVEAL_AT) finishReveal();
  }
  function setProgress(value) {
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    if (iceVolume) {
      try { iceVolume.update(pct); }
      catch (_) { iceVolume.destroy(); iceVolume = null; iceVolumeUnavailable = true; }
    }
    progressText.textContent = `${pct}%`; progressFill.style.width = `${pct}%`;
    progressBar.setAttribute('aria-valuenow', String(pct));
    if (pct === 0) progressCaption.textContent = 'O gelo está inteirinho.';
    else if (pct < 25) progressCaption.textContent = 'A primeira camada já está cedendo.';
    else if (pct < 55) progressCaption.textContent = 'O calor está abrindo caminho.';
    else if (pct < 85) progressCaption.textContent = 'Já dá pra ver a surpresa chegando.';
    else if (pct < 100) progressCaption.textContent = 'Quase lá — mais um pouco de calor.';
    else progressCaption.textContent = 'Não sobrou nem um cubinho.';
  }
  function finishReveal() {
    completed = true; setProgress(100); stage.classList.remove('is-burning');
    stageBadge.innerHTML = '<span></span> SURPRESA REVELADA'; completeCard.hidden = false;
    announce('Surpresa revelada! Sua foto ficou por aqui.');
  }
  function stagePoint(event) {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function insidePhoto(point) {
    return bounds && point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height;
  }
  function positionFlame(point) { flame.style.left = `${point.x}px`; flame.style.top = `${point.y}px`; }
  function showFlame(point, burning) {
    positionFlame(point); stage.classList.add('is-active');
    stage.classList.toggle('is-burning', Boolean(burning));
  }
  function hideFlame() { stage.classList.remove('is-active', 'is-burning'); }
  function melt(point) {
    if (document.hidden || !bounds || !insidePhoto(point) || completed) return;
    const radius = Math.max(21, Math.min(39, bounds.width * .065));
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    const gradient = ctx.createRadialGradient(point.x, point.y, radius * .12, point.x, point.y, radius);
    gradient.addColorStop(0, 'rgba(0,0,0,.98)'); gradient.addColorStop(.72, 'rgba(0,0,0,.82)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    const now = performance.now();
    if (now - lastSparkAt > 90) { makeSpark(point); lastSparkAt = now; }
    if (now - lastDropAt > 140) { makeWaterDrop(point); lastDropAt = now; }
    if (now - lastMeasureAt > 140) { measureProgress(); lastMeasureAt = now; }
    playMeltSound();
  }
  function makeWaterDrop(point) {
    if (document.hidden || reducedMotion.matches || stage.querySelectorAll('.water-drop').length >= 14) return;
    const drop = document.createElement('span');
    drop.className = 'water-drop';
    drop.setAttribute('aria-hidden', 'true');
    const size = 5 + Math.random() * 5;
    const fall = Math.min(65 + Math.random() * 80, Math.max(12, bounds.cssHeight - point.y - size));
    drop.style.left = `${point.x + (Math.random() - .5) * 18}px`;
    drop.style.top = `${point.y + 6}px`;
    drop.style.setProperty('--drop-size', `${size}px`);
    drop.style.setProperty('--drop-fall', `${fall}px`);
    drop.style.setProperty('--drop-drift', `${(Math.random() - .5) * 12}px`);
    drop.style.setProperty('--drop-duration', `${850 + Math.random() * 500}ms`);
    stage.appendChild(drop);
    drop.addEventListener('animationend', () => drop.remove(), { once: true });
  }
  function makeSpark(point) {
    if (document.hidden) return;
    const bit = document.createElement('span'); bit.className = 'spark';
    bit.style.left = `${point.x + (Math.random() - .5) * 22}px`; bit.style.top = `${point.y - 8}px`;
    bit.style.setProperty('--dx', `${(Math.random() - .5) * 36}px`);
    bit.style.setProperty('--dy', `${-14 - Math.random() * 33}px`);
    bit.style.setProperty('--dur', `${420 + Math.random() * 380}ms`);
    stage.appendChild(bit); bit.addEventListener('animationend', () => bit.remove(), { once: true });
  }
  function onPointerDown(event) {
    if (!bounds || completed) return;
    const p = stagePoint(event); if (!insidePhoto(p)) return;
    event.preventDefault(); painting = true; lastPoint = p; showFlame(p, true);
    try { canvas.setPointerCapture(event.pointerId); } catch (_) { /* Pointer capture indisponível neste navegador. */ }
    melt(p);
  }
  function onPointerMove(event) {
    if (!bounds) return;
    const p = stagePoint(event);
    if (painting && !completed) {
      event.preventDefault(); showFlame(p, insidePhoto(p));
      const dx = p.x - lastPoint.x, dy = p.y - lastPoint.y;
      const distance = Math.hypot(dx, dy), steps = Math.max(1, Math.ceil(distance / 10));
      for (let i = 1; i <= steps; i++) melt({ x: lastPoint.x + dx * i / steps, y: lastPoint.y + dy * i / steps });
      lastPoint = p;
    } else if (insidePhoto(p)) showFlame(p, false);
    else hideFlame();
  }
  function stopPainting(event) {
    const didPaint = painting;
    painting = false; lastPoint = null; stage.classList.remove('is-burning');
    if (didPaint && !completed) measureProgress();
    if (event && event.pointerType === 'touch') hideFlame();
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', stopPainting);
  canvas.addEventListener('pointercancel', stopPainting);
  canvas.addEventListener('lostpointercapture', stopPainting);
  canvas.addEventListener('pointerleave', () => { if (!painting) hideFlame(); });
  canvas.addEventListener('keydown', (event) => {
    if ((event.key === ' ' || event.key === 'Enter') && bounds && !completed) {
      event.preventDefault(); const p = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      showFlame(p, true); melt(p); setTimeout(hideFlame, 320);
    }
  });
  window.addEventListener('resize', () => { if (!photo.hidden) requestAnimationFrame(resizeCanvas); }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (!photo.hidden) requestAnimationFrame(resizeCanvas); }).observe(stage);
  window.addEventListener('pagehide', () => {
    silenceAudio();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      painting = false; lastPoint = null; hideFlame(); silenceAudio();
      if (audioContext && audioContext.state === 'running') {
        try {
          const result = audioContext.suspend();
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch (_) { /* A suspensão indisponível não afeta a interface. */ }
      }
    }
  });
})();
