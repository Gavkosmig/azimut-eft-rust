'use strict';
// One static triangle buffer, four map textures and a small screen-space visibility mask.
// Depth is in camera space. The HUD uses the matching projection in map.js.
const vertexSource = `#version 300 es
layout(location=0) in vec4 vertex;
uniform vec4 camera, rotation;
uniform vec3 viewport;
out vec3 local;
flat out int kind;
void main(){
 local=vertex.xyz;
 kind=int(vertex.w);
 vec2 p=(local.xy-camera.xy)*camera.z;
 float x=dot(p,vec2(rotation.x,-rotation.y));
 float y=dot(p,rotation.yx);
 float z=local.z*camera.z;
 float d=1.-(y*rotation.w+z*rotation.z)/camera.w;
 gl_Position=vec4(2.*vec2(x,z*rotation.w-y*rotation.z-viewport.z*d)/viewport.xy,d-.08,d);
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec3 local;
flat in int kind;
uniform sampler2D planTex, shadeTex, layerTex, heatTex;
uniform sampler2D clearMask;
uniform vec2 pixels;
uniform vec4 planBox, layerBox;
uniform vec2 size;
uniform bool interior, heat;
out vec4 pixel;
void main(){
 vec2 uv=(local.xy-planBox.xy)/planBox.zw;
 vec2 layer=(local.xy-layerBox.xy)/layerBox.zw;
 vec3 c;
 if(kind==0){
   vec4 tex=texture(planTex,uv);
   vec3 base=tex.rgb;
   float l=dot(base,vec3(.3,.55,.15));
   c=mix(base,vec3(l),.36)*vec3(.92,.9,.79);
   if(base.g>base.r*1.6 && base.b<base.g*1.18)c=vec3(.235,.317,.243)*(l*3.1+.22);
   if(base.b>base.g*1.22 && base.b>base.r*1.3)c=vec3(.205,.321,.365);
   if(interior){
     c=mix(vec3(.085,.11,.095),c,.32);
     vec4 room=texture(layerTex,layer);
     if(all(greaterThanEqual(layer,vec2(0))) && all(lessThanEqual(layer,vec2(1)))){
       c=mix(c,room.rgb*vec3(1.19,1.17,1.02),room.a);
       tex.a=max(tex.a,room.a);
     }
   }
   if(tex.a<.25)discard;
   if(all(greaterThanEqual(layer,vec2(0))) && all(lessThanEqual(layer,vec2(1))))
     c*=1.-.44*texture(shadeTex,layer).a;
   vec2 grid=abs(fract(local.xy/100.+.5)-.5)*100./max(fwidth(local.xy),vec2(.01));
   c+=.038*(1.-smoothstep(.0,.9,min(grid.x,grid.y)));
 }else if(kind==1){
   c=interior?vec3(.9,.84,.63):mix(vec3(.49,.545,.51),vec3(.69,.65,.56),step(10.,local.z));
   vec2 seams=abs(fract(local.xy/5.)-.5)*5./max(fwidth(local.xy),vec2(.01));
   c*=.93+.07*smoothstep(.0,.8,min(seams.x,seams.y));
 }else if(kind<6){
   float light=kind==2?.59:kind==3?.94:kind==4?.78:1.;
   c=vec3(.55,.53,.46)*light;
   if(!interior){
     vec2 wall=vec2(kind<4?local.y:local.x,local.z);
     vec2 cell=fract(wall/vec2(3.2,3.8));
     float detail=1.-smoothstep(.85,2.1,length(fwidth(wall)));
     vec2 win=smoothstep(vec2(.13,.11),vec2(.31,.29),abs(cell-.5));
     c=mix(c,vec3(.13,.20,.205),(1.-max(win.x,win.y))*detail);
     c*=1.-.20*smoothstep(.35,.5,abs(cell.y-.5))*detail;
   }
   c*=.68+.32*smoothstep(.0,3.,local.z);
 }else{
   c=vec3(.22,.32,.205)*(kind==6?1.18:kind==7?.96:kind==8?.53:.76);
   c*=.8+local.z*.042;
 }
 if(heat){
   vec4 h=texture(heatTex,local.xy/size);
   c=mix(c,h.rgb,h.a);
 }
 float alpha=1.;
 if(kind>0 && kind<6){
   vec2 st=gl_FragCoord.xy/pixels;
   alpha-=.82*texture(clearMask,vec2(st.x,1.-st.y)).a;
 }
 pixel=vec4(c,alpha);
}`;
let scene = null,
  gl = null,
  program = null,
  sceneUnavailable = false;
function graphics() {
  const view = $('#scene');
  if (!gl) {
    gl = view.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: true,
    });
    if (!gl) throw Error('WebGL2');
    view.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      program = null;
      scene = null;
      disable3d();
    });
    view.addEventListener('webglcontextrestored', () => {
      sceneUnavailable = false;
    });
  }
  if (program) return;
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enableVertexAttribArray(0);
  program = {};
  for (const name of [
    'planTex',
    'shadeTex',
    'layerTex',
    'heatTex',
    'clearMask',
    'pixels',
    'planBox',
    'layerBox',
    'size',
    'camera',
    'rotation',
    'viewport',
    'interior',
    'heat',
  ]) {
    program[name] = gl.getUniformLocation(p, name);
  }
}
function releaseScene() {
  if (scene) {
    for (const t of scene.textures) gl.deleteTexture(t);
    gl.deleteBuffer(scene.buffer);
    scene = null;
  }
  const view = $('#scene');
  if (!view.hidden) {
    view.hidden = true;
    view.width = view.height = 1;
  }
}
function disable3d() {
  sceneUnavailable = true;
  releaseScene();
  S.view3d = false;
  if (mini) hud();
  else {
    save();
    redraw();
  }
  toast('Аппаратное 3D недоступно. Включена карта 2D.');
}
function uploadTexture(index, name, image, limit) {
  gl.activeTexture(gl.TEXTURE0 + index);
  if (!scene.textures[index]) scene.textures[index] = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, scene.textures[index]);
  gl.uniform1i(program[name], index);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  if (!image) image = surface(1, 1).canvas;
  const scale = Math.min(1, limit / Math.max(image.width, image.height));
  if (scale < 1) {
    const ctx = surface(Math.round(image.width * scale), Math.round(image.height * scale));
    ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
    image = ctx.canvas;
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  scene.textureBytes[index] = Math.ceil((image.width * image.height * 4 * 4) / 3);
}
function buildScene() {
  releaseScene();
  graphics();
  const r = mapRect(),
    mesh = makeMesh(r, floorImage),
    size = mapSize(),
    limit = mini ? 896 : 1536;
  scene = {
    base,
    floor: floorImage?.image,
    textures: [],
    textureBytes: [],
    frames: 0,
    buffer: gl.createBuffer(),
    count: mesh.vertices.length / 4,
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, scene.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  uploadTexture(0, 'planTex', base, scene.floor ? limit / 2 : limit);
  uploadTexture(1, 'shadeTex', mesh.shadow, 768);
  uploadTexture(2, 'layerTex', scene.floor, limit);
  gl.uniform2f(program.size, size.w, size.h);
  gl.uniform4f(program.planBox, r.x, r.y, r.w, r.h);
  const b = mesh.area;
  gl.uniform4f(program.layerBox, b.x, b.y, b.w, b.h);
  gl.uniform1i(program.interior, !!scene.floor);
  if (gl.getError() !== gl.NO_ERROR) throw Error('GPU upload');
}
function visibilityMask(a, player, route) {
  // The mesh starts with the ground. Fade only the overlapping roof and wall pixels.
  const scale = Math.min(1, (mini ? 160 : 320) / Math.max(a.W,a.H));
  const w = Math.max(1,Math.round(a.W*scale)), h = Math.max(1,Math.round(a.H*scale));
  if (scene.mask?.canvas.width !== w || scene.mask.canvas.height !== h) scene.mask = surface(w,h);
  const ctx = scene.mask;
  ctx.setTransform(w/a.W,0,0,h/a.H,0,0);
  ctx.clearRect(0,0,a.W,a.H);
  ctx.lineJoin = ctx.lineCap = 'round';
  if (route?.length) {
    ctx.beginPath();
    ctx.moveTo(...screen(player || S.start, a));
    for (const o of route) {
      if (!o.p) continue;
      if (S.roads && o.path) for (const p of o.path) ctx.lineTo(...screen(p,a));
      if (o.stairs) ctx.lineTo(...screen(o.stairs.p,a));
      ctx.lineTo(...screen(o.p,a));
    }
    ctx.lineWidth = mini ? 22 : 32;
    ctx.stroke();
  }
  if (player) {
    const [x,y] = screen(player,a), radius = mini ? 56 : 88;
    const fade = ctx.createRadialGradient(x,y,radius*.48,x,y,radius);
    fade.addColorStop(0,'black');
    fade.addColorStop(1,'transparent');
    ctx.fillStyle = fade;
    ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
  }
  return ctx.canvas;
}
function renderScene(a, heat) {
  if (!scene || scene.base !== base || scene.floor !== floorImage?.image) buildScene();
  const view = gl.canvas;
  const scale = Math.min(devicePixelRatio, Math.sqrt((mini ? 300000 : 1250000) / (a.W * a.H)));
  const w = Math.round(a.W * scale),
    h = Math.round(a.H * scale);
  view.hidden = false;
  view.style.clipPath = mini && S.shape === 'round' ? 'circle(closest-side)' : '';
  if (view.width !== w || view.height !== h) {
    view.width = w;
    view.height = h;
  }
  const player = S.clearView && inMap(fix()?.p) ? fix().p : null;
  const route = S.clearView && !replaying && (player || S.start) && S.layers.includes('route') ? plan.order : null;
  const key = [w, h, a.W, a.H, a.shift, a.cx, a.cy, a.k, a.cs, a.sn, a.pitch, !!heat,
    player, route ? S.start : null, S.roads].join('/');
  if (scene.key === key && scene.heat === heat && scene.route === route) return;
  scene.route = route;
  const clear = !!(player || route?.length);
  if (clear || scene.clear !== clear) {
    uploadTexture(4, 'clearMask', clear ? visibilityMask(a,player,route) : null, 320);
    scene.clear = clear;
  }
  gl.uniform2f(program.pixels,w,h);
  if (!scene.textures[3] || scene.heat !== heat) {
    uploadTexture(3, 'heatTex', heat, 1024);
    scene.heat = heat;
  }
  gl.viewport(0, 0, w, h);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform1i(program.heat, !!heat);
  gl.uniform3f(program.viewport, a.W, a.H, a.shift);
  gl.uniform4f(program.camera, (a.cx * a.w) / a.k, (a.cy * a.h) / a.k, a.k, a.focal);
  gl.uniform4f(program.rotation, a.cs, a.sn, a.pitch, a.sin);
  gl.drawArrays(gl.TRIANGLES, 0, scene.count);
  scene.key = key;
  scene.frames++;
}
