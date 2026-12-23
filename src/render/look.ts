import { DataArrayTexture, GLSL3, LinearFilter, Matrix3, Matrix4, Mesh, PlaneGeometry, Quaternion, RedFormat, ShaderMaterial, Texture, Vector2, Vector4 } from 'three';
import type { View } from '../geom';
import { MASK, type Box } from '../vision/types';

/** The worlds the camera picture can be repainted into. */
export const WORLDS = ['real', 'ghost', 'blocks', 'zombie', 'comic'] as const;
export type World = 0 | 1 | 2 | 3 | 4;
/** Real people that can be outlined at once. */
export const SLOTS = 4;

/** A 360 degree photo can stand in for the camera; angles in radians. */
export interface Pano { left: number; width: number; top: number; height: number }

const frag = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
in vec2 p;
out vec4 frag;
uniform sampler2D map;
uniform mat3 cam, inv;
uniform vec2 half_, centre, videoTan;
uniform vec4 pano;
uniform sampler2DArray people;
uniform vec4 spot[4], tint[4];
uniform float zoom, time, lookA, lookB, turn, flash, hurt, low, aspect;

float hash(vec2 v) { v = fract(v * vec2(123.34, 456.21)); v += dot(v, v + 45.32); return fract(v.x * v.y); }
float hash3(vec3 v) { v = fract(v * .3183 + .1); v *= 17.; return fract(v.x * v.y * v.z * (v.x + v.y + v.z)); }
float noise(vec3 v) {
  vec3 i = floor(v), f = fract(v); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }

/** Camera picture in a world direction, so every effect stays pinned to the real scene as the phone turns. */
vec3 scene(vec3 d) {
#ifdef PANO
  float yaw = atan(-d.x, -d.z), mid = pano.x - pano.y * .5;
  yaw = mid + mod(yaw - mid + 3.14159265, 6.2831853) - 3.14159265;
  return texture(map, vec2((pano.x - yaw) / pano.y, 1. - (pano.z - asin(clamp(d.y, -1., 1.))) / pano.w)).rgb;
#else
  vec3 c = inv * d;
  return texture(map, clamp(.5 + .5 * (c.xy / -c.z) / videoTan, .001, .999)).rgb;
#endif
}
vec3 ray(vec2 q) { return normalize(cam * vec3((centre + q / zoom) * half_, -1.)); }

vec3 real(vec3 d) {
  vec3 c = scene(d);
  c = mix(vec3(luma(c)), c, 1.12);
  return (c - .5) * 1.07 + .5;
}

vec3 ghost(vec3 d) {
  vec3 c = scene(d);
  float l = luma(c);
  vec3 rx = cam[0] * .0022, ry = cam[1] * .0022;
  float gx = luma(scene(normalize(d + rx))) - luma(scene(normalize(d - rx)));
  float gy = luma(scene(normalize(d + ry))) - luma(scene(normalize(d - ry)));
  float edge = smoothstep(.12, .62, length(vec2(gx, gy)));
  float day = smoothstep(.55, .92, l);              // bright sky and white paint would give daytime away
  float night = pow(l, 1.5) * (1. - day * .86);
  vec3 col = mix(vec3(.003, .010, .018), vec3(.11, .26, .31), night);
  // Torch on the gun: a warm pool that shows real colour.
  vec2 q = p * vec2(aspect, 1.);
  float torch = smoothstep(.98, .05, length(q + vec2(.0, .06))) * (.86 + .14 * noise(vec3(time * 9., 0., 0.)));
  col += c * vec3(1., .93, .76) * torch * (1.0 - day * .55);
  float pulse = .45 + .55 * noise(vec3(d.xz * 3., time * .7));
  col += edge * vec3(.10, .85, .62) * (.05 + .34 * pulse) * (1. - torch * .85);
  // Ground mist, thickest just under the horizon.
  float n = noise(d * 5. + vec3(time * .16, -time * .05, time * .1)) * .6 + noise(d * 13. - vec3(time * .22, 0., 0.)) * .4;
  float mist = smoothstep(.32, .85, n) * smoothstep(.22, -.06, d.y) * smoothstep(-.75, -.12, d.y);
  col = mix(col, vec3(.16, .42, .40) + torch * .12, mist * .62);
  col += (hash(p * 731. + fract(time)) - .5) * .045;
  return col * (1.06 - .55 * smoothstep(.5, 1.7, length(p)));
}

const vec3 PAL[22] = vec3[22](
  vec3(.93,.94,.94), vec3(.74,.75,.76), vec3(.52,.53,.55), vec3(.34,.35,.38), vec3(.18,.19,.22), vec3(.08,.08,.10),
  vec3(.43,.68,.24), vec3(.30,.52,.18), vec3(.19,.37,.15), vec3(.56,.76,.36), vec3(.12,.25,.12),
  vec3(.55,.39,.25), vec3(.39,.27,.18), vec3(.72,.57,.37), vec3(.84,.77,.56),
  vec3(.66,.31,.23), vec3(.48,.22,.18), vec3(.88,.68,.20), vec3(.86,.45,.17),
  vec3(.36,.56,.80), vec3(.22,.36,.58), vec3(.55,.70,.72));

vec3 blocks(vec3 d) {
  float yaw = atan(-d.x, -d.z), pitch = asin(clamp(d.y, -1., 1.));
  const float S = .036;
  vec2 g, cell; vec3 c0; float face = 1.;
  if (pitch < -.2) {
    // Below the horizon the phone's height is known, so the ground gets true perspective blocks.
    float t = -1.55 / d.y;
    const float G = .34;
    g = d.xz * t / G; cell = floor(g);
    vec2 w = (cell + .5) * G;
    c0 = normalize(vec3(w.x, -1.55, w.y));
    face = 1.04;
  } else {
    g = vec2(-yaw, pitch) / S; cell = floor(g);
    vec2 a = (cell + .5) * S;
    c0 = vec3(sin(a.x) * cos(a.y), sin(a.y), -cos(a.x) * cos(a.y));
  }
  vec2 f = fract(g);
  vec3 u = normalize(cross(vec3(0., 1., 0.), c0)) * S * .3, v = vec3(0., S * .3, 0.);
  vec3 c = (scene(c0) * 2. + scene(normalize(c0 + u)) + scene(normalize(c0 - u)) + scene(normalize(c0 + v)) + scene(normalize(c0 - v))) / 6.;
  c = mix(vec3(luma(c)), c, 1.55); c = (c - .5) * 1.12 + .53;
  float best = 9.; int id = 0;
  for (int i = 0; i < 22; i++) { vec3 k = PAL[i] - c; float m = dot(k * k, vec3(.9, 1.2, .8)); if (m < best) { best = m; id = i; } }
  vec3 col = PAL[id];
  vec2 t8 = floor(f * 8.);
  float grain = hash(cell * 1.7 + t8 * .37 + float(id));
  float lum = luma(c);
  if (pitch > .1 && lum > .66) {
    // Open sky becomes flat blue with square clouds.
    float cloud = step(.56, noise(vec3(floor(g / vec2(3., 1.)) * .23, floor(time * .5) * .04)));
    col = mix(vec3(.45, .70, .96), vec3(.97), cloud * .9) * (.97 + .03 * grain);
  } else if (id >= 6 && id <= 10) col *= grain > .72 ? .72 : grain < .2 ? 1.16 : 1.;             // leaves and grass
  else if (id == 15 || id == 16) { float row = floor(f.y * 4.), m = step(.8, fract(f.y * 4.)) + step(.86, fract(f.x * 2. + row * .5)); col *= m > 0. ? 1.32 : .94 + .1 * grain; } // brick
  else if (id >= 11 && id <= 13) col *= .9 + .16 * step(.5, hash(vec2(t8.y, cell.x)));      // planks
  else col *= .93 + .13 * grain;
  float hh = hash(cell), hl = hash(cell - vec2(1., 0.)), hu = hash(cell + vec2(0., 1.));
  float shade = 1. + (hh - .5) * .12;
  shade += (step(.875, f.y) + step(f.x, .125)) * .10 - (step(f.y, .125) + step(.875, f.x)) * .15;
  shade -= step(hh + .25, hl) * smoothstep(.4, 0., f.x) * .22 + step(hh + .25, hu) * smoothstep(.6, 1., f.y) * .26;
  return col * shade * face;
}

/** Dusk after the outbreak: burning sky, sick colours, drifting smoke. */
vec3 zombie(vec3 d) {
  vec3 c = scene(d);
  float l = luma(c), up = d.y;
  vec3 col = mix(vec3(l), c, .42) * vec3(.86, .88, .56);
  col = pow(col, vec3(1.35)) * 1.02;
  float sky = smoothstep(.52, .82, l) * smoothstep(-.02, .2, up);
  float smoke = noise(d * vec3(4., 9., 4.) + vec3(time * .06, time * .02, 0.)) * .65 + noise(d * 14. + vec3(time * .1, 0., 0.)) * .35;
  vec3 fire = mix(vec3(.96, .42, .10), vec3(.34, .05, .06), smoothstep(.0, .75, up + smoke * .3 - .15));
  col = mix(col, fire * (.55 + smoke * .7), sky * .92);
  float haze = smoothstep(.3, .8, smoke) * smoothstep(.3, -.02, up) * smoothstep(-.6, -.05, up);
  col = mix(col, vec3(.40, .26, .13), haze * .55);
  // Embers rising past the lens.
  vec2 e = p * vec2(aspect, 1.) * 9. + vec2(sin(time * .7 + p.y * 5.) * .5, -time * 1.3);
  vec2 cell = floor(e), f = fract(e) - .5 - (vec2(hash(cell), hash(cell + 7.)) - .5) * .7;
  col += vec3(1., .45, .1) * smoothstep(.055, .0, length(f)) * step(.86, hash(cell + 3.)) * (.5 + .5 * sin(time * 8. + hash(cell) * 40.));
  col += (hash(p * 731. + fract(time)) - .5) * .05;
  return col * (1.1 - .5 * smoothstep(.5, 1.7, length(p)));
}

/** Ink lines, flat colour and printed dots. */
vec3 comic(vec3 d) {
  vec3 c = scene(d);
  vec3 rx = cam[0] * .0026, ry = cam[1] * .0026;
  vec3 a = scene(normalize(d + rx)), b = scene(normalize(d - rx)), e = scene(normalize(d + ry)), g = scene(normalize(d - ry));
  float ink = smoothstep(.2, .46, length(vec2(luma(a) - luma(b), luma(e) - luma(g))));
  c = pow((c + a + b + e + g) * .2, vec3(.78));
  float l = luma(c);
  c = mix(vec3(l), c, 1.75);
  float step_ = floor(l * 4. + .5) / 4.;
  vec3 col = clamp(c * (step_ + .17) / max(l, .1), 0., 1.);
  col = mix(col, vec3(1., .96, .82), smoothstep(.72, .9, l) * .8);
  vec2 s = mat2(.866, -.5, .5, .866) * p * vec2(aspect, 1.) * 44.;
  float dots = length(fract(s) - .5), r = .62 * sqrt(clamp(1. - l * 1.25, 0., 1.));
  col = mix(col, col * vec3(.5, .46, .72), smoothstep(r + .08, r - .08, dots) * .7);
  return mix(col, vec3(.05, .04, .09), ink);
}

vec3 paint(float look, vec3 d) { return look < .5 ? real(d) : look < 1.5 ? ghost(d) : look < 2.5 ? blocks(d) : look < 3.5 ? zombie(d) : comic(d); }

/** Real people glow green while they are up and red once they are shot. */
vec3 bodies(vec3 c, vec3 d) {
#ifndef PANO
  vec3 q = inv * d;
  vec2 uv = .5 + .5 * (q.xy / -q.z) / videoTan;
  uv.y = 1. - uv.y;
  for (int i = 0; i < 4; i++) {
    if (tint[i].a <= 0.) continue;
    vec2 m = (uv - spot[i].xy) / spot[i].zw;
    if (m.x < 0. || m.y < 0. || m.x > 1. || m.y > 1.) continue;
    float z = float(i), a = texture(people, vec3(m, z)).r;
    float in_ = smoothstep(.35, .65, a);
    float near = min(min(texture(people, vec3(m + vec2(.022, 0.), z)).r, texture(people, vec3(m - vec2(.022, 0.), z)).r),
                     min(texture(people, vec3(m + vec2(0., .012), z)).r, texture(people, vec3(m - vec2(0., .012), z)).r));
    float line = in_ * (1. - smoothstep(.25, .6, near));
    float scan = .88 + .12 * sin(m.y * 90. - time * 7.);
    c = mix(c, tint[i].rgb * (.10 + luma(c) * 1.05) * scan, in_ * tint[i].a);
    c += line * tint[i].rgb * min(1., tint[i].a * 1.8);
  }
#endif
  return c;
}

void main() {
  vec3 d = ray(p);
  float side = lookA;
  float glow = 0.;
  if (turn < 1.) {
    // The world flips over tile by tile from the centre outwards.
    vec2 tile = floor(p * vec2(aspect, 1.) * 7.);
    float at = (length(tile) / 7. / (aspect + .4)) * .62 + hash(tile) * .22;
    float k = turn * 1.15 - at;
    side = k > .0 ? lookB : lookA;
    glow = smoothstep(.045, 0., abs(k)) * (1. - step(1., turn));
  } else side = lookB;
  vec3 c = bodies(paint(side, d), d);
  c += glow * vec3(1., .74, .16) * .6;
  c += flash * (abs(side - 1.) < .5 ? vec3(.5, .9, .7) : vec3(1., .82, .5)) * smoothstep(1.3, 0., length((p - vec2(.05, -.25)) * vec2(aspect, 1.))) * .42;
  float r = length(p * vec2(.92, 1.));
  c *= 1. - .34 * smoothstep(.75, 1.5, r);
  c = mix(c, vec3(luma(c)), low * .75);
  c = mix(c, vec3(.78, .06, .03), hurt * smoothstep(.35, 1.35, r) * .85);
  frag = vec4(c, 1.);
}`;

/** Paints the camera picture (or a stand-in panorama) full screen in the chosen world. */
export class Look {
  readonly mesh: Mesh;
  readonly u;
  private m4 = new Matrix4();
  private mat: ShaderMaterial;
  private masks = new DataArrayTexture(new Uint8Array(MASK * MASK * SLOTS), MASK, MASK, SLOTS);
  private shown = Array.from({ length: SLOTS }, () => '');

  constructor() {
    this.masks.format = RedFormat;
    this.masks.minFilter = this.masks.magFilter = LinearFilter;
    this.masks.needsUpdate = true;
    this.u = {
      map: { value: null as Texture | null }, people: { value: this.masks }, spot: { value: Array.from({ length: SLOTS }, () => new Vector4()) }, tint: { value: Array.from({ length: SLOTS }, () => new Vector4()) }, cam: { value: new Matrix3() }, inv: { value: new Matrix3() },
      half_: { value: new Vector2() }, centre: { value: new Vector2() }, videoTan: { value: new Vector2() },
      pano: { value: new Vector4() },
      zoom: { value: 1 }, time: { value: 0 }, lookA: { value: 0 }, lookB: { value: 0 }, turn: { value: 1 },
      flash: { value: 0 }, hurt: { value: 0 }, low: { value: 0 }, aspect: { value: 1 },
    };
    this.mat = new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.u, depthTest: false, depthWrite: false, defines: {},
      vertexShader: 'out vec2 p; void main() { p = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: frag,
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.mat);
    this.mesh.frustumCulled = false;
  }

  /** Switch between the camera and a stand-in photo. */
  source(map: Texture, pano?: Pano) {
    this.u.map.value = map;
    if (pano) this.u.pano.value.set(pano.left, pano.width, pano.top, pano.height);
    if (!!pano !== 'PANO' in this.mat.defines) {
      this.mat.defines = pano ? { PANO: 1 } : {};
      this.mat.needsUpdate = true;
    }
  }

  /** Paint one real person. `key` changes when the outline does, so it is only uploaded when new. */
  person(slot: number, key: string, mask: Uint8Array | null, at: Box | null, r = 0, g = 0, b = 0, a = 0) {
    this.u.tint.value[slot].set(r, g, b, mask && at ? a : 0);
    if (!mask || !at) return;
    this.u.spot.value[slot].set(at.x, at.y, at.w, at.h);
    if (this.shown[slot] === key) return;
    this.shown[slot] = key;
    (this.masks.image.data as Uint8Array).set(mask, slot * MASK * MASK);
    this.masks.addLayerUpdate(slot);
    this.masks.needsUpdate = true;
  }

  update(view: View, q: Quaternion, time: number) {
    const u = this.u;
    u.cam.value.setFromMatrix4(this.m4.makeRotationFromQuaternion(q));
    u.inv.value.copy(u.cam.value).transpose();
    u.half_.value.set(view.tanH * view.visW, view.tanV * view.visH);
    u.videoTan.value.set(view.tanH, view.tanV);
    u.centre.value.set(view.cx, view.cy);
    u.zoom.value = view.zoom;
    u.time.value = time % 600;
    u.aspect.value = view.screenW / view.screenH;
  }
}
