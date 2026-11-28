const vertexSource = `
  attribute vec2 a_corner;
  varying vec2 v_position;

  void main() {
    gl_Position = vec4(a_corner * 2.0 - 1.0, 0.0, 1.0);
    v_position = vec2(a_corner.x, 1.0 - a_corner.y);
  }
`;

const fragmentSource = `
  precision highp float;
  uniform sampler2D u_portrait;
  uniform vec2 u_size;
  uniform vec2 u_pivot;
  uniform vec2 u_neck;
  uniform vec2 u_face;
  uniform vec4 u_leftEye;
  uniform vec4 u_rightEye;
  uniform vec2 u_head;
  uniform vec2 u_eyes;
  varying vec2 v_position;

  float eyelid(vec2 point, vec4 eye, float slope) {
    vec2 delta = point - eye.xy;
    float across = abs(delta.x) / eye.z;
    float height = eye.w * (1.0 - 0.36 * min(across * across, 1.0));
    float down = abs(delta.y - delta.x * slope) / height;
    return (1.0 - smoothstep(0.42, 1.0, across)) *
           (1.0 - smoothstep(0.45, 1.0, down));
  }

  void main() {
    vec2 point = v_position * u_size;
    float anchor = 1.0 - smoothstep(u_neck.x, u_neck.y, point.y);
    vec2 relative = point - u_pivot;
    float angle = -u_head.x * 0.047 * anchor;
    float spin = sin(angle);
    float cosine = cos(angle);
    vec2 source = u_pivot + vec2(cosine * relative.x - spin * relative.y,
                                 spin * relative.x + cosine * relative.y);

    vec2 faceOffset = (source - u_face) / vec2(126.0, 174.0);
    float depth = exp(-dot(faceOffset, faceOffset));
    source -= u_head * vec2(4.0 + 13.0 * depth, 3.0 + 8.5 * depth) * anchor;
    source.x += u_head.x * (source.x - u_face.x) * depth * 0.045 * anchor;

    float eyeWeight = eyelid(source, u_leftEye, 0.07) + eyelid(source, u_rightEye, -0.08);
    source -= u_eyes * vec2(9.5, 2.8) * eyeWeight;
    gl_FragColor = texture2D(u_portrait, source / u_size);
  }
`;

function shader(gl, type, source) {
  const compiled = gl.createShader(type);
  if (!compiled) return null;
  gl.shaderSource(compiled, source);
  gl.compileShader(compiled);
  if (gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) return compiled;
  gl.deleteShader(compiled);
  return null;
}

function createGpuGaze(portrait, geometry) {
  const view = document.createElement("canvas");
  view.width = portrait.width;
  view.height = portrait.height;
  const gl = view.getContext("webgl", {alpha: true, antialias: false, preserveDrawingBuffer: true});
  if (!gl) return null;
  const vertex = shader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  gl.viewport(0, 0, view.width, view.height);

  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a_corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, portrait);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const uniform = name => gl.getUniformLocation(program, "u_" + name);
  gl.uniform1i(uniform("portrait"), 0);
  gl.uniform2f(uniform("size"), view.width, view.height);
  gl.uniform2fv(uniform("pivot"), geometry.pivot);
  gl.uniform2fv(uniform("neck"), geometry.neck);
  gl.uniform2fv(uniform("face"), geometry.face);
  gl.uniform4fv(uniform("leftEye"), geometry.leftEye);
  gl.uniform4fv(uniform("rightEye"), geometry.rightEye);
  const head = uniform("head");
  const eyes = uniform("eyes");

  return (headX, headY, eyeX, eyeY) => {
    if (gl.isContextLost()) return null;
    gl.uniform2f(head, headX, headY);
    gl.uniform2f(eyes, eyeX, eyeY);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return view;
  };
}

function createCanvasGaze(portrait, geometry, headOffsetX, headOffsetY) {
  const gaze = document.createElement("canvas");
  gaze.width = portrait.width;
  gaze.height = portrait.height;
  const eyes = gaze.getContext("2d");
  const view = document.createElement("canvas");
  view.width = portrait.width;
  view.height = portrait.height;
  const frame = view.getContext("2d");
  const patch = document.createElement("canvas");
  const mask = patch.getContext("2d");
  const cut = Math.ceil(geometry.neck[1]);

  return (headX, headY, eyeX, eyeY) => {
    eyes.clearRect(0, 0, gaze.width, gaze.height);
    eyes.drawImage(portrait, 0, 0);
    for (const [x, y, radiusX, radiusY] of [geometry.leftEye, geometry.rightEye]) {
      patch.width = Math.ceil(radiusX * 2);
      patch.height = Math.ceil(radiusY * 2);
      mask.drawImage(portrait, radiusX - x + eyeX * 7, radiusY - y + eyeY * 2.3);
      mask.globalCompositeOperation = "destination-in";
      mask.setTransform(radiusX, 0, 0, radiusY, radiusX, radiusY);
      const edge = mask.createRadialGradient(0, 0, .39, 0, 0, 1);
      edge.addColorStop(0, "#fff");
      edge.addColorStop(1, "#fff0");
      mask.fillStyle = edge;
      mask.fillRect(-1.2, -1.2, 2.4, 2.4);
      eyes.drawImage(patch, x - radiusX, y - radiusY);
    }

    frame.clearRect(0, 0, view.width, view.height);
    const heightAt = y => y + headOffsetY(y, headY);
    for (let y = 0; y < cut; y += 6) {
      const bottom = Math.min(cut, y + 6);
      const midline = (y + bottom) / 2;
      const track = headOffsetX(midline, headX);
      const top = heightAt(y);
      frame.drawImage(gaze, 0, y, view.width, bottom - y,
        track, top, view.width, heightAt(bottom) - top + .25);
    }
    frame.drawImage(gaze, 0, cut, view.width, view.height - cut, 0, cut, view.width, view.height - cut);
    return view;
  };
}

export function createPortraitGaze(portrait, {padding, width, height}) {
  const artworkX = x => padding + x * width / 1289;
  const artworkY = y => padding + y * height / 1221;
  const geometry = {
    pivot: [artworkX(666), artworkY(857)],
    face: [artworkX(672), artworkY(469)],
    neck: [artworkY(716), artworkY(954)],
    leftEye: [artworkX(568), artworkY(362), 30, 6.6],
    rightEye: [artworkX(767), artworkY(369), 27, 6.4],
  };
  const [neckTop, neckBottom] = geometry.neck;
  const anchor = y => {
    const t = Math.max(0, Math.min(1, (y - neckTop) / (neckBottom - neckTop)));
    return 1 - t * t * (3 - 2 * t);
  };
  const headOffsetX = (y, tilt) => tilt * (7 + (geometry.pivot[1] - y) * .048) * anchor(y);
  const headOffsetY = (y, tilt) => tilt * 9 * anchor(y);
  let gpu;
  let fallback;
  return {
    anchorX: artworkX(668),
    anchorY: artworkY(366),
    headOffsetX,
    headOffsetY,
    render(headX, headY, eyeX, eyeY) {
      if (gpu === undefined) gpu = createGpuGaze(portrait, geometry);
      const pose = gpu?.(headX, headY, eyeX, eyeY);
      if (pose) return pose;
      fallback ??= createCanvasGaze(portrait, geometry, headOffsetX, headOffsetY);
      return fallback(headX, headY, eyeX, eyeY);
    },
  };
}
