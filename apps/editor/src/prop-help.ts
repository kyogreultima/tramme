// The help of a property or an effect shown on hover (plan S9.3): its own description where it has one, else a sentence
// kept here by its name (one for the many shapes and effects that share a name), by the family a colour control belongs
// to, or one made of its label, its range and its unit. Every property and every effect has a sentence.

import type { PropDef } from '@tramme/core';
import { m, t, tr } from './i18n/index.ts';

/** what a property belongs to: a kind of layer, an effect, or the transform every layer has */
export interface HelpOwner { kind: 'node' | 'effect' | 'transform'; type: string }

/** a sentence by a property's name, or by its name and type where the two differ ('size:vec2') */
const BY_NAME: Record<string, string> = { "loop:enum": m('propHelp.loopEnum'), "loop:bool": m('propHelp.loopBool'), "size:vec2": m('propHelp.sizeVec2'), "size:number": m('propHelp.sizeNumber'), "fill": m('propHelp.fill'), "stroke": m('propHelp.stroke'), "strokeWidth": m('propHelp.strokeWidth'), "dashGap": m('propHelp.dashGap'), "lineCap": m('propHelp.lineCap'), "lineJoin": m('propHelp.lineJoin'), "radius": m('propHelp.radius'), "roundness": m('propHelp.roundness'), "font": m('propHelp.font'), "weight": m('propHelp.weight'), "italic": m('propHelp.italic'), "tracking": m('propHelp.tracking'), "lineHeight": m('propHelp.lineHeight'), "align": m('propHelp.align'), "uppercase": m('propHelp.uppercase'), "underline": m('propHelp.underline'), "strike": m('propHelp.strike'), "baseline": m('propHelp.baseline'), "verticalAlign": m('propHelp.verticalAlign'), "box": m('propHelp.box'), "boxRadius": m('propHelp.boxRadius'), "boxPadding": m('propHelp.boxPadding'), "color": m('propHelp.color'), "colorA": m('propHelp.colorA'), "colorB": m('propHelp.colorB'), "colorC": m('propHelp.colorC'), "amount": m('propHelp.amount'), "strength": m('propHelp.strength'), "intensity": m('propHelp.intensity'), "angle": m('propHelp.angle'), "softness": m('propHelp.softness'), "feather": m('propHelp.feather'), "threshold": m('propHelp.threshold'), "opacity": m('propHelp.opacity'), "saturation": m('propHelp.saturation'), "hue": m('propHelp.hue'), "brightness": m('propHelp.brightness'), "contrast": m('propHelp.contrast'), "seed": m('propHelp.seed'), "speed": m('propHelp.speed'), "fadeIn": m('propHelp.fadeIn'), "fadeOut": m('propHelp.fadeOut'), "fit": m('propHelp.fit'), "crop": m('propHelp.crop'), "start": m('propHelp.start'), "end": m('propHelp.end'), "startHead": m('propHelp.startHead'), "endHead": m('propHelp.endHead'), "headSize": m('propHelp.headSize'), "code": m('propHelp.code'), "text": m('propHelp.text'), "image": m('propHelp.image'), "video": m('propHelp.video'), "audio": m('propHelp.audio'), "comp": m('propHelp.comp'), "muted": m('propHelp.muted'), "yaw": m('propHelp.yaw'), "pitch": m('propHelp.pitch'), "rate": m('propHelp.rate'), "life": m('propHelp.life'), "lifeVar": m('propHelp.lifeVar'), "emitter": m('propHelp.emitter'), "emitterSize": m('propHelp.emitterSize'), "direction": m('propHelp.direction'), "spread": m('propHelp.spread'), "speedVar": m('propHelp.speedVar'), "gravity": m('propHelp.gravity'), "drag": m('propHelp.drag'), "spin": m('propHelp.spin'), "sizeEnd": m('propHelp.sizeEnd'), "sizeVar": m('propHelp.sizeVar'), "colorEnd": m('propHelp.colorEnd'), "max": m('propHelp.max'), "cohesion": m('propHelp.cohesion'), "separation": m('propHelp.separation'), "alignment": m('propHelp.alignment'), "format": m('propHelp.format'), "decimals": m('propHelp.decimals'), "grouping": m('propHelp.grouping'), "tl": m('propHelp.tl'), "tr": m('propHelp.tr'), "bl": m('propHelp.bl'), "br": m('propHelp.br'), "blur": m('propHelp.blur'), "offset": m('propHelp.offset'), "width": m('propHelp.width'), "height": m('propHelp.height'), "thickness": m('propHelp.thickness'), "length": m('propHelp.length'), "count": m('propHelp.count'), "spacing": m('propHelp.spacing'), "padding": m('propHelp.padding'), "path": m('propHelp.path'), "sides": m('propHelp.sides'), "points": m('propHelp.points'), "turns": m('propHelp.turns'), "amplitude": m('propHelp.amplitude'), "wavelength": m('propHelp.wavelength'), "phase": m('propHelp.phase'), "zoom": m('propHelp.zoom'), "shadow": m('propHelp.shadow'), "tint": m('propHelp.tint'), "levels": m('propHelp.levels'), "dark": m('propHelp.dark'), "paper": m('propHelp.paper'), "ink": m('propHelp.ink'), "glow": m('propHelp.glow'), "noise": m('propHelp.noise'), "jitter": m('propHelp.jitter'), "p": m('propHelp.p') };
const TRANSFORM: Record<string, string> = { anchor: m('propHelp.tfAnchor'), position: m('propHelp.tfPosition'), scale: m('propHelp.tfScale'), rotation: m('propHelp.tfRotation'), opacity: m('propHelp.tfOpacity') };
const EFFECTS: Record<string, string> = { "fx.blur": m('propHelp.fxBlur'), "fx.color": m('propHelp.fxColor'), "fx.glow": m('propHelp.fxGlow'), "fx.shadow": m('propHelp.fxShadow'), "fx.tint": m('propHelp.fxTint'), "look.bloom": m('propHelp.lookBloom'), "look.exposure": m('propHelp.lookExposure'), "look.grain": m('propHelp.lookGrain') };
const WORDS: Record<string, string> = { "range.reds": m('propHelp.rangeReds'), "range.yellows": m('propHelp.rangeYellows'), "range.greens": m('propHelp.rangeGreens'), "range.cyans": m('propHelp.rangeCyans'), "range.blues": m('propHelp.rangeBlues'), "range.magentas": m('propHelp.rangeMagentas'), "range.whites": m('propHelp.rangeWhites'), "range.neutrals": m('propHelp.rangeNeutrals'), "range.blacks": m('propHelp.rangeBlacks'), "range.shadows": m('propHelp.rangeShadows'), "range.midtones": m('propHelp.rangeMidtones'), "range.highlights": m('propHelp.rangeHighlights'), "ink.cyan": m('propHelp.inkCyan'), "ink.magenta": m('propHelp.inkMagenta'), "ink.yellow": m('propHelp.inkYellow'), "ink.black": m('propHelp.inkBlack'), "ch.red": m('propHelp.chRed'), "ch.green": m('propHelp.chGreen'), "ch.blue": m('propHelp.chBlue'), "col.red": m('propHelp.colRed'), "col.orange": m('propHelp.colOrange'), "col.yellow": m('propHelp.colYellow'), "col.green": m('propHelp.colGreen'), "col.aqua": m('propHelp.colAqua'), "col.blue": m('propHelp.colBlue'), "col.purple": m('propHelp.colPurple'), "col.magenta": m('propHelp.colMagenta'), "measure.saturation": m('propHelp.measureSaturation'), "measure.luminance": m('propHelp.measureLuminance') };
/** owners where a name means something else: their help falls back to the property's label */
const EXCEPT: Record<string, string[]> = {"lineHeight": ["text.counter", "text.number"], "hue": ["fx.secondary"], "saturation": ["fx.secondary"]};

const word = (k: string) => t(WORDS[k]);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** a colour control's sentence, by the family of names it belongs to */
function family(name: string): string | null {
  let x: RegExpMatchArray | null;
  if ((x = name.match(/^(reds|yellows|greens|cyans|blues|magentas|whites|neutrals|blacks)(Cyan|Magenta|Yellow|Black)$/))) return t('propHelp.famSelective', { ink: word(`ink.${x[2].toLowerCase()}`), range: word(`range.${x[1]}`) });
  if ((x = name.match(/^(red|green|blue)From(Red|Green|Blue)$/))) return t('propHelp.famMixer', { from: word(`ch.${x[2].toLowerCase()}`), to: word(`ch.${x[1]}`) });
  if ((x = name.match(/^(red|orange|yellow|green|aqua|blue|purple|magenta)(Saturation|Luminance)$/))) return t('propHelp.famHsl', { measure: word(`measure.${x[2].toLowerCase()}`), colour: word(`col.${x[1]}`) });
  if ((x = name.match(/^(red|green|blue)Out(Black|White)$/))) return t('propHelp.famOutLevels', { channel: word(`ch.${x[1]}`) });
  if (/^out(Black|White)$/.test(name)) return t('propHelp.famOutLevelsAll');
  if ((x = name.match(/^(shadows|midtones|highlights)(Red|Green|Blue|Level)$/))) return x[2] === 'Level' ? t('propHelp.famBalanceLevel', { range: word(`range.${x[1]}`) }) : t('propHelp.famBalance', { range: word(`range.${x[1]}`), colour: word(`ch.${x[2].toLowerCase()}`) });
  if ((x = name.match(/^(red|green|blue)$/))) return t('propHelp.famCurve', { channel: word(`ch.${x[1]}`) });
  return null;
}

/** a sentence made of a property's label, its range and its unit, for one no other sentence speaks of */
function fallback(def: PropDef, label: string): string {
  const unit = def.unit ? (def.unit === '%' || def.unit === 'x' ? def.unit : ` ${def.unit}`) : '';
  switch (def.type) {
    case 'number': {
      const range = def.min !== undefined && def.max !== undefined ? t('propHelp.fbRangeBoth', { min: def.min, max: def.max, unit })
        : def.min !== undefined ? t('propHelp.fbRangeMin', { min: def.min, unit }) : def.unit ? t('propHelp.fbRangeFree', { unit: def.unit }) : t('propHelp.fbRangeNone');
      return t('propHelp.fbNumber', { label, range });
    }
    case 'vec2': return t('propHelp.fbVec2', { label, unit: def.unit ? `, ${def.unit}` : '' });
    case 'bool': return t('propHelp.fbBool', { label });
    case 'enum': return def.options?.length ? t('propHelp.fbEnum', { label, options: def.options.join(', ') }) : t('propHelp.fbOther', { label });
    case 'color': return t('propHelp.fbColor', { label });
    case 'paint': return t('propHelp.fbPaint', { label });
    case 'asset': case 'assets': return t('propHelp.fbAsset', { label });
    case 'string': case 'text': return t('propHelp.fbText', { label });
    case 'layer': return t('propHelp.fbLayer', { label });
    case 'comp': return t('propHelp.fbComp', { label });
    case 'json': return t('propHelp.fbJson', { label });
    case 'path': return t('propHelp.fbPath', { label });
    case 'ease': return t('propHelp.fbEase', { label });
    default: return t('propHelp.fbOther', { label });
  }
}

/** the sentence of a property, from the most particular to the most general */
export function propHelpText(owner: HelpOwner, name: string, def: PropDef, label: string): string {
  // its own description, when it is a sentence; a few words of its own ('in stops') are added to the sentence found below
  const own = tr(def.description).trim();
  if (own.split(/\s+/).length >= 3) return cap(own);
  const found = sentence(owner, name, def, label);
  return own ? found.replace(/\.$/, ` (${own}).`) : found;
}

function sentence(owner: HelpOwner, name: string, def: PropDef, label: string): string {
  if (owner.kind === 'transform' && TRANSFORM[name]) return t(TRANSFORM[name]);
  const fam = family(name);
  if (fam) return fam;
  if (!EXCEPT[name]?.includes(owner.type)) {
    const key = BY_NAME[`${name}:${def.type}`] ?? BY_NAME[name];
    if (key) return t(key);
  }
  if (/^p\d$/.test(name) && def.type === 'number') return t(BY_NAME.p, { name });
  return fallback(def, label);
}

/** the sentence of an effect: its own description, else one kept here, else its title */
export function effectHelpText(type: string, def: { title?: string; description?: string }): string {
  const own = tr(def.description);
  if (own) return cap(own);
  if (EFFECTS[type]) return t(EFFECTS[type]);
  return t('propHelp.fbEffect', { title: tr(def.title) || type });
}
