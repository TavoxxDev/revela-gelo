/*
 * Ice3D — volume leve para a camada #iceLayer.
 * Sem dependências externas, rede, listeners de pointer ou alterações no canvas de raspagem.
 * A face frontal continua sendo o canvas original; esta camada acrescenta somente espessura,
 * facetas e bordas ópticas ao redor dele.
 *
 * MIT License
 * Copyright (c) 2026 Otávio / Gelo Revela
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(function (root) {
  'use strict';

  const VERTEX_SHADER = `
    attribute vec2 a_position;
    attribute vec4 a_color;
    uniform vec2 u_resolution;
    varying vec4 v_color;
    void main() {
      vec2 clip = (a_position / u_resolution) * 2.0 - 1.0;
      gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
      v_color = a_color;
    }
  `;
  const FRAGMENT_SHADER = `
    precision mediump float;
    varying vec4 v_color;
    void main() { gl_FragColor = v_color; }
  `;

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const reason = gl.getShaderInfoLog(shader) || 'shader compile failed';
      gl.deleteShader(shader);
      throw new Error(reason);
    }
    return shader;
  }

  function createProgram(gl) {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const reason = gl.getProgramInfoLog(program) || 'program link failed';
      gl.deleteProgram(program);
      throw new Error(reason);
    }
    return program;
  }

  function makeRenderer(canvas) {
    let gl = null, program = null, positionBuffer = null, colorBuffer = null;
    try {
      gl = canvas.getContext('webgl', {
        alpha: true, antialias: true, depth: false, stencil: false,
        premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power'
      }) || canvas.getContext('experimental-webgl', { alpha: true, antialias: true });
      if (gl) {
        program = createProgram(gl);
        positionBuffer = gl.createBuffer();
        colorBuffer = gl.createBuffer();
        return { kind: 'webgl', draw: drawGL, dispose: disposeGL };
      }
    } catch (_) {
      // O navegador pode negar WebGL ou falhar ao criar shaders; a alternativa 2D é imediata.
      if (gl) {
        const ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
      }
      // Um canvas que já recebeu contexto WebGL não pode mudar para 2D; use outro só no erro raro.
      gl = null;
      const fallback = document.createElement('canvas');
      fallback.setAttribute('aria-hidden', 'true');
      fallback.dataset.ice3d = '';
      fallback.style.cssText = canvas.style.cssText;
      const ctx = fallback.getContext('2d');
      if (!ctx) return null;
      return { kind: '2d', canvas: fallback, draw: draw2D, dispose: function () {} };
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    return { kind: '2d', draw: draw2D, dispose: function () {} };

    function disposeGL() {
      if (!gl) return;
      gl.deleteBuffer(positionBuffer);
      gl.deleteBuffer(colorBuffer);
      gl.deleteProgram(program);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }

    function drawGL(width, height, dpr, box, progress) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!box || width < 2 || height < 2) return;
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program);
      gl.uniform2f(gl.getUniformLocation(program, 'u_resolution'), width, height);
      const attrs = {
        pos: gl.getAttribLocation(program, 'a_position'),
        color: gl.getAttribLocation(program, 'a_color')
      };
      const depth = Math.min(30, Math.max(12, Math.min(box.width, box.height) * 0.075)) * (1 - 0.62 * progress / 100);
      const dx = depth * 0.78, dy = -depth * 0.58;
      const x = box.x, y = box.y, right = x + box.width, bottom = y + box.height;
      const topFace = [x, y, right, y, right + dx, y + dy, x + dx, y + dy];
      const sideFace = [right, y, right + dx, y + dy, right + dx, bottom + dy, right, bottom];
      const alpha = (1 - progress / 100 * 0.43);
      const positions = [], colors = [];
      // Reflexos azul-sálvia bem translúcidos, próximos ao gelo e ao verde suave da interface.
      addQuad(positions, colors, topFace, [0.82, 0.93, 0.91, 0.26 * alpha], [0.56, 0.74, 0.75, 0.14 * alpha]);
      addQuad(positions, colors, sideFace, [0.53, 0.70, 0.70, 0.20 * alpha], [0.37, 0.51, 0.53, 0.26 * alpha]);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(attrs.pos);
      gl.vertexAttribPointer(attrs.pos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(attrs.color);
      gl.vertexAttribPointer(attrs.color, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, positions.length / 2);

      // Contornos finos mantêm a leitura do bloco sem desenhar película sobre a foto.
      const rimAlpha = (0.54 - progress / 100 * 0.28);
      const rimPositions = [], rimColors = [];
      addLineLoop(rimPositions, rimColors, [x + 0.7, y + 0.7, right - 0.7, y + 0.7, right - 0.7, bottom - 0.7, x + 0.7, bottom - 0.7], [0.91, 0.96, 0.89, rimAlpha]);
      addLineLoop(rimPositions, rimColors, [x + dx, y + dy, right + dx, y + dy, right + dx, bottom + dy, x + dx, bottom + dy], [0.60, 0.78, 0.77, 0.20 * alpha]);
      addLines(rimPositions, rimColors, [x, y, x + dx, y + dy, right, y, right + dx, y + dy, right, bottom, right + dx, bottom + dy, x, bottom, x + dx, bottom + dy], [0.79, 0.90, 0.85, 0.31 * alpha]);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rimPositions), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(attrs.pos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rimColors), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(attrs.color, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINES, 0, rimPositions.length / 2);
      gl.disable(gl.BLEND);
    }

    function draw2D(width, height, dpr, box, progress) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!box || width < 2 || height < 2) return;
      const depth = Math.min(30, Math.max(12, Math.min(box.width, box.height) * 0.075)) * (1 - 0.62 * progress / 100);
      const dx = depth * 0.78, dy = -depth * 0.58;
      const x = box.x, y = box.y, right = x + box.width, bottom = y + box.height;
      const alpha = 1 - progress / 100 * 0.43;
      const rimAlpha = 0.54 - progress / 100 * 0.28;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(right, y); ctx.lineTo(right + dx, y + dy); ctx.lineTo(x + dx, y + dy); ctx.closePath();
      const top = ctx.createLinearGradient(x, y, right, y + dy);
      top.addColorStop(0, `rgba(209,237,232,${0.26 * alpha})`); top.addColorStop(1, `rgba(143,189,191,${0.14 * alpha})`);
      ctx.fillStyle = top; ctx.fill();
      ctx.beginPath(); ctx.moveTo(right, y); ctx.lineTo(right + dx, y + dy); ctx.lineTo(right + dx, bottom + dy); ctx.lineTo(right, bottom); ctx.closePath();
      const side = ctx.createLinearGradient(right, y, right + dx, bottom);
      side.addColorStop(0, `rgba(135,179,179,${0.20 * alpha})`); side.addColorStop(1, `rgba(94,130,135,${0.26 * alpha})`);
      ctx.fillStyle = side; ctx.fill();
      ctx.lineWidth = 1.05;
      ctx.strokeStyle = `rgba(232,245,227,${rimAlpha})`;
      ctx.strokeRect(x + 0.7, y + 0.7, Math.max(0, box.width - 1.4), Math.max(0, box.height - 1.4));
      ctx.beginPath(); ctx.moveTo(x + dx, y + dy); ctx.lineTo(right + dx, y + dy); ctx.lineTo(right + dx, bottom + dy); ctx.lineTo(x + dx, bottom + dy); ctx.strokeStyle = `rgba(153,199,196,${0.20 * alpha})`; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); ctx.moveTo(right, y); ctx.lineTo(right + dx, y + dy); ctx.moveTo(right, bottom); ctx.lineTo(right + dx, bottom + dy); ctx.moveTo(x, bottom); ctx.lineTo(x + dx, bottom + dy);
      ctx.strokeStyle = `rgba(201,229,217,${0.31 * alpha})`; ctx.stroke();
      ctx.restore();
    }
  }

  function addQuad(positions, colors, q, c1, c2) {
    // Two subtly different shades simulate a refracted highlight across each plane.
    addTriangle(positions, colors, q[0], q[1], c1, q[2], q[3], c1, q[4], q[5], c2);
    addTriangle(positions, colors, q[0], q[1], c1, q[4], q[5], c2, q[6], q[7], c2);
  }
  function addTriangle(p, c, x1, y1, c1, x2, y2, c2, x3, y3, c3) {
    p.push(x1, y1, x2, y2, x3, y3); c.push(...c1, ...c2, ...c3);
  }
  function addLineLoop(p, c, q, color) {
    for (let i = 0; i < q.length; i += 2) {
      const j = (i + 2) % q.length;
      p.push(q[i], q[i + 1], q[j], q[j + 1]); c.push(...color, ...color);
    }
  }
  function addLines(p, c, q, color) {
    for (let i = 0; i < q.length; i += 4) {
      p.push(q[i], q[i + 1], q[i + 2], q[i + 3]); c.push(...color, ...color);
    }
  }

  function init(options) {
    options = options || {};
    const stage = options.stage;
    const iceLayer = options.iceLayer || options.canvas;
    if (!stage || !iceLayer || typeof stage.appendChild !== 'function') {
      throw new TypeError('Ice3D.init precisa de { stage, iceLayer }.');
    }
    let overlay = document.createElement('canvas');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.dataset.ice3d = '';
    Object.assign(overlay.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%',
      display: 'block', zIndex: '3', pointerEvents: 'none',
      userSelect: 'none', WebkitUserSelect: 'none'
    });
    // Fica imediatamente sobre a face existente e não intercepta nenhum pointer event.
    stage.appendChild(overlay);
    let renderer = makeRenderer(overlay);
    if (!renderer) {
      stage.removeChild(overlay);
      throw new Error('Ice3D não conseguiu criar uma superfície de renderização.');
    }
    if (renderer.canvas) {
      const fallback = renderer.canvas;
      stage.replaceChild(fallback, overlay);
      overlay = fallback;
      delete renderer.canvas;
    }
    let latestBounds = null, progress = 0, width = 0, height = 0, dpr = 1, destroyed = false;
    const suppliedBounds = typeof options.getBounds === 'function' ? options.getBounds : null;

    function readBounds(explicit) {
      const value = explicit || (suppliedBounds && suppliedBounds()) || null;
      if (!value) return null;
      const x = Number(value.x), y = Number(value.y), w = Number(value.width), h = Number(value.height);
      if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
      return { x, y, width: w, height: h };
    }
    function render(explicit) {
      if (destroyed) return api;
      const rect = stage.getBoundingClientRect();
      width = Math.max(1, rect.width); height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, Number(options.maxDpr) || 1.25);
      const backingWidth = Math.max(1, Math.round(width * dpr));
      const backingHeight = Math.max(1, Math.round(height * dpr));
      if (overlay.width !== backingWidth || overlay.height !== backingHeight) {
        overlay.width = backingWidth; overlay.height = backingHeight;
      }
      latestBounds = readBounds(explicit) || readBounds(null);
      overlay.style.visibility = progress >= 100 ? 'hidden' : 'visible';
      renderer.draw(width, height, dpr, latestBounds, progress);
      return api;
    }
    function onResize() { render(); }
    let observer = null;
    if ('ResizeObserver' in root) {
      observer = new ResizeObserver(onResize);
      observer.observe(stage);
    }
    root.addEventListener('resize', onResize, { passive: true });

    const api = {
      element: overlay,
      renderer: renderer.kind,
      resize: function (bounds) { return render(bounds); },
      update: function (value) {
        if (typeof value === 'number' && Number.isFinite(value)) progress = clamp(value, 0, 100);
        else if (value && typeof value === 'object') {
          if (Number.isFinite(value.progress)) progress = clamp(value.progress, 0, 100);
          if (value.bounds) return render(value.bounds);
        }
        return render();
      },
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        root.removeEventListener('resize', onResize);
        if (observer) observer.disconnect();
        renderer.dispose();
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }
    };
    render();
    return api;
  }

  root.Ice3D = Object.freeze({ init: init });
})(window);
