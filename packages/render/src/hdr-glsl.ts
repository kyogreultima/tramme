// The HDR signals' curves, written once for the way out (an HDR export, compositor.ts) and the way in (a phone's HDR
// video shown in SDR, hdr-frame.ts, plan N12.3). SDR white sits at BT.2408's reference white: 203 cd/m² in PQ, 75 % of
// the signal in HLG, the scene light 0.2647 (the light 1 of an SDR picture).

export const HDR_GLSL = `
const mat3 TO2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0114, 0.8956);
const mat3 FROM2020 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
const float HLG_WHITE = 0.2647;
vec3 pq(vec3 nits){
  vec3 y = pow(clamp(nits / 10000., 0., 1.), vec3(0.1593017578125));
  return pow((0.8359375 + 18.8515625*y) / (1. + 18.6875*y), vec3(78.84375));
}
vec3 pqNits(vec3 e){
  vec3 p = pow(clamp(e, 0., 1.), vec3(1. / 78.84375));
  return 10000. * pow(max(p - 0.8359375, 0.) / (18.8515625 - 18.6875*p), vec3(1. / 0.1593017578125));
}
vec3 hlg(vec3 e){
  e = max(e, 0.);
  return mix(sqrt(3.*e), 0.17883277*log(max(12.*e - 0.28466892, 1e-6)) + 0.55991073, step(1./12., e));
}
vec3 hlgScene(vec3 x){
  x = clamp(x, 0., 1.);
  return mix(x*x/3., (exp((x - 0.55991073)/0.17883277) + 0.28466892)/12., step(0.5, x));
}
`;
