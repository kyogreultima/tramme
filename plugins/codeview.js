// Code and terminal on screen, for developer tools and product films: code
// that types, changes (a diff of tokens: what both versions share slides,
// the rest leaves and arrives) and points at itself, and a terminal session
// that runs — commands typed, output arriving, waits holding. The lexer is a
// table of sticky regexes per language, written here so the colours derive
// from the tokens at a contrast the format can read. The code-screen tool
// lays it in the walkthrough pack's window frame; the code-legibility check
// flags what a phone cannot read.

// ── seeded rhythm ────────────────────────────────────────────
const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * One time per character: when it appears. Deterministic (the same seed gives
 * the same rhythm), uneven like a person typing, a pause at each line's end.
 * `cps` is the average pace, 18 characters a second by default.
 */
export function typingTimes(text, seed = 1, cps = 18, letters = (s) => [...s]) {
  const rnd = mulberry32(seed >>> 0);
  const out = [];
  let t = 0;
  // one key per letter as a reader counts them (the host's graphemes: an emoji, an accented letter; plan C11)
  for (const ch of letters(String(text))) {
    out.push(t);
    let step = (0.55 + rnd() * 0.9) / cps;
    if (ch === '\n') step += 6 / cps;
    t += step;
  }
  return out;
}

// ── the lexer ────────────────────────────────────────────────
const words = (list) => new RegExp(`(?:${list.join('|')})\\b`, 'y');

const wordsI = (list) => new RegExp(`(?:${list.join('|')})\\b`, 'iy');
const PY_BUILTIN = ['print', 'len', 'range', 'open', 'str', 'int', 'float', 'list', 'dict', 'set', 'tuple', 'bool', 'super', 'isinstance', 'enumerate', 'zip', 'map', 'filter', 'sorted', 'sum', 'min', 'max', 'abs', 'type'];
const RS_NUM = ['u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize', 'f32', 'f64', 'bool', 'char', 'str'];
const SH_BUILTIN_KW = ['set', 'source', 'export', 'local', 'shift', 'trap', 'return'];
const SQL_TYPES = ['integer', 'int', 'bigint', 'smallint', 'text', 'varchar', 'char', 'boolean', 'bool', 'timestamp', 'date', 'time', 'real', 'float', 'double', 'decimal', 'numeric', 'json', 'jsonb', 'uuid', 'blob'];
const C_PRIM = ['char', 'double', 'float', 'int', 'long', 'short', 'void', 'bool', 'size_t', 'signed', 'unsigned'];
const JAVA_PRIM = ['boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short', 'void'];
const CS_PRIM = ['bool', 'byte', 'char', 'decimal', 'double', 'float', 'int', 'long', 'object', 'string', 'void'];
const PHP_PRIM = ['string', 'int', 'float', 'bool', 'void', 'array', 'mixed', 'iterable', 'object', 'callable', 'never'];
const PHP_BUILTIN = ['count', 'strlen', 'array_map', 'array_filter', 'implode', 'explode', 'isset', 'empty', 'print_r', 'var_dump', 'json_encode', 'json_decode', 'in_array', 'sprintf'];
const LUA_BUILTIN = ['print', 'pairs', 'ipairs', 'setmetatable', 'getmetatable', 'tostring', 'tonumber', 'type', 'require', 'error', 'assert', 'pcall', 'select', 'next', 'rawget', 'rawset', 'unpack'];
const JS_KW = ['const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'class', 'extends', 'new', 'import', 'from', 'export', 'default', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'typeof', 'instanceof', 'in', 'of', 'switch', 'case', 'break', 'continue', 'delete', 'void', 'yield', 'static', 'get', 'set'];
const JS_CONST = ['null', 'undefined', 'true', 'false'];
const TS_KW = JS_KW.concat(['interface', 'enum', 'implements', 'private', 'public', 'protected', 'readonly', 'namespace', 'declare', 'abstract', 'as', 'satisfies', 'keyof', 'infer']);
const TS_PRIM = ['never', 'unknown', 'any', 'string', 'number', 'boolean', 'object', 'symbol'];
const PY_KW = ['def', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'import', 'from', 'as', 'class', 'try', 'except', 'finally', 'raise', 'with', 'lambda', 'yield', 'pass', 'break', 'continue', 'global', 'nonlocal', 'del', 'assert', 'async', 'await', 'is'];
const RS_KW = ['fn', 'let', 'mut', 'const', 'struct', 'enum', 'impl', 'trait', 'pub', 'use', 'mod', 'match', 'if', 'else', 'loop', 'while', 'for', 'in', 'return', 'break', 'continue', 'where', 'async', 'await', 'move', 'ref', 'dyn', 'crate', 'super', 'as', 'type', 'unsafe', 'extern', 'static'];
const GO_KW = ['func', 'package', 'import', 'var', 'const', 'type', 'struct', 'interface', 'map', 'chan', 'go', 'defer', 'if', 'else', 'for', 'range', 'return', 'switch', 'case', 'default', 'break', 'continue', 'fallthrough', 'select', 'goto'];
const GO_TYPES = ['int', 'int8', 'int16', 'int32', 'int64', 'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'float32', 'float64', 'string', 'bool', 'byte', 'rune', 'error', 'any'];
const SH_KW = ['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'do', 'done', 'case', 'esac', 'function', 'return', 'export', 'local', 'source', 'set', 'shift', 'trap', 'in'];
const SH_CMD = ['echo', 'cd', 'cat', 'grep', 'ls', 'rm', 'cp', 'mv', 'mkdir', 'printf', 'read', 'exit', 'test', 'wc', 'sed', 'awk', 'curl', 'git', 'npm', 'pnpm', 'node', 'sudo', 'chmod', 'touch', 'find', 'xargs', 'sort', 'head', 'tail', 'tar'];
const SQL_KW = ['select', 'from', 'where', 'and', 'or', 'not', 'insert', 'into', 'values', 'update', 'set', 'delete', 'create', 'table', 'drop', 'alter', 'add', 'join', 'left', 'right', 'inner', 'outer', 'on', 'as', 'group', 'by', 'order', 'having', 'limit', 'offset', 'distinct', 'union', 'all', 'null', 'is', 'in', 'like', 'between', 'case', 'when', 'then', 'else', 'end', 'primary', 'key', 'foreign', 'references', 'index', 'with', 'returning', 'asc', 'desc', 'true', 'false', 'count', 'sum', 'avg', 'min', 'max'];
const C_KW = ['auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long', 'register', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while', 'bool', 'size_t'];
const CPP_KW = C_KW.concat(['class', 'namespace', 'template', 'typename', 'public', 'private', 'protected', 'virtual', 'override', 'new', 'delete', 'using', 'try', 'catch', 'throw', 'operator', 'friend', 'constexpr', 'noexcept', 'explicit', 'mutable', 'static_cast', 'dynamic_cast']);
const JAVA_KW = ['abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float', 'for', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'super', 'switch', 'synchronized', 'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while', 'var', 'record', 'yield'];
const CS_KW = ['abstract', 'as', 'async', 'await', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue', 'decimal', 'default', 'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'finally', 'float', 'for', 'foreach', 'get', 'if', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace', 'new', 'object', 'operator', 'out', 'override', 'params', 'private', 'protected', 'public', 'readonly', 'record', 'ref', 'return', 'sealed', 'set', 'static', 'string', 'struct', 'switch', 'throw', 'try', 'typeof', 'using', 'var', 'virtual', 'void', 'while', 'yield'];
const KT_KW = ['package', 'import', 'class', 'interface', 'object', 'fun', 'val', 'var', 'if', 'else', 'when', 'for', 'while', 'do', 'return', 'break', 'continue', 'is', 'in', 'as', 'try', 'catch', 'finally', 'throw', 'data', 'sealed', 'enum', 'open', 'override', 'private', 'public', 'internal', 'protected', 'abstract', 'companion', 'suspend', 'inline', 'lateinit', 'by', 'init', 'constructor'];
const SWIFT_KW = ['import', 'class', 'struct', 'enum', 'protocol', 'extension', 'func', 'let', 'var', 'if', 'else', 'guard', 'switch', 'case', 'default', 'for', 'in', 'while', 'repeat', 'return', 'break', 'continue', 'throw', 'throws', 'try', 'catch', 'do', 'init', 'deinit', 'public', 'private', 'internal', 'fileprivate', 'open', 'static', 'override', 'mutating', 'async', 'await', 'some', 'any', 'where', 'as', 'is', 'inout', 'typealias', 'weak', 'lazy'];
const PHP_KW = ['abstract', 'and', 'array', 'as', 'break', 'case', 'catch', 'class', 'clone', 'const', 'continue', 'declare', 'default', 'do', 'echo', 'else', 'elseif', 'empty', 'enum', 'extends', 'final', 'finally', 'fn', 'for', 'foreach', 'function', 'global', 'if', 'implements', 'include', 'instanceof', 'interface', 'isset', 'list', 'match', 'namespace', 'new', 'or', 'print', 'private', 'protected', 'public', 'readonly', 'require', 'require_once', 'return', 'static', 'switch', 'throw', 'trait', 'try', 'unset', 'use', 'while', 'yield'];
const RB_KW = ['alias', 'and', 'begin', 'break', 'case', 'class', 'def', 'do', 'else', 'elsif', 'end', 'ensure', 'for', 'if', 'in', 'module', 'next', 'not', 'or', 'redo', 'rescue', 'retry', 'return', 'then', 'undef', 'unless', 'until', 'when', 'while', 'yield'];
const LUA_KW = ['and', 'break', 'do', 'else', 'elseif', 'end', 'for', 'function', 'goto', 'if', 'in', 'local', 'not', 'or', 'repeat', 'return', 'then', 'until', 'while'];
const DOCKER_KW = ['FROM', 'RUN', 'CMD', 'LABEL', 'EXPOSE', 'ENV', 'ADD', 'COPY', 'ENTRYPOINT', 'VOLUME', 'USER', 'WORKDIR', 'ARG', 'ONBUILD', 'STOPSIGNAL', 'HEALTHCHECK', 'SHELL', 'AS'];

const STR = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/y;
const DQ = /"(?:[^"\\\n]|\\.)*"/y;
const NUM = /0[xXbBoO][0-9a-fA-F_]+n?|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?n?/y;
const ID = /[A-Za-z_$][\w$]*/y;
const FN = /[A-Za-z_$][\w$]*(?=[ \t]*\()/y;
const TYPE = /[A-Z][A-Za-z0-9_]*\b/y;
/** a name read after a dot: a property, a field, a method held without a call */
const PROP = /(?<=\.)[A-Za-z_$][\w$]*/y;
const OP = /[+\-*/%=<>!&|^~?:]+/y;
const PUNCT = /[{}[\]();,.@#]/y;
const WS = /\s+/y;
const SLASH = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y;
const HASH = /#[^\n]*/y;
/** a regular expression literal where one can stand (after an operator, a bracket, `return` or a line's start) */
const REGEX = /(?<=(?:^|[(,=:[!&|?{};]|\breturn)[ \t]*)\/(?![*/])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[dgimsuyv]*/my;
/** a name directly before "(" */
const callOf = (list) => new RegExp(`(?:${list.join('|')})(?=[ \\t]*\\()`, 'y');

/** a string's escapes and printf placeholders as their own tokens (drawn as the string in the kit's colours) */
const escapes = (text) => {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/\\(?:x[0-9a-fA-F]{2}|u\{?[0-9a-fA-F]+\}?|.)|%[-+ #0]*\d*(?:\.\d+)?[diouxXeEfgGcsqvp%]/g)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), kind: 'str' });
    out.push({ text: m[0], kind: 'esc', kit: 'str' });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), kind: 'str' });
  return out;
};

/**
 * A string with code inside it (a JavaScript template's ${…}, Ruby's #{…}): the string's parts, the
 * delimiters, the code lexed in `lang`; every token drawn as the string in the kit's colours.
 */
const interpolated = (open, lang) => (text) => {
  const out = [];
  let i = 0, last = 0;
  while (i < text.length) {
    if (text[i] === '\\') { i += 2; continue; }
    if (text.startsWith(open, i)) {
      let depth = 1, j = i + open.length;
      for (; j < text.length && depth; j++) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; }
      if (depth) break;
      if (i > last) out.push(...escapes(text.slice(last, i)));
      out.push({ text: open, kind: 'tplp', kit: 'str' });
      for (const t of lex(text.slice(i + open.length, j - 1), lang)) out.push({ ...t, kit: 'str' });
      out.push({ text: '}', kind: 'tplp', kit: 'str' });
      i = last = j;
      continue;
    }
    i++;
  }
  if (last < text.length) out.push(...escapes(text.slice(last)));
  return out;
};

/** a shell's or PHP's double-quoted string: its $variables apart (drawn as the string in the kit's colours) */
const withVars = (text) => {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/\$\{[^}\n]*\}|\$[A-Za-z_]\w*(?:->\w+)?/g)) {
    if (m.index > last) out.push(...escapes(text.slice(last, m.index)));
    out.push({ text: m[0], kind: 'var', kit: 'str' });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(...escapes(text.slice(last)));
  return out;
};

/** the parameters a declaration names: after "function name(", "func (r T) name(", or before ") =>" */
const JS_PARAM = /(?<=\bfunction\b[^(\n]*\((?:[^()\n]*,)?[ \t]*(?:\.\.\.)?)[A-Za-z_$][\w$]*(?=[ \t]*[,)=:?])|(?<=\((?:[^()\n]*,)?[ \t]*)[A-Za-z_$][\w$]*(?=[ \t]*(?:[:=][^()\n]*)?(?:,[^()\n]*)?\)[ \t]*(?::[^=\n]*)?=>)|[A-Za-z_$][\w$]*(?=[ \t]*=>)/y;
/** a typed parameter (C, Java, C#): a name after its type, inside a declaration's brackets */
const TYPED_PARAM = /(?<=\((?:[^()\n]*,)?[ \t]*(?:final[ \t]+)?[\w<>[\],.]+[ \t]+)[a-z_]\w*(?=[ \t]*[,)])/y;

/**
 * A C-like language's row (C, C++, Java, C#, Kotlin, Swift, PHP): its comments, what comes `before` the rest,
 * its strings, then constants, keywords, built-in names, calls, names after a dot, types, names, operators.
 */
const cLike = ({ kw, prim = [], consts = ['true', 'false', 'null'], builtin = [], com = SLASH, str = STR, before = [], op = OP }) => [
  [WS, 'ws'], [com, 'com'], ...before, [str, escapes], [NUM, 'num'], [words(consts), 'const'], ...(prim.length ? [[words(prim), 'prim']] : []), [words(kw), 'kw'],
  ...(builtin.length ? [[callOf(builtin), 'builtin'], [words(builtin), 'builtin']] : []), [FN, 'fn'], [PROP, 'prop'], [TYPE, 'type'], [ID, 'id'], [op, 'op'], [PUNCT, 'punct'],
];

/**
 * The lexer's table: one row of sticky regexes per language, applied in order; a row is [regex, kind] or
 * [regex, kind, the kind the kit's colours draw it as], or [regex, a function that splits the match].
 * The kinds: kw (a keyword), builtin (the language's own names: this, self, a built-in function), prim (a
 * primitive type), const (true, nil…), str, esc (an escape or a placeholder in a string), tplp (a string's
 * code delimiters), regex, num, unit, com, fn (a call or a definition), call (Python's calls), type, ns (a
 * namespace), param (a declared parameter), cdecl (a name declared constant), field (a declared field),
 * assign (a name assigned), prop (after a dot), member (Lua's fields), key (an object's key, a CSS property),
 * value (a CSS value), qual (SQL's qualified names), tag, tagp (a tag's brackets) and attr (markup), sel (a CSS
 * selector), pseudo, hex (a CSS colour), var ($name), cmd (a shell command), arg (its words), opt (its flags),
 * deco (an annotation), import (an imported path), ins and del (a diff's lines), id, op, punct, ws.
 */
const RULES = {
  js: [[WS, 'ws'], [SLASH, 'com'], [/`(?:[^`\\]|\\.)*`/y, interpolated('${', 'js')], [/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/y, escapes], [REGEX, 'regex'], [NUM, 'num'], [words(JS_CONST), 'const'], [words(['this', 'super']), 'builtin'], [words(JS_KW), 'kw'], [/(?<=\bconst[ \t]+)[A-Za-z_$][\w$]*/y, 'cdecl'], [JS_PARAM, 'param'], [FN, 'fn'], [PROP, 'prop'], [ID, 'id'], [/:/y, 'punct'], [OP, 'op'], [PUNCT, 'punct']],
  ts: [[WS, 'ws'], [SLASH, 'com'], [/`(?:[^`\\]|\\.)*`/y, interpolated('${', 'ts')], [/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/y, escapes], [REGEX, 'regex'], [NUM, 'num'], [words(JS_CONST), 'const'], [words(['this', 'super', 'void'].concat(TS_PRIM)), 'builtin'], [words(TS_KW), 'kw'], [words(['type']), 'kw', 'id'], [/(?<=\bconst[ \t]+)[A-Za-z_$][\w$]*/y, 'cdecl'], [JS_PARAM, 'param'], [FN, 'fn'], [/(?<=^[ \t]*(?:(?:private|public|protected|readonly|static)[ \t]+)*)[A-Za-z_$][\w$]*(?=\??[ \t]*:)/my, 'field'], [PROP, 'prop'], [TYPE, 'type'], [ID, 'id'], [/:/y, 'punct'], [OP, 'op'], [PUNCT, 'punct']],
  py: [[WS, 'ws'], [HASH, 'com'], [/"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)/y, 'str'], [STR, escapes], [NUM, 'num'], [words(['None', 'True', 'False']), 'const'], [/(?<=\bdef[ \t]+)__\w+__/y, 'builtin'], [/(?<=\bdef[ \t]+)[A-Za-z_]\w*/y, 'fn'], [/(?<=\bclass[ \t]+)[A-Za-z_]\w*(?=[ \t]*\()/y, 'type', 'fn'], [/(?<=\bclass[ \t]+)[A-Za-z_]\w*/y, 'type'], [words(PY_KW), 'kw'], [callOf(PY_BUILTIN), 'builtin'], [FN, 'call', 'fn'], [words(['self', 'cls']), 'builtin', 'id'], [words(PY_BUILTIN), 'builtin', 'id'], [PROP, 'prop'], [/[A-Za-z_][\w$]*/y, 'id'], [/->|:/y, 'punct'], [OP, 'op'], [PUNCT, 'punct']],
  rs: [[WS, 'ws'], [SLASH, 'com'], [/r#*"(?:[^"\\]|\\.)*"#*/y, 'str'], [/"(?:[^"\\]|\\.)*"/y, escapes], [STR, 'str'], [NUM, 'num'], [words(['true', 'false']), 'const'], [words(['self']), 'builtin'], [words(RS_KW), 'kw'], [/'\w+\b/y, 'type'], [/[a-z_]\w*!/y, 'fn', 'id'], [/[A-Za-z_]\w*(?=::)/y, 'ns'], [FN, 'fn'], [PROP, 'prop'], [words(RS_NUM), 'type'], [TYPE, 'type'], [ID, 'id'], [/->|=>|::|[-+*/%=<>!&|^~?:.]+/y, 'op'], [PUNCT, 'punct']],
  go: [[WS, 'ws'], [SLASH, 'com'], [/(?<=\bimport[ \t]*(?:\([\s]*(?:"[^"\n]*"[\s]*)*)?)"[^"\n]*"/y, 'import', 'str'], [/`[^`]*`/y, 'str'], [STR, escapes], [NUM, 'num'], [words(['nil', 'true', 'false']), 'const'], [/(?<=\bpackage[ \t]+)\w+/y, 'type'], [words(GO_KW), 'kw'], [/(?<=\bfunc[ \t]*(?:\([^()]*\)[ \t]*)?(?:[A-Za-z_]\w*[ \t]*)?\((?:[^()]*,)?[ \t]*)[A-Za-z_]\w*(?=[ \t]+[*[\]\w.]+[ \t]*[,)])/y, 'param'], [FN, 'fn'], [/(?<=[a-z]\w*\.)[A-Z]\w*(?=[ \t]*[,)\]{}]|[ \t]*$)/my, 'type'], [PROP, 'prop'], [words(GO_TYPES), 'prim'], [TYPE, 'type'], [ID, 'id'], [/<-|:=|[-+*/%=<>!&|^~?:]+/y, 'op'], [PUNCT, 'punct']],
  sh: [[WS, 'ws'], [HASH, 'com'], [DQ, withVars], [/'[^'\n]*'/y, 'str'], [NUM, 'num'], [words(SH_BUILTIN_KW), 'builtin'], [words(SH_KW), 'kw'], [/\$\{?[\w]+\}?/y, 'var'], [/(?<=\s)-{1,2}[A-Za-z][\w-]*/y, 'opt'], [/[A-Za-z_][\w-]*(?=[ \t]*\()/y, 'fn'], [/[A-Za-z_]\w*(?==)/y, 'var'], [/(?<=(?:^|[;|&(]|\b(?:then|do|else|elif))[ \t]*)(?:echo|cd|printf|read|exit|test|eval)\b/my, 'builtin', 'id'], [/(?<=(?:^|[;|&(]|\b(?:then|do|else|elif))[ \t]*)[A-Za-z_][\w.-]*/my, 'cmd'], [/[^\s;|&()<>"'$`#=]+/y, 'arg'], [OP, 'op'], [/[{}[\]();,.@#]/y, 'punct']],
  json: [[WS, 'ws'], [/"(?:[^"\\]|\\.)*"(?=[ \t]*:)/y, 'key'], [/"(?:[^"\\]|\\.)*"/y, escapes], [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y, 'num'], [/\b(?:true|false|null)\b/y, 'const'], [/:/y, 'punct'], [OP, 'op'], [/[{}[\],:]/y, 'punct']],
  css: [[WS, 'ws'], [/\/\*[\s\S]*?(?:\*\/|$)/y, 'com'], [STR, 'str'], [/@[\w-]+/y, 'kw'], [/\d+(?:\.\d+)?/y, 'num'], [/(?<=\d)(?:px|em|rem|vh|vw|vmin|s|ms|deg|%)/y, 'unit'], [/(?<=:[^;{}\n]*)#[0-9a-fA-F]{3,8}(?![\w-])/y, 'hex', 'sel'], [/[.#][\w-]+/y, 'sel'], [/(?<=[\w\])]::?)[a-z][\w-]*(?=[^;{}\n]*\{)/y, 'pseudo', 'id'], [/(?<![\w.#-])[a-z][\w-]*(?![\w-]*[ \t]*:[ \t\d])(?=[^;{}\n]*\{)/y, 'tag', 'id'], [/[-a-zA-Z]+(?=[ \t]*:)/y, 'key'], [/(?<=:[^;{}\n]*)[a-zA-Z-][\w-]*/y, 'value'], [/[a-zA-Z-][\w-]*/y, 'id'], [/:/y, 'punct'], [OP, 'op'], [/[{}();,]/y, 'punct']],
  html: [[WS, 'ws'], [/<!--[\s\S]*?(?:-->|$)/y, 'com'], [/<!DOCTYPE[^>]*>/iy, (text) => text.split(/(<!|>|\s+)/).filter(Boolean).map((part, k) => ({ text: part, kind: /^\s/.test(part) ? 'ws' : part === '<!' || part === '>' ? 'tagp' : k === 1 ? 'tag' : 'attr', kit: 'kw' }))], [/<\/?(?=[a-zA-Z])/y, 'tagp', 'tag'], [/(?<=<\/?)[a-zA-Z][\w-]*/y, 'tag'], [/"[^"]*"|'[^']*'/y, 'str'], [/(?<=<[a-zA-Z][^<>]*\s)[a-zA-Z-]+(?=[\s=/>]|$)/y, 'attr'], [/[<>\/=]/y, 'punct'], [/&[\w#]+;/y, 'num'], [/[^\s<]+/y, 'id']],
  yaml: [[WS, 'ws'], [HASH, 'com'], [/---|\.\.\./y, 'punct'], [/[\w.-]+(?=[ \t]*:(?:\s|$))/y, 'key'], [STR, 'str'], [/(?:true|false|null|yes|no|on|off|~)(?=\s|$)/iy, 'const'], [/-?\d+(?:\.\d+)?(?=\s|$|,|\])/y, 'num'], [/[&*][\w-]+/y, 'fn'], [/[:\-|>[\]{},?]/y, 'punct'], [/[^\s#:,[\]{}]+/y, 'id']],
  sql: [[WS, 'ws'], [/--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y, 'com'], [/'(?:[^']|'')*'/y, 'str'], [/"(?:[^"]|"")*"/y, 'type'], [NUM, 'num'], [/(?<=\btable[ \t]+)\w+/iy, 'id', 'fn'], [wordsI(['count', 'sum', 'avg', 'min', 'max']), 'builtin'], [wordsI(SQL_KW), 'kw'], [wordsI(SQL_TYPES), 'prim'], [wordsI(['default', 'unique', 'check', 'constraint', 'cascade', 'autoincrement', 'serial']), 'kw', 'id'], [FN, 'fn'], [/[A-Za-z_]\w*(?=\.)/y, 'qual'], [/(?<=\.)[A-Za-z_]\w*/y, 'qual'], [ID, 'id'], [/[<>!=]=?|\|\||[-+*/%]/y, 'op'], [/[(),;.]/y, 'punct']],
  c: cLike({ kw: C_KW, prim: C_PRIM, consts: ['true', 'false', 'NULL'], before: [[/#[ \t]*\w+/y, 'kw'], [/<[\w./]+\.h>/y, 'str'], [TYPED_PARAM, 'param']], str: DQ }),
  cpp: cLike({ kw: CPP_KW, prim: C_PRIM, consts: ['true', 'false', 'nullptr', 'NULL'], builtin: ['this'], before: [[/#[ \t]*\w+/y, 'kw'], [/<[\w./]+>/y, 'str'], [/[A-Za-z_]\w*(?=::)/y, 'ns'], [TYPED_PARAM, 'param']], str: DQ }),
  java: cLike({ kw: JAVA_KW, prim: JAVA_PRIM, builtin: ['this'], before: [[/@\w+/y, 'deco'], [/(?<=\b(?:import|package)[ \t]+)[\w.*]+/y, 'id'], [TYPED_PARAM, 'param']] }),
  cs: cLike({ kw: CS_KW, prim: CS_PRIM, builtin: ['this'], before: [[/\[\w+(?:\([^)\n]*\))?\]/y, 'deco'], [/\$"(?:[^"\\\n]|\\.)*"/y, interpolated('{', 'cs')], [TYPED_PARAM, 'param']] }),
  kt: cLike({ kw: KT_KW, builtin: ['this', 'it'], before: [[/@\w+/y, 'deco'], [/"""[\s\S]*?(?:"""|$)/y, 'str'], [/"(?:[^"\\\n]|\\.)*"/y, interpolated('${', 'kt')]] }),
  swift: cLike({ kw: SWIFT_KW, consts: ['true', 'false', 'nil'], builtin: ['self', 'Self'], before: [[/@\w+/y, 'deco']] }),
  php: cLike({ kw: PHP_KW, prim: PHP_PRIM, consts: ['true', 'false', 'null', 'TRUE', 'FALSE', 'NULL'], builtin: PHP_BUILTIN, com: /\/\/[^\n]*|#(?!\[)[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y, str: /'(?:[^'\\\n]|\\.)*'/y, before: [[/<\?/y, 'op'], [/(?<=<\?)php/y, 'const'], [/\?>/y, 'op'], [/"(?:[^"\\\n]|\\.)*"/y, withVars], [/\$this\b/y, 'builtin'], [/\$[A-Za-z_]\w*/y, 'var']], op: /->|=>|::|[+\-*/%=<>!&|^~?:.]+/y }),
  rb: [[WS, 'ws'], [HASH, 'com'], [/"(?:[^"\\\n]|\\.)*"/y, interpolated('#{', 'rb')], [/'(?:[^'\\\n]|\\.)*'/y, 'str'], [/%w\[[^\]]*\]/y, 'str'], [/:[A-Za-z_]\w*[?!]?/y, 'const'], [NUM, 'num'], [words(['nil', 'true', 'false']), 'const'], [words(['self']), 'builtin'], [words(RB_KW), 'kw'], [words(['puts', 'print', 'p', 'raise', 'loop', 'lambda']), 'builtin'], [/@{1,2}[A-Za-z_]\w*/y, 'var'], [/(?<=\bdef[ \t]+)[A-Za-z_]\w*[?!=]?/y, 'fn'], [/[a-z_]\w*(?=[ \t]*=(?![=~>]))/y, 'assign'], [/[a-z_]\w*[?!]?(?=[ \t]*\()/y, 'fn'], [/(?<=\.)[a-z_]\w*[?!]?/y, 'fn'], [TYPE, 'type'], [/[a-z_]\w*[?!]?/y, 'id'], [/\.\.\.?/y, 'op'], [OP, 'op'], [/[{}[\]();,.|]/y, 'punct']],
  lua: [[WS, 'ws'], [/--\[\[[\s\S]*?(?:\]\]|$)|--[^\n]*/y, 'com'], [/\[\[[\s\S]*?(?:\]\]|$)/y, 'str'], [STR, escapes], [NUM, 'num'], [words(['nil', 'true', 'false']), 'const'], [words(['self']), 'builtin'], [words(LUA_KW), 'kw'], [/(?<=\bfunction[ \t]+)[\w.:]+/y, 'fn'], [callOf(LUA_BUILTIN), 'builtin'], [FN, 'fn'], [/(?<=[.:])[A-Za-z_]\w*/y, 'member'], [ID, 'id'], [/\.\.\.?|[+\-*/%^#=<>~]+/y, 'op'], [/[{}[\]();,.:]/y, 'punct']],
  toml: [[WS, 'ws'], [HASH, 'com'], [/\[\[?[^\]\n]*\]\]?/y, 'type'], [/"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)/y, 'str'], [STR, 'str'], [/[\w.-]+(?=[ \t]*=)/y, 'key'], [/\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d)?(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?)?/y, 'num'], [/[+-]?(?:inf|nan)\b|[+-]?\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?/y, 'num'], [words(['true', 'false']), 'const'], [/[=,{}[\].]/y, 'punct'], [/[^\s=,{}[\]#]+/y, 'id']],
  docker: [[WS, 'ws'], [HASH, 'com'], [wordsI(DOCKER_KW), 'kw'], [DQ, withVars], [STR, 'str'], [/\$\{?\w+\}?/y, 'var'], [/--[\w-]+/y, 'opt'], [NUM, 'num'], [/[^\s"'$]+/y, 'arg']],
  diff: [[/(?:diff|index|---|\+\+\+)[^\n]*/y, 'com'], [/@@[^\n]*/y, 'fn'], [/\+[^\n]*/y, 'ins'], [/-[^\n]*/y, 'del'], [/[^\n]+/y, 'id'], [/\n/y, 'ws']],
  md: [[WS, 'ws'], [/#{1,6} [^\n]*/y, 'kw'], [/```[\s\S]*?(?:```|$)|`[^`\n]*`/y, 'str'], [/\*\*[^*\n]+\*\*|__[^_\n]+__/y, 'const'], [/\*[^*\n]+\*|_[^_\n]+_/y, 'type'], [/!?\[[^\]\n]*\]/y, 'prop'], [/\([^)\s]+\)/y, 'attr'], [/(?:[-*+]|\d+\.) /y, 'punct'], [/>[^\n]*/y, 'com'], [/[^\s`*_[!>(]+|[`*_[!>(]/y, 'id']],
};
const LANGS = Object.keys(RULES);

/**
 * Code into tokens, one pass of sticky regexes per language, the whole text
 * kept (nothing dropped, the fallback one code point at a time). `lang`: one of
 * the table's (LANGS), JavaScript's otherwise. A token may carry `kit`, the kind the
 * kit's colours draw it as (so a finer kind never changes an older document's look).
 * @param {string} code
 * @param {string} [lang]
 * @returns {{ text: string, kind: string, kit?: string }[]}
 */
export function lex(code, lang = 'js') {
  const rules = RULES[lang] ?? RULES.js;
  const src = String(code);
  /** @type {{ text: string, kind: string, kit?: string }[]} */
  const out = [];
  let i = 0;
  while (i < src.length) {
    let hit = null;
    for (const [re, kind, kit] of rules) {
      re.lastIndex = i;
      const m = re.exec(src);
      if (m && m[0].length > 0) { hit = typeof kind === 'function' ? kind(m[0]) : [kit ? { text: m[0], kind, kit } : { text: m[0], kind }]; i += m[0].length; break; }
    }
    if (hit) { out.push(...hit); continue; }
    const cp = src.codePointAt(i);
    const n = cp > 0xffff ? 2 : 1;
    out.push({ text: src.slice(i, i + n), kind: 'punct' });
    i += n;
  }
  return out;
}

// ── the diff ─────────────────────────────────────────────────
const CAP = 2000;

/**
 * The two versions' tokens matched by longest common subsequence (on kind and
 * text): `kept` pairs a source index with its target one, `removed` and
 * `added` list the indexes that leave and arrive. A very large version is
 * matched whole (nothing kept) rather than costing a matrix of millions.
 */
export function tokenDiff(a, b) {
  if (a.length > CAP || b.length > CAP) return { kept: [], removed: a.map((_, i) => i), added: b.map((_, i) => i) };
  const key = (t) => `${t.kind}\u0000${t.text}`;
  const m = b.length;
  const row = (i) => i * (m + 1);
  const dp = new Int32Array((a.length + 1) * (m + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[row(i) + j] = key(a[i]) === key(b[j])
        ? dp[row(i + 1) + j + 1] + 1
        : Math.max(dp[row(i + 1) + j], dp[row(i) + j + 1]);
    }
  }
  const kept = [], removed = [], added = [];
  let i = 0, j = 0;
  while (i < a.length && j < m) {
    if (key(a[i]) === key(b[j])) { kept.push([i, j]); i++; j++; }
    else if (dp[row(i + 1) + j] >= dp[row(i) + j + 1]) { removed.push(i++); }
    else { added.push(j++); }
  }
  while (i < a.length) removed.push(i++);
  while (j < m) added.push(j++);
  return { kept, removed, added };
}

// ── the terminal session ─────────────────────────────────────
/** an ANSI escape as a session writes it: the ESC character, or its spellings "\e[", "\x1b[", "\033[" */
const ANSI = /(?:\u001b|\\e|\\x1b|\\033)\[([\d;]*)m/g;

/** the colour an SGR code asks, as the pack's own names: the tokens stand for the terminal's palette */
function sgrColour(codes, prev) {
  let c = prev;
  for (const n of codes) {
    if (n === 0 || n === 39 || n === 22) c = null;
    else if (n === 2 || n === 90) c = 'dim';
    else if ([32, 34, 36, 92, 94, 96].includes(n)) c = 'accent';
    else if ([31, 33, 35, 91, 93, 95].includes(n)) c = 'accent2';
    else if (n === 1 || n === 37 || n === 97) c = 'bright';
  }
  return c;
}

/** a line's ANSI colours into runs of text: { text, colour } with colour null, 'dim', 'accent', 'accent2' or 'bright' */
export function ansiRuns(line) {
  const runs = [];
  let colour = null, last = 0;
  const src = String(line ?? '');
  for (const m of src.matchAll(ANSI)) {
    if (m.index > last) runs.push({ text: src.slice(last, m.index), colour });
    colour = sgrColour((m[1] || '0').split(';').map(Number), colour);
    last = m.index + m[0].length;
  }
  if (last < src.length) runs.push({ text: src.slice(last), colour });
  return runs.filter((r) => r.text.length);
}

const plain = (s) => String(s ?? '').replace(ANSI, '');

/**
 * A session written as a script: a line `$ cmd` is a command typed, `...`
 * (or `…`, with optional seconds: `... 2.5`) a wait, `[###] 2.5 label` a
 * progress bar filling over its seconds, `> line` (or a bare line) output
 * arriving; ANSI colours (`\e[32m`) are read on the output.
 */
export function parseSession(script) {
  const out = [];
  for (const raw of String(script).split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    let m = /^\$\s?(.*)$/.exec(line);
    if (m) { out.push({ kind: 'cmd', text: plain(m[1]) }); continue; }
    m = /^(?:\.{3}|…)(?:[ \t]+(\d+(?:\.\d+)?))?$/.exec(line.trim());
    if (m) { out.push({ kind: 'wait', text: line.trim(), seconds: m[1] ? Number(m[1]) : 1 }); continue; }
    m = /^\[#+\](?:[ \t]+(\d+(?:\.\d+)?))?(?:[ \t]+(.*))?$/.exec(line.trim());
    if (m) { out.push({ kind: 'bar', text: plain(m[2] ?? ''), seconds: m[1] ? Number(m[1]) : 1.5 }); continue; }
    m = /^>\s?(.*)$/.exec(line);
    if (m) { out.push({ kind: 'out', text: plain(m[1]), runs: ansiRuns(m[1]) }); continue; }
    out.push({ kind: 'out', text: plain(line), runs: ansiRuns(line) });
  }
  return out;
}

/** each item's window on the clock: a command typed at the human rhythm, output arriving, a wait holding */
function sessionTimeline(script) {
  const items = parseSession(script);
  let t = 0.35;
  return items.map((it) => {
    let dur;
    if (it.kind === 'cmd') dur = (typingTimes(it.text, 7).pop() ?? 0) + 0.35;
    else if (it.kind === 'wait' || it.kind === 'bar') dur = it.seconds ?? 1;
    else dur = 0.3 + Math.min(1.1, it.text.length / 45);
    const win = { ...it, at: +t.toFixed(3), until: +(t + dur).toFixed(3) };
    t += dur;
    return win;
  });
}

// ── a recorded session (asciinema) ──────────────────────────
const CAST_MAX = 400000;

/**
 * An asciinema recording (plan P13.5), version 2 (each event at its time from the start) or 3 (each after the one
 * before): its size and what it writes, in order, as { t, data }. Input, markers and resizes are left out. A pause
 * longer than `idle` seconds (the recording's own idle_time_limit when it has one) is shortened to it, so a
 * coffee break does not hold the film. Throws when the text is not a recording.
 */
export function parseCast(text, idle = 2) {
  const src = String(text ?? '');
  if (src.length > CAST_MAX) throw new Error(`the recording is too long to replay (${src.length} characters, ${CAST_MAX} at most)`);
  const lines = src.split(/\r?\n/).filter((l) => l.trim());
  let head;
  try { head = JSON.parse(lines[0] ?? ''); } catch { head = null; }
  if (!head || typeof head !== 'object' || ![2, 3].includes(head.version)) throw new Error('not an asciinema recording (version 2 or 3)');
  const cols = Math.max(1, Math.min(400, Number(head.width ?? head.term?.cols) || 80));
  const rows = Math.max(1, Math.min(200, Number(head.height ?? head.term?.rows) || 24));
  const limit = Math.max(0.2, Math.min(idle, Number(head.idle_time_limit) || idle));
  const events = [];
  let clock = 0, last = 0;
  for (const line of lines.slice(1)) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (!Array.isArray(e) || typeof e[0] !== 'number') continue;
    const at = head.version === 3 ? last + e[0] : e[0];
    clock += Math.min(limit, Math.max(0, at - last));
    last = at;
    if (e[1] === 'o' && typeof e[2] === 'string') events.push({ t: +clock.toFixed(4), data: e[2] });
  }
  return { cols, rows, events, duration: events.length ? events[events.length - 1].t : 0 };
}

/**
 * The terminal's screen at `t` seconds of a recording: what was written up to then, played through a small
 * terminal (printing, carriage return, new line, backspace, tab; colours; erasing a line or the screen; the
 * cursor moved), the last `rows` lines kept, each a list of runs { text, colour } as ansiRuns gives them.
 */
export function castScreen(cast, t) {
  const { cols, rows } = cast;
  let lines = [[]], y = 0, x = 0, colour = null;
  const line = () => (lines[y] ??= []);
  const put = (ch) => {
    if (x >= cols) { x = 0; y++; }
    const l = line();
    while (l.length < x) l.push({ ch: ' ', colour: null });
    l[x] = { ch, colour };
    x++;
  };
  for (const ev of cast.events) {
    if (ev.t > t) break;
    const d = ev.data;
    for (let i = 0; i < d.length; i++) {
      const ch = d[i];
      if (ch === '\u001b') {
        // a control sequence: ESC [ params final; anything else after ESC is skipped with its one character
        const m = /^\u001b\[([?\d;]*)([A-Za-z@`])/.exec(d.slice(i, i + 32));
        if (!m) { const osc = /^\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/.exec(d.slice(i)); i += osc ? osc[0].length - 1 : 1; continue; }
        i += m[0].length - 1;
        const nums = m[1].replace('?', '').split(';').filter(Boolean).map(Number), n = nums[0] || 1;
        switch (m[2]) {
          case 'm': colour = sgrColour(nums.length ? nums : [0], colour); break;
          case 'K': { const l = line(); if ((nums[0] ?? 0) === 0) l.length = Math.min(l.length, x); else if (nums[0] === 1) for (let k = 0; k < Math.min(x, l.length); k++) l[k] = { ch: ' ', colour: null }; else l.length = 0; break; }
          // the screen cleared, the cursor left where it stands (a recording moves it home with ESC [ H when it wants)
          case 'J': if ((nums[0] ?? 0) >= 2) { const row = Math.max(0, y - Math.max(0, lines.length - rows)); lines = Array.from({ length: row + 1 }, () => []); y = row; } else { line().length = Math.min(line().length, x); lines.length = y + 1; } break;
          case 'A': y = Math.max(Math.max(0, lines.length - rows), y - n); break;
          case 'B': y += n; break;
          case 'C': x = Math.min(cols - 1, x + n); break;
          case 'D': x = Math.max(0, x - n); break;
          case 'G': x = Math.max(0, Math.min(cols - 1, n - 1)); break;
          case 'H': case 'f': y = Math.max(0, lines.length - rows) + Math.max(0, (nums[0] || 1) - 1); x = Math.max(0, (nums[1] || 1) - 1); break;
          default: break;
        }
        continue;
      }
      if (ch === '\r') { x = 0; continue; }
      if (ch === '\n') { y++; continue; }
      if (ch === '\b') { x = Math.max(0, x - 1); continue; }
      if (ch === '\t') { x = Math.min(cols - 1, (Math.floor(x / 8) + 1) * 8); continue; }
      if (ch === '\u0007' || ch < ' ') continue;
      put(ch);
    }
  }
  while (lines.length <= y) lines.push([]);
  // the screen: its last rows, each line's cells joined into runs of one colour, trailing spaces dropped
  return lines.slice(-rows).map((cells) => {
    const runs = [];
    for (const c of cells) {
      const cell = c ?? { ch: ' ', colour: null };
      const lastRun = runs[runs.length - 1];
      if (lastRun && lastRun.colour === cell.colour) lastRun.text += cell.ch; else runs.push({ text: cell.ch, colour: cell.colour });
    }
    if (runs.length) runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, '');
    return runs.filter((r) => r.text.length);
  });
}

// ── layout, memoised ─────────────────────────────────────────
const memo = new Map();
const once = (key, make) => {
  if (memo.has(key)) return memo.get(key);
  if (memo.size > 24) memo.clear();
  const v = make();
  memo.set(key, v);
  return v;
};

/** a token's text split where it crosses a line, keeping its kind */
function segments(tk) {
  return String(tk.text).split('\n').map((part, k) => ({ text: part, kind: tk.kind, kit: tk.kit, head: k === 0 }));
}

/** the lines of tokens laid out to their x positions (needs a measuring ctx) */
function layoutLines(text, lang, ctx, size) {
  const key = `L${lang}\u0000${size}\u0000${text}`;
  return once(key, () => {
    const lines = [[]];
    let x = 0, idx = 0;
    for (const tk of lex(text, lang)) {
      for (const seg of segments(tk)) {
        if (seg.head && lines[lines.length - 1].length) { /* token continues on its line */ }
        if (!seg.head) { lines.push([]); x = 0; }
        if (seg.text) {
          const w = ctx.measureText(seg.text).width;
          lines[lines.length - 1].push({ text: seg.text, kind: seg.kind, kit: seg.kit, x, w, i: idx });
          x += w;
        }
      }
      idx++;
    }
    return lines;
  });
}

/**
 * The code with its folded blocks (plan P13.2): each range of lines (1-based, inclusive: [from, to] or
 * { from, to }) becomes one empty line. `numbers`: each shown line's own number, or for a fold minus the
 * count of the lines it holds. Overlapping ranges keep the first.
 */
export function foldLines(text, ranges = []) {
  const lines = String(text).split('\n');
  const spans = (Array.isArray(ranges) ? ranges : [])
    .map((r) => (Array.isArray(r) ? r : [r?.from, r?.to]).map((v) => Math.round(Number(v))))
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))
    .map(([a, b]) => [Math.max(1, a), Math.min(lines.length, b)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const out = [], numbers = [];
  let n = 1;
  for (const [a, b] of spans) {
    if (a < n) continue;
    while (n < a) { out.push(lines[n - 1]); numbers.push(n); n++; }
    out.push(''); numbers.push(-(b - a + 1)); n = b + 1;
  }
  while (n <= lines.length) { out.push(lines[n - 1]); numbers.push(n); n++; }
  return { text: out.join('\n'), numbers };
}

/**
 * Where a series of versions stands (plan P13.4): "progress" 0 to 1 spans the n − 1 changes, each change a
 * share; the change under way, from one version to the next, and how far it is (1 at the very end: the last
 * version at rest).
 */
export function versionStep(n, progress) {
  const steps = Math.max(1, n - 1), at = Math.min(1, Math.max(0, Number(progress) || 0)) * steps;
  const k = Math.min(steps - 1, Math.floor(at));
  return { from: k, to: k + 1, local: at - k };
}

/** the language a file name says (its extension, or a Dockerfile), null when none is known */
export function langOfFile(name) {
  const base = String(name ?? '').split(/[\\/]/).pop() ?? '';
  if (/^dockerfile/i.test(base)) return 'docker';
  const ext = (/\.([A-Za-z0-9+]+)$/.exec(base)?.[1] ?? '').toLowerCase();
  return EXT_LANG[ext] ?? null;
}
const EXT_LANG = {
  js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'ts', py: 'py', rs: 'rs', go: 'go', sh: 'sh', bash: 'sh', zsh: 'sh',
  json: 'json', css: 'css', scss: 'css', html: 'html', htm: 'html', vue: 'html', svelte: 'html', xml: 'html', svg: 'html', yaml: 'yaml', yml: 'yaml', sql: 'sql',
  c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', java: 'java', cs: 'cs', kt: 'kt', kts: 'kt', swift: 'swift', php: 'php', rb: 'rb',
  lua: 'lua', toml: 'toml', diff: 'diff', patch: 'diff', md: 'md', markdown: 'md',
};

// ── the annotations ──────────────────────────────────────────
/** the colour errors are drawn in, kept readable on the panel */
const ERROR = '#f85149';
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/**
 * Where the annotations stand (plan P13.3): each word marked (every occurrence on its line), each note (at the end of
 * its line, its arrow pointing back at it), each error (the text underlined, or the whole line, its message below).
 * Lines are numbered as in the whole file; one outside the panel's window, or folded away, is left out. Null when
 * there is none.
 */
function annotationsOf(p, numbers, lines, ctx, x0, inView, bandY, lineH, size, w, h) {
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const marks = list(p.marks), notes = list(p.notes), errors = list(p.errors);
  if (!marks.length && !notes.length && !errors.length) return null;
  const row = (line) => { const n = numbers.indexOf(Math.round(Number(line))); return n >= 0 && inView(n) ? n : -1; };
  const xOf = (n, upto) => ctx.measureText(lines[n].slice(0, upto)).width;
  const spans = (n, text) => {
    const out = [], src = lines[n] ?? '';
    if (!text) { const lead = src.length - src.trimStart().length; if (src.trim()) out.push([lead, src.trimEnd().length]); return out; }
    for (let i = src.indexOf(text); i >= 0 && out.length < 12; i = src.indexOf(text, i + text.length)) out.push([i, i + text.length]);
    return out;
  };
  const u = ease(p.annotate ?? 1);
  const out = { u, marks: [], notes: [], errors: [], right: w / 2 - size * 0.6, bottom: h / 2 - size * 0.4, lineH };
  for (const m of marks) {
    const n = row(m.line);
    if (n >= 0) for (const [a, b] of spans(n, String(m.text ?? ''))) out.marks.push({ x: x0 + xOf(n, a), w: xOf(n, b) - xOf(n, a), y: bandY(n) });
  }
  for (const e of errors) {
    const n = row(e.line);
    if (n < 0) continue;
    const [a, b] = spans(n, String(e.text ?? ''))[0] ?? [0, 0];
    out.errors.push({ x: x0 + xOf(n, a), w: Math.max(size, xOf(n, b) - xOf(n, a)), y: bandY(n), message: String(e.message ?? '') });
  }
  for (const note of notes) {
    const n = row(note.line);
    if (n >= 0 && note.text) out.notes.push({ x: x0 + ctx.measureText((lines[n] ?? '').trimEnd()).width, y: bandY(n), text: String(note.text) });
  }
  return out;
}

/** the words marked: a box of the accent behind each occurrence, growing from its left edge */
function drawMarks(ctx, a, paint, fade) {
  if (!a.marks.length || a.u <= 0) return;
  ctx.fillStyle = paint.colour({ kind: 'kw' });
  ctx.globalAlpha = 0.22 * fade;
  for (const m of a.marks) { ctx.beginPath(); ctx.roundRect(m.x - 3, m.y + a.lineH * 0.08, (m.w + 6) * a.u, a.lineH * 0.84, 4); ctx.fill(); }
  ctx.globalAlpha = 1;
}

/** the notes and the errors: a note's bubble at its line's end with an arrow back to it, an error's wave and its message */
function drawNotes(ctx, a, paint, fade, size, family) {
  if (a.u <= 0) return;
  const red = readable(ERROR, paint.plate);
  const small = size * 0.72;
  // the errors: a wave under the text, drawn from left to right, the message in a bubble below
  for (const e of a.errors) {
    const y = e.y + a.lineH * 0.92, amp = Math.max(2, size * 0.11), step = Math.max(6, size * 0.4);
    ctx.strokeStyle = red; ctx.lineWidth = Math.max(2, size * 0.08); ctx.globalAlpha = fade;
    ctx.beginPath(); ctx.moveTo(e.x, y);
    for (let x = 0; x <= e.w * a.u; x += step / 2) ctx.lineTo(e.x + x, y + (Math.round(x / (step / 2)) % 2 ? -amp : amp));
    ctx.stroke();
    if (e.message) bubble(ctx, e.message, e.x, y + amp + size * 0.25, red, paint, fade * a.u, small, family, a.right, a.bottom, false);
  }
  // the notes: at the end of the line, an arrow from the bubble back to the code
  for (const n of a.notes) {
    const gap = size * 2.6, y = n.y + a.lineH / 2;
    const x = Math.min(n.x + gap, a.right - size * 4);
    const box = bubble(ctx, n.text, x, n.y + a.lineH * 0.1, paint.colour({ kind: 'kw' }), paint, fade * a.u, small, family, a.right, a.bottom, true);
    // the arrow, from the bubble's left edge back toward the line's end
    const tip = n.x + size * 0.35, from = box.x - size * 0.2;
    if (from - tip > size * 0.4) {
      ctx.strokeStyle = paint.colour({ kind: 'kw' }); ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = Math.max(1.5, size * 0.07); ctx.globalAlpha = fade * a.u;
      const end = from - (from - tip) * a.u;
      ctx.beginPath(); ctx.moveTo(from, y); ctx.lineTo(end, y); ctx.stroke();
      const head = size * 0.3;
      ctx.beginPath(); ctx.moveTo(end - head * 0.2, y); ctx.lineTo(end + head, y - head * 0.6); ctx.lineTo(end + head, y + head * 0.6); ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/** a bubble of text: a tint of its colour behind, a bar of it at its left, the text in the panel's text colour; its box */
function bubble(ctx, text, x, y, colour, paint, alpha, size, family, right, bottom, shrink) {
  ctx.font = `500 ${size}px ${family}`;
  const pad = size * 0.5;
  let t = text, tw = ctx.measureText(t).width;
  const room = right - x - pad * 2;
  // too long for the room: cut, with an ellipsis (a note is a few words)
  while (tw > room && t.length > 1) { t = t.slice(0, -1); tw = ctx.measureText(`${t}…`).width; }
  if (t !== text) t = `${t}…`;
  const bw = tw + pad * 2, bh = size * 1.6;
  const bx = shrink ? x : Math.min(x, right - bw), by = Math.min(y, bottom - bh);
  ctx.globalAlpha = alpha * 0.16; ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, size * 0.35); ctx.fill();
  ctx.globalAlpha = alpha; ctx.fillRect(bx, by, Math.max(2, size * 0.12), bh);
  ctx.fillStyle = paint.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(t, bx + pad, by + bh / 2);
  ctx.textBaseline = 'top';
  return { x: bx, y: by, w: bw, h: bh };
}

/** what fits: the lines a panel of this height holds at this type size */
export function maxLines(panelHeight, size) {
  const pad = Math.max(14, size * 0.55);
  return Math.max(1, Math.floor((panelHeight - 2 * pad) / (size * 1.55)));
}

const easeOut = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);

// ── readable colours ─────────────────────────────────────────
const rgbOf = (c) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const lumOf = (rgb) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};

/** the contrast of two hex colours (WCAG), Infinity when one is not a hex colour */
export function contrastOf(a, b) {
  const A = rgbOf(a), B = rgbOf(b);
  if (!A || !B) return Infinity;
  const la = lumOf(A), lb = lumOf(B);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** a token's colour moved away from the plate (toward white on a dark one, black on a light one) until it reads at `min`:1; a colour that is not hex stays as given */
export function readable(colour, plate, min = 4.5) {
  const C = rgbOf(colour), P = rgbOf(plate);
  if (!C || !P || contrastOf(colour, plate) >= min) return colour;
  const to = lumOf(P) < 0.18 ? 255 : 0;
  for (let k = 1; k <= 10; k++) {
    const hex = `#${C.map((v) => Math.round(v + ((to - v) * k) / 10).toString(16).padStart(2, '0')).join('')}`;
    if (contrastOf(hex, plate) >= min) return hex;
  }
  return to ? '#ffffff' : '#000000';
}

// ── the themes ───────────────────────────────────────────────
/**
 * Named themes, their colours only, taken from shiki's (MIT; the themes MIT too: GitHub's, Dracula, Nord, One Dark
 * Pro, Catppuccin, Ayu, Visual Studio Code's Dark+ and Light+) by scripts/audit/codeview-shiki.ts --fit: for each
 * kind of token, the colour the theme gives most often to the characters this lexer puts in it ("lang.kind" where
 * the theme's grammar for that language colours it apart). 'kit' is the document's own colours.
 */
export const THEMES = {
  'github-dark': {plate: '#24292e', ink: '#e1e4e8', arg: '#9ecbff', assign: '#ffab70', attr: '#b392f0', builtin: '#79b8ff', call: '#e1e4e8', cdecl: '#79b8ff', cmd: '#b392f0', com: '#6a737d', const: '#79b8ff', deco: '#f97583', esc: '#79b8ff', field: '#ffab70', fn: '#b392f0', hex: '#79b8ff', id: '#e1e4e8', import: '#b392f0', key: '#79b8ff', kw: '#f97583', member: '#b392f0', ns: '#b392f0', num: '#79b8ff', op: '#f97583', opt: '#79b8ff', param: '#ffab70', prim: '#f97583', prop: '#e1e4e8', pseudo: '#b392f0', punct: '#e1e4e8', qual: '#79b8ff', regex: '#9ecbff', sel: '#b392f0', str: '#9ecbff', tag: '#85e89d', tagp: '#e1e4e8', tplp: '#9ecbff', type: '#b392f0', unit: '#f97583', value: '#79b8ff', var: '#e1e4e8', 'java.type': '#e1e4e8'},
  'github-light': {plate: '#fff', ink: '#24292e', arg: '#032f62', assign: '#e36209', attr: '#6f42c1', builtin: '#005cc5', call: '#24292e', cdecl: '#005cc5', cmd: '#6f42c1', com: '#6a737d', const: '#005cc5', deco: '#d73a49', esc: '#005cc5', field: '#e36209', fn: '#6f42c1', hex: '#005cc5', id: '#24292e', import: '#6f42c1', key: '#005cc5', kw: '#d73a49', member: '#6f42c1', ns: '#6f42c1', num: '#005cc5', op: '#d73a49', opt: '#005cc5', param: '#e36209', prim: '#d73a49', prop: '#24292e', pseudo: '#6f42c1', punct: '#24292e', qual: '#005cc5', regex: '#032f62', sel: '#6f42c1', str: '#032f62', tag: '#22863a', tagp: '#24292e', tplp: '#032f62', type: '#6f42c1', unit: '#d73a49', value: '#005cc5', var: '#24292e', 'java.type': '#24292e'},
  'dracula': {plate: '#282a36', ink: '#f8f8f2', arg: '#f1fa8c', assign: '#f8f8f2', attr: '#50fa7b', builtin: '#8be9fd', call: '#f8f8f2', cdecl: '#f8f8f2', cmd: '#50fa7b', com: '#6272a4', const: '#bd93f9', deco: '#8be9fd', esc: '#bd93f9', field: '#f8f8f2', fn: '#50fa7b', hex: '#bd93f9', id: '#f8f8f2', import: '#f1fa8c', key: '#8be9fd', kw: '#ff79c6', member: '#f8f8f2', ns: '#f8f8f2', num: '#bd93f9', op: '#ff79c6', opt: '#bd93f9', param: '#ffb86c', prim: '#ff79c6', prop: '#f8f8f2', pseudo: '#50fa7b', punct: '#f8f8f2', qual: '#bd93f9', regex: '#ff5555', sel: '#50fa7b', str: '#f1fa8c', tag: '#ff79c6', tagp: '#f8f8f2', tplp: '#ff79c6', type: '#8be9fd', unit: '#ff79c6', value: '#bd93f9', var: '#f8f8f2', 'go.prim': '#8be9fd', 'java.prim': '#8be9fd', 'php.builtin': '#bd93f9', 'py.builtin': '#bd93f9', 'rb.var': '#bd93f9', 'rs.builtin': '#bd93f9', 'sh.var': '#bd93f9'},
  'nord': {plate: '#2e3440', ink: '#d8dee9', arg: '#a3be8c', assign: '#d8dee9', attr: '#8fbcbb', builtin: '#88c0d0', call: '#88c0d0', cdecl: '#d8dee9', cmd: '#88c0d0', com: '#616e88', const: '#81a1c1', deco: '#d08770', esc: '#ebcb8b', field: '#d8dee9', fn: '#88c0d0', hex: '#b48ead', id: '#d8dee9', import: '#a3be8c', key: '#8fbcbb', kw: '#81a1c1', member: '#d8dee9', ns: '#d8dee9', num: '#b48ead', op: '#81a1c1', opt: '#a3be8c', param: '#d8dee9', prim: '#81a1c1', prop: '#d8dee9', pseudo: '#8fbcbb', punct: '#eceff4', qual: '#d8dee9', regex: '#eceff4', sel: '#8fbcbb', str: '#a3be8c', tag: '#81a1c1', tagp: '#81a1c1', tplp: '#81a1c1', type: '#8fbcbb', unit: '#81a1c1', value: '#81a1c1', var: '#d8dee9', 'c.str': '#8fbcbb', 'css.key': '#d8dee9', 'css.kw': '#d08770', 'go.type': '#d8dee9', 'html.punct': '#81a1c1', 'lua.punct': '#d8dee9', 'php.builtin': '#81a1c1', 'php.const': '#d8dee9', 'rs.builtin': '#81a1c1', 'sql.punct': '#d8dee9', 'ts.builtin': '#8fbcbb'},
  'one-dark-pro': {plate: '#282c34', ink: '#abb2bf', arg: '#98c379', assign: '#e06c75', attr: '#d19a66', builtin: '#e5c07b', call: '#61afef', cdecl: '#e5c07b', cmd: '#61afef', com: '#7f848e', const: '#d19a66', deco: '#e5c07b', esc: '#d19a66', field: '#e06c75', fn: '#61afef', hex: '#d19a66', id: '#abb2bf', import: '#98c379', key: '#e06c75', kw: '#c678dd', member: '#abb2bf', ns: '#e5c07b', num: '#d19a66', op: '#abb2bf', opt: '#d19a66', param: '#e06c75', prim: '#c678dd', prop: '#e06c75', pseudo: '#56b6c2', punct: '#abb2bf', qual: '#d19a66', regex: '#e06c75', sel: '#d19a66', str: '#98c379', tag: '#e06c75', tagp: '#abb2bf', tplp: '#c678dd', type: '#e5c07b', unit: '#e06c75', value: '#d19a66', var: '#e06c75', 'c.op': '#c678dd', 'css.key': '#abb2bf', 'go.id': '#e06c75', 'html.num': '#e06c75', 'java.id': '#e5c07b', 'java.op': '#56b6c2', 'js.id': '#e5c07b', 'lua.builtin': '#56b6c2', 'lua.id': '#e06c75', 'php.const': '#abb2bf', 'php.id': '#e06c75', 'php.prim': '#e5c07b', 'py.builtin': '#56b6c2', 'py.prop': '#abb2bf', 'rb.builtin': '#56b6c2', 'rb.op': '#56b6c2', 'rs.id': '#e06c75', 'sh.builtin': '#56b6c2', 'ts.id': '#e06c75'},
  'catppuccin-mocha': {plate: '#1e1e2e', ink: '#cdd6f4', arg: '#a6e3a1', assign: '#cdd6f4', attr: '#f9e2af', builtin: '#f38ba8', call: '#89b4fa', cdecl: '#cdd6f4', cmd: '#89b4fa', com: '#9399b2', const: '#fab387', deco: '#fab387', esc: '#a6e3a1', field: '#cdd6f4', fn: '#89b4fa', hex: '#cdd6f4', id: '#cdd6f4', import: '#a6e3a1', key: '#89b4fa', kw: '#cba6f7', member: '#cdd6f4', ns: '#f9e2af', num: '#fab387', op: '#94e2d5', opt: '#a6e3a1', param: '#eba0ac', prim: '#cba6f7', prop: '#cdd6f4', pseudo: '#94e2d5', punct: '#9399b2', qual: '#cdd6f4', regex: '#f5c2e7', sel: '#f9e2af', str: '#a6e3a1', tag: '#89b4fa', tagp: '#94e2d5', tplp: '#9399b2', type: '#f9e2af', unit: '#cba6f7', value: '#cdd6f4', var: '#cdd6f4', 'html.num': '#f38ba8', 'html.punct': '#94e2d5', 'java.type': '#cba6f7', 'lua.builtin': '#89b4fa', 'lua.const': '#f38ba8', 'lua.punct': '#cdd6f4', 'php.const': '#cdd6f4', 'rb.builtin': '#89b4fa', 'sh.com': '#f5c2e7', 'sql.punct': '#cdd6f4', 'ts.builtin': '#cba6f7'},
  'ayu-dark': {plate: '#0d1017', ink: '#bfbdb6', arg: '#aad94c', assign: '#bfbdb6', attr: '#ffb454', builtin: '#39bae6', call: '#ffb454', cdecl: '#bfbdb6', cmd: '#59c2ff', com: '#5a6673', const: '#d2a6ff', deco: '#e6c08a', esc: '#95e6cb', field: '#bfbdb6', fn: '#ffb454', hex: '#95e6cb', id: '#bfbdb6', import: '#aad94c', key: '#39bae6', kw: '#ff8f40', member: '#bfbdb6', ns: '#59c2ff', num: '#d2a6ff', op: '#f29668', opt: '#95e6cb', param: '#d2a6ff', prim: '#ff8f40', prop: '#bfbdb6', pseudo: '#95e6cb', punct: '#bfbdb6', qual: '#95e6cb', regex: '#95e6cb', sel: '#ffb454', str: '#aad94c', tag: '#39bae6', tagp: '#39bae6', tplp: '#ff8f40', type: '#59c2ff', unit: '#ff8f40', value: '#f29668', var: '#bfbdb6', 'c.prim': '#59c2ff', 'go.prim': '#39bae6', 'html.num': '#95e6cb', 'html.punct': '#39bae6', 'java.prim': '#39bae6', 'lua.builtin': '#f07178', 'php.const': '#95e6cb', 'py.builtin': '#f07178', 'rb.builtin': '#f07178', 'rb.var': '#ffb454', 'sh.builtin': '#f07178'},
  'dark-plus': {plate: '#1e1e1e', ink: '#d4d4d4', arg: '#ce9178', assign: '#9cdcfe', attr: '#9cdcfe', builtin: '#dcdcaa', call: '#d4d4d4', cdecl: '#4fc1ff', cmd: '#dcdcaa', com: '#6a9955', const: '#569cd6', deco: '#4ec9b0', esc: '#9cdcfe', field: '#9cdcfe', fn: '#dcdcaa', hex: '#ce9178', id: '#9cdcfe', import: '#ce9178', key: '#9cdcfe', kw: '#569cd6', member: '#4ec9b0', ns: '#4ec9b0', num: '#b5cea8', op: '#d4d4d4', opt: '#569cd6', param: '#9cdcfe', prim: '#569cd6', prop: '#9cdcfe', pseudo: '#d7ba7d', punct: '#d4d4d4', qual: '#d4d4d4', regex: '#d16969', sel: '#d7ba7d', str: '#ce9178', tag: '#569cd6', tagp: '#808080', tplp: '#569cd6', type: '#4ec9b0', unit: '#b5cea8', value: '#ce9178', var: '#9cdcfe', 'c.id': '#d4d4d4', 'c.kw': '#c586c0', 'css.kw': '#c586c0', 'go.prim': '#4ec9b0', 'html.id': '#d4d4d4', 'html.num': '#569cd6', 'html.punct': '#808080', 'java.id': '#d4d4d4', 'java.prim': '#4ec9b0', 'js.kw': '#c586c0', 'lua.kw': '#c586c0', 'php.builtin': '#569cd6', 'php.const': '#d4d4d4', 'py.id': '#d4d4d4', 'py.kw': '#c586c0', 'py.prop': '#d4d4d4', 'rb.id': '#d4d4d4', 'rb.kw': '#c586c0', 'rs.builtin': '#569cd6', 'sh.kw': '#c586c0', 'sql.id': '#d4d4d4', 'ts.builtin': '#4ec9b0'},
  'light-plus': {plate: '#ffffff', ink: '#000000', arg: '#a31515', assign: '#001080', attr: '#e50000', builtin: '#795e26', call: '#000000', cdecl: '#0070c1', cmd: '#795e26', com: '#008000', const: '#0000ff', deco: '#267f99', esc: '#001080', field: '#001080', fn: '#795e26', hex: '#0451a5', id: '#001080', import: '#a31515', key: '#0451a5', kw: '#0000ff', member: '#267f99', ns: '#267f99', num: '#098658', op: '#000000', opt: '#0000ff', param: '#001080', prim: '#0000ff', prop: '#001080', pseudo: '#800000', punct: '#000000', qual: '#000000', regex: '#811f3f', sel: '#800000', str: '#a31515', tag: '#800000', tagp: '#800000', tplp: '#0000ff', type: '#267f99', unit: '#098658', value: '#0451a5', var: '#001080', 'c.id': '#000000', 'c.kw': '#af00db', 'css.key': '#e50000', 'css.kw': '#af00db', 'go.prim': '#267f99', 'html.id': '#000000', 'html.num': '#0000ff', 'html.punct': '#800000', 'html.str': '#0000ff', 'java.id': '#000000', 'java.prim': '#267f99', 'js.kw': '#af00db', 'lua.kw': '#af00db', 'php.builtin': '#0000ff', 'php.const': '#000000', 'py.id': '#000000', 'py.kw': '#af00db', 'py.prop': '#000000', 'rb.id': '#000000', 'rb.kw': '#af00db', 'rs.builtin': '#0000ff', 'sh.kw': '#af00db', 'sql.id': '#000000', 'ts.builtin': '#267f99'},
};
const THEME_NAMES = ['kit', ...Object.keys(THEMES)];
/** a kind the theme does not name takes another's colour */
const FALLBACK = { builtin: 'kw', const: 'num', tag: 'kw', attr: 'prop', sel: 'fn', var: 'id', cmd: 'fn', deco: 'kw', ins: 'str', del: 'kw', prop: 'id', type: 'id' };

/**
 * A named theme's colour for each kind in a language (an entry "lang.kind" where the theme's grammar for that
 * language colours it apart), read against its panel (comments at 3:1, the rest at 4.5:1).
 */
export function themeColours(name, lang = '') {
  const t = THEMES[name] ?? THEMES['github-dark'];
  return (kind) => {
    let k = kind, c;
    while (k && !(c = t[`${lang}.${k}`] ?? t[k])) k = FALLBACK[k];
    return readable(c ?? t.ink, t.plate, kind === 'com' ? 3 : 4.5);
  };
}

/** the kinds the document's own accent colours (the 'kit' theme), the rest in its text colour */
const KIT_ACCENT = new Set(['kw', 'fn', 'builtin', 'const', 'tag', 'sel', 'deco', 'del']);
const KIT_ACCENT2 = new Set(['str', 'ins']);

/** the colour of a token on the panel: its kind's in the theme, or the kit's accents and text colour for its kit kind (the kit's comments drawn faint) */
function kindPainter(p, pal) {
  if (p.theme && p.theme !== 'kit' && THEMES[p.theme]) {
    const of = themeColours(p.theme, p.lang);
    return { colour: (seg) => of(seg.kind), alpha: () => 1, plate: THEMES[p.theme].plate, ink: of('id') };
  }
  const kit = (seg) => seg.kit ?? seg.kind;
  return { colour: (seg) => KIT_ACCENT.has(kit(seg)) ? pal.accent : KIT_ACCENT2.has(kit(seg)) ? pal.accent2 : pal.ink, alpha: (seg) => kit(seg) === 'com' ? 0.55 : 1, plate: p.plate, ink: pal.ink };
}

/** the node's colours, each read against its panel */
const paletteOf = (p) => ({ ink: readable(p.ink, p.plate), accent: readable(p.accent, p.plate), accent2: readable(p.accent2 ?? p.accent, p.plate) });

// ── the code node ────────────────────────────────────────────
function familyOf(p, host) {
  if (!p.font) return 'ui-monospace, Menlo, Consolas, "Liberation Mono", monospace';
  try { return `"${host.asset(p.font)}", ui-monospace, Menlo, Consolas, monospace`; } catch { return 'ui-monospace, Menlo, Consolas, monospace'; }
}

const codeNode = {
  type: 'codeview.code', title: 'Code', category: 'Code',
  description: 'a program on screen in the kit\'s mono typeface, coloured by its tokens, typed or changed from a previous version',
  ai: { when: 'typed code and highlighted changes, for a developer tool\'s film: a function typed, a change shown (fill "from" with the previous version and key "progress"), lines highlighted while the voice points at them; keep to the lines that matter', avoid: 'a whole file at once (cut it to the lines the voice speaks about), type under 24 px, code as a picture the viewer cannot read in time; the code view is never for prose' },
  props: {
    code: { type: 'string', default: 'const ready = true;\nship();', label: 'Code', description: 'the code shown, in the language set; multiline' },
    lang: { type: 'enum', default: 'js', options: LANGS, label: 'Language', animatable: false },
    theme: { type: 'enum', default: 'kit', options: THEME_NAMES, label: 'Theme', animatable: false, description: 'kit: the colours below; a named theme (GitHub, Dracula, Nord…) brings its panel and its colours, each kept readable on it' },
    name: { type: 'string', default: '', label: 'File name', description: 'shown in a tab above the code; empty: no tab' },
    files: { type: 'json', shape: 'table', items: { name: { type: 'string', default: 'file.js' }, code: { type: 'string', default: '' }, lang: { type: 'string', default: '' } }, default: [], label: 'Files', animatable: false, description: 'several files, one tab each ([{ name, code, lang }]; the language from the name when left empty); they take the place of the code above' },
    file: { type: 'number', default: 0, min: 0, step: 0.001, label: 'Open file', description: 'the tab shown (0 the first); key it to go from one file to the next: the tab marker slides, the code crossfades' },
    marks: { type: 'json', shape: 'table', items: { line: { type: 'number', default: 1 }, text: { type: 'string', default: '' } }, default: [], label: 'Marked words', animatable: false, description: 'a word or a few on a line (1-based), every occurrence on it boxed in the accent' },
    notes: { type: 'json', shape: 'table', items: { line: { type: 'number', default: 1 }, text: { type: 'string', default: '' } }, default: [], label: 'Notes', animatable: false, description: 'a few words at the end of a line, an arrow pointing back at it' },
    errors: { type: 'json', shape: 'table', items: { line: { type: 'number', default: 1 }, text: { type: 'string', default: '' }, message: { type: 'string', default: '' } }, default: [], label: 'Errors', animatable: false, description: 'the text underlined with a red wave (the whole line when left empty), its message below' },
    annotate: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Annotations shown', description: '0 to 1: the boxes grow, the arrows reach their line, the waves draw; key it after the typing' },
    fold: { type: 'json', shape: 'table', items: { from: { type: 'number', default: 2 }, to: { type: 'number', default: 4 } }, default: [], label: 'Folded lines', animatable: false, description: 'ranges of lines (1-based) folded into one line that says how many it holds' },
    from: { type: 'string', default: '', label: 'Previous version', description: 'the code it changes from: the tokens both share slide, the rest leaves and arrives, over "progress"' },
    versions: { type: 'json', shape: 'list', items: { type: 'string', default: '' }, default: [], label: 'Versions', animatable: false, description: 'a series of versions the code goes through, one change after another over "progress"; they take the place of the code and the previous version' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: '1: the whole code shown (or the change done); key it for the typing' },
    highlight: { type: 'json', shape: 'list', items: { type: 'number', default: 1 }, default: [], label: 'Highlight', description: 'the lines (1-based) to lift; the others dim, the view scrolls to the first' },
    size: { type: 'number', default: 26, min: 8, step: 1, unit: 'px', label: 'Type size' },
    panel: { type: 'vec2', default: [960, 620], label: 'Panel', unit: 'px', animatable: false },
    ink: { type: 'paint', default: '@text', label: 'Code colour' },
    accent: { type: 'paint', default: '@accent', label: 'Accent' },
    accent2: { type: 'paint', default: '@accent', label: 'Second accent' },
    plate: { type: 'paint', default: '#0D1117', label: 'Panel' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ panel: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  render: {
    canvas2d(ctx, p, host) {
      const [w, h] = p.panel;
      if (w <= 0 || h <= 0) return;
      const size = p.size, lineH = size * 1.55, pad = Math.max(14, size * 0.55);
      const family = familyOf(p, host);
      ctx.font = `500 ${size}px ${family}`;
      // the panel, in the theme's colour when one is chosen
      const pal = paletteOf(p), paint = kindPainter(p, pal);
      ctx.fillStyle = paint.plate;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(18, size)); ctx.fill();
      // the files: several, one tab each, the open one (a fraction between two: the move from one to the next)
      const files = Array.isArray(p.files) ? p.files.filter((f) => f && typeof f === 'object') : [];
      const tabs = files.length ? files.map((f) => String(f.name ?? '')) : p.name ? [String(p.name)] : [];
      const at = files.length ? Math.min(files.length - 1, Math.max(0, Number(p.file) || 0)) : 0;
      const i0 = Math.floor(at), blend = files.length > 1 ? at - i0 : 0;
      const head = tabs.length ? Math.round(size * 1.8) : 0;
      if (tabs.length) {
        const r = Math.min(18, size);
        ctx.fillStyle = paint.ink; ctx.globalAlpha = 0.06;
        ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, head, [r, r, 0, 0]); ctx.fill();
        // the names, smaller until they fit the width
        let fs = size * 0.78;
        ctx.font = `500 ${fs}px ${family}`;
        const padX = fs * 0.9, widths = () => tabs.map((t) => ctx.measureText(t || ' ').width + padX * 2);
        let ws = widths();
        while (ws.reduce((a, b) => a + b, 0) > w - r && fs > size * 0.5) { fs *= 0.9; ctx.font = `500 ${fs}px ${family}`; ws = widths(); }
        const xs = []; let x = -w / 2 + r * 0.5;
        for (const tw of ws) { xs.push(x); x += tw; }
        const i1 = Math.min(tabs.length - 1, i0 + 1);
        const mx = xs[i0] + (xs[i1] - xs[i0]) * blend, mw = ws[i0] + (ws[i1] - ws[i0]) * blend;
        ctx.globalAlpha = 0.08; ctx.fillRect(mx, -h / 2, mw, head);
        ctx.globalAlpha = 1; ctx.fillStyle = paint.colour({ kind: 'kw' });
        ctx.fillRect(mx, -h / 2 + head - Math.max(2, size * 0.1), mw, Math.max(2, size * 0.1));
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = paint.ink;
        tabs.forEach((t, k) => {
          const on = k === i0 ? 1 - blend : k === i1 ? blend : 0;
          ctx.globalAlpha = 0.5 + 0.5 * on;
          ctx.fillText(t, xs[k] + padX, -h / 2 + head / 2);
        });
        ctx.globalAlpha = 1;
        ctx.font = `500 ${size}px ${family}`;
      }
      const top = -h / 2 + head;
      const caretColour = paint.colour({ kind: 'kw' });
      /** one file's code drawn (typed, changed or at rest), faded by `fade` */
      const body = (code, from, lang, progress, fade) => {
      const folded = foldLines(code, p.fold), before = foldLines(from, p.fold);
      const target = folded.text, source = from ? before.text : '';
      const numbers = folded.numbers;
      const changing = source.length > 0 && progress < 0.999;
      const visible = Math.max(1, Math.floor((h - head - 2 * pad) / lineH));
      const lineCount = numbers.length;
      // the highlighted lines (numbered as in the whole file) where they stand once folded
      const hl = (p.highlight ?? []).map((n) => numbers.indexOf(Number(n))).filter((n) => n >= 0);
      // scrolled to the first highlighted line when the code is longer than the panel
      const first = hl.length ? Math.min(...hl) : 0;
      const start = lineCount > visible ? Math.max(0, Math.min(first - 1, lineCount - visible)) : 0;
      const bandY = (n) => top + pad + (n - start) * lineH;
      ctx.fillStyle = paint.ink;
      for (const n of hl) {
        if (n < start || n >= start + visible) continue;
        ctx.globalAlpha = 0.08 * fade;
        ctx.fillRect(-w / 2 + 4, bandY(n), w - 8, lineH);
        ctx.globalAlpha = 1;
      }
      // the line numbers, a fold's line saying how many it holds
      ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillStyle = paint.ink;
      // the numbers' column: room for the widest (a file of ten lines or more no longer runs past the panel's edge)
      const widest = String(Math.max(1, ...numbers));
      const gutterW = Math.max(Math.max(2, widest.length) * size * 0.32, ctx.measureText(widest).width);
      const x0 = -w / 2 + pad + gutterW + size * 0.9;
      for (let n = start; n < Math.min(lineCount, start + visible); n++) {
        if (numbers[n] > 0) { ctx.globalAlpha = 0.35 * fade; ctx.fillText(String(numbers[n]), -w / 2 + pad + gutterW, bandY(n) + (lineH - size) / 2); continue; }
        const label = `⋯ ${-numbers[n]}`, lw = ctx.measureText(label).width + size * 0.8;
        ctx.globalAlpha = 0.1 * fade;
        ctx.beginPath(); ctx.roundRect(x0, bandY(n) + lineH * 0.12, lw, lineH * 0.76, lineH * 0.38); ctx.fill();
        ctx.globalAlpha = 0.6 * fade; ctx.textAlign = 'left';
        ctx.fillText(label, x0 + size * 0.4, bandY(n) + (lineH - size) / 2);
        ctx.textAlign = 'right';
      }
      ctx.globalAlpha = 1;
      const inView = (n) => n >= start && n < start + visible;
      const dimmed = (n) => hl.length > 0 && !hl.includes(n);
      ctx.textAlign = 'left';
      const drawSeg = (text, seg, x, y, alpha) => {
        ctx.fillStyle = paint.colour(seg);
        ctx.globalAlpha = alpha * paint.alpha(seg) * fade;
        ctx.fillText(text, x, y);
        ctx.globalAlpha = 1;
      };
      // the annotations (plan P13.3), on the code at rest or typed, revealed with "annotate"
      const notes = changing ? null : annotationsOf(p, numbers, target.split('\n'), ctx, x0, inView, bandY, lineH, size, w, h);
      if (notes) drawMarks(ctx, notes, paint, fade);
      if (changing) {
        // the change: what both share slides to its place, the rest fades out, the new types in
        const tgt = layoutLines(target, lang, ctx, size), src = layoutLines(source, lang, ctx, size);
        const flat = (lines) => {
          const map = new Map();
          for (let n = 0; n < lines.length; n++) for (const seg of lines[n]) if (!map.has(seg.i)) map.set(seg.i, { line: n, x: seg.x, text: seg.text, kind: seg.kind });
          return map;
        };
        const from = flat(src), to = flat(tgt);
        const { kept, removed, added } = once(`D\u0000${source.length}\u0000${target.length}\u0000${lex(source, lang).length}\u0000${lex(target, lang).length}\u0000${source}\u0000${target}`, () => tokenDiff(lex(source, lang), lex(target, lang)));
        const e = easeOut(progress);
        // a token on a line outside the panel's window is not drawn (never piled on the window's edge)
        const pos = (lines, map, i) => { const at = map.get(i); return at && inView(at.line) ? { x: x0 + at.x, y: bandY(at.line), line: at.line } : null; };
        for (const [ia, ib] of kept) {
          const a = pos(src, from, ia), b = pos(tgt, to, ib);
          if (!a || !b) continue;
          const seg = (() => { for (const s of tgt[b.line] ?? []) if (s.i === ib) return s; return null; })();
          if (!seg) continue;
          drawSeg(seg.text, seg, a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e, dimmed(b.line) ? 0.35 : 1);
        }
        for (const ia of removed) {
          const a = pos(src, from, ia);
          if (!a) continue;
          const seg = (() => { for (const s of src[a.line] ?? []) if (s.i === ia) return s; return null; })();
          if (!seg) continue;
          drawSeg(seg.text, seg, a.x, a.y, (1 - Math.min(1, e * 2)) * (dimmed(a.line) ? 0.35 : 1));
        }
        // the new ones type in over the second half, in reading order
        const e2 = Math.min(1, Math.max(0, (e - 0.5) * 2));
        let shown = 0, caretAt = null;
        for (const ib of added) {
          const b = pos(tgt, to, ib);
          if (!b) continue;
          const seg = (() => { for (const s of tgt[b.line] ?? []) if (s.i === ib) return s; return null; })();
          if (!seg) continue;
          shown++;
          if (shown / Math.max(1, added.length) > e2) { caretAt = { x: b.x, y: b.y }; break; }
          drawSeg(seg.text, seg, b.x, b.y, dimmed(b.line) ? 0.35 : 1);
        }
        if (caretAt && Math.floor(host.frame ?? 0) % 30 < 18) { ctx.fillStyle = caretColour; ctx.fillRect(caretAt.x, caretAt.y + size * 0.1, Math.max(2, size * 0.09), size); }
      } else if (progress < 0.999) {
        // the typing: characters at the seeded rhythm, the caret after the last one
        const letters = host.graphemes ? (s) => host.graphemes(s) : (s) => [...s];
        const times = once(`T\u0000${target}\u0000${lang}`, () => typingTimes(target, 7, 18, letters));
        const total = (times[times.length - 1] ?? 0) + 0.6;
        const now = progress * total;
        const lines = layoutLines(target, lang, ctx, size);
        // letters shown, counted as a reader counts them along the whole text, its line breaks included
        let shownChars = 0;
        for (const t of times) if (t <= now) shownChars++;
        let walked = 0, caret = null;
        outer:
        for (let n = 0; n < lines.length; n++) {
          if (n > 0) walked++; // the line break before this line
          let x = 0;
          for (const seg of lines[n]) {
            const chars = letters(seg.text);
            const remain = shownChars - walked;
            walked += chars.length;
            if (!inView(n)) { if (remain < chars.length) break outer; continue; }
            if (remain <= 0) { caret = { x: x0 + x, y: bandY(n) }; break outer; }
            const text = chars.slice(0, remain).join('');
            drawSeg(text, seg, x0 + x, bandY(n), dimmed(n) ? 0.35 : 1);
            if (remain < chars.length) { caret = { x: x0 + x + ctx.measureText(text).width, y: bandY(n) }; break outer; }
            x += seg.w;
          }
          if (inView(n)) caret = { x: x0 + x, y: bandY(n) };
          if (shownChars - walked <= 0) break;
        }
        if (caret && Math.floor(host.frame ?? 0) % 30 < 18) { ctx.fillStyle = caretColour; ctx.fillRect(caret.x, caret.y + size * 0.1, Math.max(2, size * 0.09), size); }
      } else {
        // at rest: the whole code, read from the panel's top
        const lines = layoutLines(target, lang, ctx, size);
        for (let n = start; n < Math.min(lines.length, start + visible); n++) {
          for (const seg of lines[n]) drawSeg(seg.text, seg, x0 + seg.x, bandY(n), dimmed(n) ? 0.35 : 1);
        }
      }
      if (notes) { drawNotes(ctx, notes, paint, fade, size, family); ctx.font = `500 ${size}px ${family}`; }
      };
      // the open file, or the two a move goes between, each faded by its share
      const fileOf = (k) => ({ code: String(files[k].code ?? ''), lang: files[k].lang && RULES[files[k].lang] ? files[k].lang : langOfFile(files[k].name) ?? p.lang });
      const series = Array.isArray(p.versions) ? p.versions.map((v) => String(v ?? '')) : [];
      if (!files.length && series.length >= 2) { const step = versionStep(series.length, p.progress); body(series[step.to], series[step.from], p.lang, step.local, 1); }
      else if (!files.length) body(String(p.code ?? ''), String(p.from ?? ''), p.lang, p.progress, 1);
      else if (blend < 0.001) { const f = fileOf(i0); body(f.code, '', f.lang, p.progress, 1); }
      else { const a = fileOf(i0), b = fileOf(i0 + 1); body(a.code, '', a.lang, 1, 1 - blend); body(b.code, '', b.lang, 1, blend); }
    },
  },
  export: {
    svg(p, host = {}) {
      // a still: the code as text, coloured, the whole of it (progress held at its value)
      const kitPlate = typeof p.plate === 'string' ? p.plate : '#0D1117';
      const ink = readable(typeof p.ink === 'string' ? p.ink : '#e6edf3', kitPlate), accent = readable(typeof p.accent === 'string' ? p.accent : '#2ec4b6', kitPlate), accent2 = typeof p.accent2 === 'string' ? readable(p.accent2, kitPlate) : accent;
      const paint = kindPainter({ ...p, plate: kitPlate }, { ink, accent, accent2 }), plate = paint.plate;
      const [w, h] = p.panel;
      const size = p.size, lineH = size * 1.55, pad = Math.max(14, size * 0.55);
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      let shown = String(p.code ?? '');
      if (p.progress < 0.999) {
        const letters = host.graphemes ? (s) => host.graphemes(s) : (s) => [...s];
        const times = typingTimes(shown, 7, 18, letters), total = (times[times.length - 1] ?? 0) + 0.6;
        let n = 0; for (const t of times) if (t <= p.progress * total) n++;
        shown = letters(shown).slice(0, n).join('');
      }
      const lines = lex(shown, p.lang);
      const rows = [];
      let row = [], x = 0;
      for (const tk of lines) {
        const parts = String(tk.text).split('\n');
        parts.forEach((part, k) => {
          if (k > 0) { rows.push(row); row = []; x = 0; }
          if (part) { row.push({ part, tk, x }); x += part.length * size * 0.6; }
        });
      }
      rows.push(row);
      const body = rows.map((row, n) => row.map((seg) =>
        `<tspan x="${(pad + seg.x).toFixed(1)}" y="${(pad + n * lineH + size).toFixed(1)}" fill="${paint.colour(seg.tk)}"${paint.alpha(seg.tk) < 1 ? ` fill-opacity="${paint.alpha(seg.tk)}"` : ''}>${esc(seg.part)}</tspan>`
      ).join('')).join('');
      // the node's own space is centred on the layer, as on the canvas
      return `<g transform="translate(${-w / 2} ${-h / 2})"><rect x="0" y="0" width="${w}" height="${h}" rx="14" fill="${plate}"/><text font-family="ui-monospace, Menlo, Consolas, monospace" font-size="${size}">${body}</text></g>`;
    },
  },
};

// ── the terminal node ────────────────────────────────────────
const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

const terminalNode = {
  type: 'codeview.terminal', title: 'Terminal', category: 'Code',
  description: 'a session that runs: commands typed at a human rhythm, output arriving in chunks, waits holding, a spinner stepping with time',
  ai: { when: 'a build or a test run under the voice: "$ npm run build", its output, a "..." wait between them; keep the session to what the film needs', avoid: 'a session longer than six or seven lines, output nobody reads, a wait without anything happening on the picture' },
  props: {
    script: { type: 'string', default: '$ npm run build\nvite v5 building...\n> built in 1.2s', label: 'Session', description: 'lines "$ command", "..." (with seconds: "... 2.5"), "[###] 2 label" for a progress bar and "> output" (ANSI colours read)' },
    cast: { type: 'string', default: '', label: 'Recording', description: 'an asciinema recording (the text of a .cast file, version 2 or 3) replayed at its own times; it takes the place of the session above' },
    idle: { type: 'number', default: 2, min: 0.2, step: 0.1, unit: 's', label: 'Longest pause', animatable: false, description: 'a pause of the recording longer than this is shortened to it' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: '1: the session over; key it to run it' },
    size: { type: 'number', default: 26, min: 8, step: 1, unit: 'px', label: 'Type size' },
    panel: { type: 'vec2', default: [960, 560], label: 'Panel', unit: 'px', animatable: false },
    ink: { type: 'paint', default: '@text', label: 'Text colour' },
    accent: { type: 'paint', default: '@accent', label: 'Accent' },
    accent2: { type: 'paint', default: '@accent', label: 'Second accent' },
    plate: { type: 'paint', default: '#0D1117', label: 'Panel' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ panel: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  render: {
    canvas2d(ctx, p, host) {
      const [w, h] = p.panel;
      if (w <= 0 || h <= 0) return;
      const size = p.size, lineH = size * 1.55, pad = Math.max(14, size * 0.55);
      ctx.font = `500 ${size}px ${familyOf(p, host)}`;
      const pal = paletteOf(p);
      // a recording replayed (plan P13.5): its screen at the share of its length the progress reaches
      if (p.cast) {
        let cast;
        try { cast = once(`C\u0000${p.idle}\u0000${p.cast}`, () => parseCast(p.cast, p.idle ?? 2)); } catch { cast = null; }
        ctx.fillStyle = p.plate;
        ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(18, size)); ctx.fill();
        if (!cast) return;
        const screen = castScreen(cast, p.progress * cast.duration + (p.progress >= 0.999 ? 1e9 : 0));
        const visible = Math.max(1, Math.floor((h - 2 * pad) / lineH));
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        screen.slice(-visible).forEach((runs, k) => {
          let x = -w / 2 + pad;
          const y = -h / 2 + pad + k * lineH;
          for (const r of runs) {
            ctx.fillStyle = r.colour === 'accent' ? pal.accent : r.colour === 'accent2' ? pal.accent2 : pal.ink;
            ctx.globalAlpha = r.colour === 'dim' ? 0.5 : r.colour ? 1 : 0.85;
            ctx.fillText(r.text, x, y);
            x += ctx.measureText(r.text).width;
          }
        });
        ctx.globalAlpha = 1;
        return;
      }
      const timeline = once(`S\u0000${p.script}`, () => sessionTimeline(p.script));
      const total = timeline.length ? timeline[timeline.length - 1].until : 1;
      const now = p.progress * total;
      // the lines the session has reached, the panel keeping its last ones
      const rows = [];
      for (const it of timeline) {
        if (now < it.at) break;
        if (it.kind === 'cmd') {
          const times = typingTimes(it.text, 7);
          const typed = times.filter((t) => t <= now - it.at).length;
          rows.push({ kind: 'prompt', text: it.text.slice(0, typed), typing: typed < it.text.length });
        } else if (it.kind === 'out') {
          // the output arrives in chunks: its runs cut where the arriving share stands
          let left = Math.min(it.text.length, Math.ceil(((now - it.at) / 0.3) * it.text.length));
          const runs = [];
          for (const r of it.runs ?? [{ text: it.text, colour: null }]) {
            if (left <= 0) break;
            runs.push({ text: r.text.slice(0, left), colour: r.colour });
            left -= r.text.length;
          }
          rows.push({ kind: 'out', runs });
        } else if (it.kind === 'bar') {
          // a progress bar stepping with time, full once its seconds are over
          const u = Math.min(1, Math.max(0, (now - it.at) / Math.max(0.05, it.until - it.at)));
          rows.push({ kind: 'bar', text: it.text, u });
        } else if (now < it.until) {
          rows.push({ kind: 'wait', text: SPIN[Math.floor(host.frame ?? 0) % SPIN.length] });
        }
      }
      const visible = Math.max(1, Math.floor((h - 2 * pad) / lineH));
      ctx.fillStyle = p.plate;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(18, size)); ctx.fill();
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      const shownRows = rows.slice(-visible);
      shownRows.forEach((row, k) => {
        const y = -h / 2 + pad + k * lineH;
        if (row.kind === 'prompt') {
          ctx.fillStyle = pal.accent;
          ctx.globalAlpha = 0.9;
          ctx.fillText('$', -w / 2 + pad, y);
          ctx.globalAlpha = 1;
          ctx.fillStyle = pal.ink;
          ctx.fillText(row.text, -w / 2 + pad + size * 0.9, y);
          if (row.typing && Math.floor(host.frame ?? 0) % 30 < 18) { ctx.fillStyle = pal.accent; ctx.fillRect(-w / 2 + pad + size * 0.9 + ctx.measureText(row.text).width, y + size * 0.1, Math.max(2, size * 0.09), size); }
        } else if (row.kind === 'wait') {
          ctx.fillStyle = pal.accent;
          ctx.globalAlpha = 0.8;
          ctx.fillText(row.text, -w / 2 + pad, y);
          ctx.globalAlpha = 1;
        } else if (row.kind === 'bar') {
          const cells = 24, full = Math.round(row.u * cells);
          let x = -w / 2 + pad;
          if (row.text) { ctx.fillStyle = pal.ink; ctx.globalAlpha = 0.85; ctx.fillText(row.text, x, y); x += ctx.measureText(`${row.text} `).width; }
          ctx.fillStyle = pal.accent; ctx.globalAlpha = 1;
          ctx.fillText('█'.repeat(full), x, y);
          const wFull = ctx.measureText('█'.repeat(full)).width;
          ctx.globalAlpha = 0.3;
          ctx.fillText('█'.repeat(cells - full), x + wFull, y);
          ctx.globalAlpha = 0.85; ctx.fillStyle = pal.ink;
          ctx.fillText(` ${Math.round(row.u * 100)}%`, x + ctx.measureText('█'.repeat(cells)).width, y);
          ctx.globalAlpha = 1;
        } else {
          let x = -w / 2 + pad;
          for (const r of row.runs) {
            ctx.fillStyle = r.colour === 'accent' ? pal.accent : r.colour === 'accent2' ? pal.accent2 : pal.ink;
            ctx.globalAlpha = r.colour === 'dim' ? 0.5 : r.colour === 'bright' || r.colour === 'accent' || r.colour === 'accent2' ? 1 : 0.85;
            ctx.fillText(r.text, x, y);
            x += ctx.measureText(r.text).width;
          }
          ctx.globalAlpha = 1;
        }
      });
    },
  },
};

// ── the tool ─────────────────────────────────────────────────
const isSession = (code) => /(^|\n)\s*\$/.test(code);

const codeScreen = {
  name: 'code-screen', title: 'Show code on screen',
  description: 'code or a terminal session in a window frame, typed at a readable rhythm, the lines that matter highlighted, a long file cut to what fits',
  input: {
    type: 'object',
    properties: {
      code: { type: 'string', title: 'Code', description: 'the code, or a session ("$ npm test", "> 3 passed", "...") for a terminal' },
      fixed: { type: 'string', title: 'Fixed version', description: 'when given, the code changes into it: the tokens both share slide, the rest leaves and arrives' },
      lang: { enum: LANGS, title: 'Language', description: 'js by default' },
      files: { type: 'array', title: 'Files', items: { type: 'object', properties: { name: { type: 'string' }, code: { type: 'string' }, path: { type: 'string' }, lang: { enum: LANGS } } }, description: 'several files instead of the code: one tab each, shown one after the other; each its code, or the path of a file of the project' },
      file: { type: 'string', title: 'File of the project', description: 'the path of a text file of the project (a script, JSON, Markdown, a web scene\'s file), read in place of the code; its language from its name' },
      cast: { type: 'string', title: 'Recording', description: 'an asciinema recording (the text of a .cast file) to replay in a terminal' },
      castFile: { type: 'string', title: 'Recording file', description: 'the path of a recording in the project, read in place of the text' },
      versions: { type: 'array', title: 'Versions', items: { type: 'string' }, description: 'three versions or more the code goes through, each change shown in turn' },
      marks: { type: 'array', title: 'Marked words', items: { type: 'object', properties: { line: { type: 'integer' }, text: { type: 'string' } }, required: ['line', 'text'] }, description: 'a word or a few on a line to box in the accent, after the typing' },
      notes: { type: 'array', title: 'Notes', items: { type: 'object', properties: { line: { type: 'integer' }, text: { type: 'string' } }, required: ['line', 'text'] }, description: 'a few words pointed at a line\'s end, after the typing' },
      errors: { type: 'array', title: 'Errors', items: { type: 'object', properties: { line: { type: 'integer' }, text: { type: 'string' }, message: { type: 'string' } }, required: ['line'] }, description: 'text underlined in red with its message, after the typing' },
      fold: { type: 'array', title: 'Folded lines', items: { type: 'array', items: { type: 'integer' } }, description: 'ranges [from, to] (1-based) folded into one line, to keep a long file on screen' },
      theme: { enum: THEME_NAMES, title: 'Theme', description: 'kit (the document\'s colours) by default; or a known editor theme' },
      title: { type: 'string', title: 'Window title', description: 'the file name, in the bar' },
      lines: { type: 'array', title: 'Highlight', items: { type: 'integer' }, description: 'the lines (1-based) to lift; the view scrolls to the first' },
      size: { type: 'number', title: 'Type size', description: '24 px at least on a 1080-high frame, 28 in 9:16; larger by default' },
      seconds: { type: 'number', title: 'Seconds on screen', description: 'from the code\'s length by default' },
    },
  },
  async run(a, ctx) {
    const comp = ctx.doc.compositions[ctx.compId];
    if (!comp) throw new Error('code-screen runs on a composition');
    const portrait = comp.height > comp.width;
    const floor = Math.round((portrait ? 28 / 1920 : 24 / 1080) * comp.height);
    const size = Math.max(floor, Math.round(a.size ?? (portrait ? 30 : 26)));
    // a file of the project read in place of the code (plan P13.4), its language and its name from its path
    const readFile = async (path) => {
      const text = await ctx.readText(String(path));
      if (text == null) throw new Error(`code-screen: no file ${path} in the project`);
      if (text.length > 200000) throw new Error(`code-screen: ${path} is too long to show (${text.length} characters)`);
      return text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    };
    const fromFile = a.file ? await readFile(a.file) : null;
    if (fromFile != null && !a.lang) a = { ...a, lang: langOfFile(a.file) ?? undefined };
    if (fromFile != null && !a.title) a = { ...a, title: String(a.file).split('/').pop() };
    // a series of versions: the first typed, then each change in turn
    const versions = Array.isArray(a.versions) ? a.versions.map((v) => String(v ?? '')).filter((v) => v.trim()).slice(0, 12) : [];
    const code = fromFile ?? (versions.length >= 2 ? versions[0] : String(a.code ?? ''));
    // several files: one tab each, shown one after the other (plan P13.2), each its code or a file of the project
    const given = Array.isArray(a.files) ? a.files.filter((f) => f && typeof f === 'object').slice(0, 8) : [];
    const files = [];
    for (const f of given) {
      const text = typeof f.code === 'string' && f.code.trim() ? f.code : f.path ? await readFile(f.path) : '';
      if (text.trim()) files.push({ ...f, name: f.name || (f.path ? String(f.path).split('/').pop() : ''), code: text });
    }
    // a recorded session (plan P13.5): replayed in the terminal at its own times
    const castText = a.castFile ? await readFile(a.castFile) : a.cast ? String(a.cast) : '';
    const cast = castText ? parseCast(castText, 2) : null;
    if (!code.trim() && !files.length && !cast) throw new Error('code-screen needs code, files or a recording');
    const lang = a.lang ?? (isSession(code) ? 'sh' : 'js');
    // the window frame: most of the format, its screen holding the code
    const frameW = Math.round(comp.width * 0.84), frameH = Math.round(comp.height * (portrait ? 0.72 : 0.82));
    const barH = Math.round(frameH * 0.07);
    const screenH = frameH - barH, screenW = frameW;
    // the lines that fit, the rest folded: a window around the first highlighted line when one is given
    const fit = maxLines(screenH, size);
    const lines = code.split('\n');
    const hl = (a.lines ?? []).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1);
    const first = hl.length ? Math.min(...hl) - 1 : 0;
    let shown = lines, cut = 0, at = 0;
    // folded blocks count as one line each; a file still too long is cut, its folds dropped (their lines moved)
    const folds = Array.isArray(a.fold) ? a.fold : [];
    const foldedLength = folds.length ? foldLines(code, folds).numbers.length : lines.length;
    if (foldedLength > fit) {
      at = Math.max(0, Math.min(first - Math.floor(fit / 3), lines.length - fit));
      shown = lines.slice(at, at + fit);
      cut = lines.length - fit;
    }
    // the highlighted lines counted in the window shown, the ones cut away dropped
    const lifted = hl.map((n) => n - at).filter((n) => n >= 1 && n <= shown.length);
    // the fixed version cut to the same window, so the change reads line for line
    const fixed = a.fixed ? (cut ? String(a.fixed).split('\n').slice(at, at + fit).join('\n') : String(a.fixed)) : '';
    const shownCode = shown.join('\n');
    const chars = shownCode.length;
    // a series: each version held, then changed into the next (the progress spans the changes)
    const steps = versions.length >= 2 ? versions.length - 1 : 0;
    const seconds = steps ? Math.round((a.seconds ?? 1.2 + steps * 2.6) * 100) / 100 : Math.round(Math.max(3, Math.min(14, a.seconds ?? chars / 26 + 2)) * 100) / 100;
    const seriesKeys = [{ t: 0, v: 0 }];
    for (let k = 1; k <= steps; k++) { const t0 = 1.2 + (k - 1) * (seconds - 1.2) / steps; seriesKeys.push({ t: Math.round(t0 * 100) / 100, v: (k - 1) / steps }, { t: Math.round((t0 + Math.min(1.4, (seconds - 1.2) / steps * 0.55)) * 100) / 100, v: k / steps }); }
    const typeDur = Math.round(seconds * 0.62 * 100) / 100;
    const tokens = ctx.doc.tokens ?? {};
    const colorOf = (name, fallback) => (tokens[name]?.type === 'color' ? `@${name}` : fallback);
    const ink = colorOf('ink', colorOf('text', '#F4F5F7'));
    const accent = colorOf('accent', '#2EC4B6');
    const accent2 = colorOf('accent2', accent);
    const plate = colorOf('plate', colorOf('background', '#0D1117'));
    const font = Object.entries(ctx.doc.assets).find(([, x]) => x.type === 'font' && /mono/i.test(`${x.name} ${x.family ?? ''}`))?.[0] ?? null;
    const r2 = (v) => Math.round(v * 100) / 100;
    const fps = comp.fps ?? 30;
    const perFile = files.map((f) => r2(Math.max(2.5, Math.min(6, f.code.length / 40 + 1.5))));
    const castSeconds = cast ? r2(Math.min(40, Math.max(1, cast.duration))) : 0;
    const dur = r2((cast ? castSeconds + 0.6 : files.length ? perFile.reduce((x, y) => x + y, 0) : seconds) + 0.6);
    const fileKeys = [{ t: 0, v: 0 }];
    for (let k = 1, t = 0; k < files.length; k++) { t += perFile[k - 1]; fileKeys.push({ t: r2(t - 0.45), v: k - 1 }, { t: r2(t), v: k }); }
    const cid = `code-${Date.now().toString(36)}`;
    const layers = {}, order = [];
    layers.frame = {
      type: 'ui.device', name: a.title ? `Window ${a.title}` : 'Window', in: 0, out: dur,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] },
      props: { device: 'window', size: [frameW, frameH], url: a.title ?? '' },
    };
    order.push('frame');
    layers.screen = {
      type: cast || isSession(code) ? 'codeview.terminal' : 'codeview.code', name: a.title || (cast ? 'Terminal' : 'Code'), in: 0, out: dur,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2 + barH / 2)] },
      props: cast
        ? { cast: castText, size, panel: [screenW, screenH], ink, accent, accent2, plate, ...(font ? { font } : {}), progress: { $k: [{ t: 0.15, v: 0 }, { t: r2(0.15 + castSeconds), v: 1 }] } }
        : files.length
        ? {
            files: files.map((f) => ({ name: String(f.name ?? ''), code: f.code.split('\n').slice(0, fit).join('\n'), lang: f.lang && RULES[f.lang] ? f.lang : langOfFile(f.name) ?? lang })),
            ...(files.length > 1 ? { file: { $k: fileKeys } } : {}),
            code: '', lang, size, panel: [screenW, screenH], ink, accent, accent2, plate, ...(font ? { font } : {}), ...(a.theme && a.theme !== 'kit' ? { theme: a.theme } : {}), progress: 1,
          }
        : isSession(code)
        ? { script: shownCode, size, panel: [screenW, screenH], ink, accent, accent2, plate, ...(font ? { font } : {}), progress: { $k: [{ t: 0.15, v: 0 }, { t: r2(0.15 + typeDur), v: 1 }] } }
        : {
            code: shownCode, lang, size, panel: [screenW, screenH], ink, accent, accent2, plate, ...(font ? { font } : {}), ...(a.theme && a.theme !== 'kit' ? { theme: a.theme } : {}),
            ...(lifted.length ? { highlight: lifted } : {}),
            ...(fixed ? { from: shownCode, code: fixed } : {}),
            ...(steps ? { versions: versions.map((v) => (cut ? v.split('\n').slice(at, at + fit).join('\n') : v)), from: '' } : {}),
            ...(folds.length && !cut ? { fold: folds } : {}),
            // the annotations, numbered as in the file, shown once the typing is over
            ...annotationProps(a, at, shown.length, r2(0.15 + typeDur)),
            progress: { $k: steps ? seriesKeys : [{ t: 0.15, v: 0 }, { t: r2(0.15 + typeDur), v: 1 }] },
          },
    };
    order.push('screen');
    const ops = [
      { op: 'add', path: `/compositions/${cid}`, value: { name: a.title ? `Code · ${a.title}` : 'Code', width: comp.width, height: comp.height, fps, duration: dur, background: comp.background, layers, order } },
    ];
    const cutNote = cut ? ` showing ${shown.length} of ${lines.length} lines (${cut} left out — highlight the lines that matter, or split the file across scenes)${folds.length ? '; the folds were dropped with the cut' : ''}` : '';
    if (cast) return {
      ops, label: 'Code on screen',
      text: `The recording replays in a terminal of ${frameW}×${frameH} at ${size} px over ${castSeconds} s (${cast.events.length} writes, pauses over 2 s shortened${cast.duration > 40 ? '; it ran longer than 40 s, so it plays faster: cut the recording to what the film needs' : ''}). Retime it on the layer's progress.`,
    };
    if (files.length) return {
      ops, label: 'Code on screen',
      text: `${files.length} file${files.length > 1 ? 's' : ''} in tabs (${files.map((f) => f.name || 'untitled').join(', ')}) fill a window of ${frameW}×${frameH} at ${size} px, ${files.length > 1 ? `each held ${perFile.join(', ')} s, the tab moving to the next` : `held ${perFile[0]} s`}; each file keeps its first ${fit} lines. The composition "Code" is its own scene: retime the moves on the layer's "Open file".`,
    };
    return {
      ops, label: 'Code on screen',
      text: `The code${a.file ? ` of ${a.file}` : ''} fills a window of ${frameW}×${frameH} at ${size} px (the floor at this format is ${floor} px), ${steps ? `going through ${versions.length} versions over ${seconds} s, each held then changed into the next` : `${typeDur} s of typing then held to ${seconds} s`}${a.fixed && !steps ? ', changing into the fixed version' : ''}${lifted.length ? `, lines ${lifted.map((n) => n + at).join(', ')} highlighted` : ''}.${cutNote} The composition "Code" is its own scene: move the window, retime the typing on the layer's progress, edit the code in the inspector.`,
    };
  },
};

/** the tool's annotations moved into the window shown (lines cut away dropped), revealed after `after` seconds */
function annotationProps(a, at, count, after) {
  const keep = (list) => (Array.isArray(list) ? list.filter((x) => x && Number.isInteger(Number(x.line))).map((x) => ({ ...x, line: Number(x.line) - at })).filter((x) => x.line >= 1 && x.line <= count) : []);
  const marks = keep(a.marks), notes = keep(a.notes), errors = keep(a.errors);
  if (!marks.length && !notes.length && !errors.length) return {};
  return { ...(marks.length ? { marks } : {}), ...(notes.length ? { notes } : {}), ...(errors.length ? { errors } : {}), annotate: { $k: [{ t: after, v: 0 }, { t: Math.round((after + 0.6) * 100) / 100, v: 1 }] } };
}

// ── the check ────────────────────────────────────────────────
const codeLegibility = {
  name: 'code-legibility', title: 'Code legibility',
  description: 'type under 24 px on a 1080-pixel-high frame (28 px in 9:16), more lines than the panel fits, a line typed faster than it can be read',
  run(ctx) {
    const out = [];
    const portrait = ctx.comp.height > ctx.comp.width;
    const floor = Math.round((portrait ? 28 / 1920 : 24 / 1080) * ctx.comp.height);
    const seen = new Set();
    for (const sample of ctx.samples) {
      for (const placed of sample.layers) {
        const code = placed.node.type === 'codeview.code', term = placed.node.type === 'codeview.terminal';
        if ((!code && !term) || placed.opacity < 0.5 || seen.has(placed.id)) continue;
        seen.add(placed.id);
        const name = placed.layer.name ?? placed.id;
        const size = Number(placed.props.size) || 0;
        if (size && size < floor) out.push({ check: 'code-legibility', severity: 'warning', message: `${name}: the code is ${Math.round(size)} px — under ${floor} px at this format it cannot be read on a phone; set it to ${floor} px or more` });
        const panel = placed.props.panel;
        // several files: the longest is the one that has to fit; folded blocks count as one line
        const files = Array.isArray(placed.props.files) ? placed.props.files.map((f) => String(f?.code ?? '')) : [];
        const text = files.length ? files.reduce((x, y) => (y.split('\n').length > x.split('\n').length ? y : x), '') : String(placed.props.code ?? placed.props.script ?? '');
        if (size && Array.isArray(panel) && panel[1] > 0) {
          const head = files.length || placed.props.name ? size * 1.8 : 0;
          const fit = maxLines(panel[1] - head, size);
          const lines = Array.isArray(placed.props.fold) && placed.props.fold.length ? foldLines(text, placed.props.fold).numbers.length : text.split('\n').length;
          if (lines > fit) out.push({ check: 'code-legibility', severity: 'warning', message: `${name}: ${lines} lines for the ${fit} the panel fits at ${Math.round(size)} px — cut the file to the lines that matter` });
        }
        const prog = placed.props.progress;
        if (text && prog && typeof prog === 'object' && Array.isArray(prog.$k) && prog.$k.length >= 2) {
          const span = Number(prog.$k[prog.$k.length - 1].t) - Number(prog.$k[0].t);
          if (span > 0.2 && text.length / span > 40) out.push({ check: 'code-legibility', severity: 'warning', message: `${name}: ${Math.round(text.length / span)} characters a second — over about 40 nobody reads what types; hold it longer or show less` });
        }
      }
    }
    return out;
  },
};

export const meta = { id: 'tramme/codeview', name: 'codeview', version: '1.5.0', description: 'Code and a terminal on screen: a lexer\'s colours in 26 languages, known editor themes, typing at a human rhythm, a change between two versions, a session that runs', api: 1 };
export const nodes = [codeNode, terminalNode];
export const tools = [codeScreen];
export const checks = [codeLegibility];
export const messages = {
  fr: {
    "lines \"$ command\", \"...\" (with seconds: \"... 2.5\"), \"[###] 2 label\" for a progress bar and \"> output\" (ANSI colours read)": "lignes « $ commande », « ... » (avec des secondes : « ... 2,5 »), « [###] 2 libellé » pour une barre de progression et « > sortie » (couleurs ANSI lues)",
    "the code, or a session (\"$ npm test\", \"> 3 passed\", \"...\") for a terminal": "le code, ou une session (« $ npm test », « > 3 passed », « ... ») pour un terminal",
    "Fixed version": "Version corrigée",
    "Window title": "Titre de la fenêtre",
    "Seconds on screen": "Secondes à l’écran",
    'Code': 'Code', 'Terminal': 'Terminal', 'Show code on screen': 'Montrer du code à l’écran', 'Code legibility': 'Lisibilité du code',
    'Language': 'Langage', 'Previous version': 'Version précédente', 'Progress': 'Progression', 'Highlight': 'Lignes soulignées',
    'Type size': 'Corps', 'Panel': 'Panneau', 'Code colour': 'Couleur du code', 'Accent': 'Accent', 'Second accent': 'Second accent', 'Font': 'Police',
    'Session': 'Session', 'Text colour': 'Couleur du texte',
    'Theme': 'Thème',
    'Recording': 'Enregistrement', 'Longest pause': 'Pause la plus longue', 'Recording file': 'Fichier d’enregistrement',
    'an asciinema recording (the text of a .cast file, version 2 or 3) replayed at its own times; it takes the place of the session above': 'un enregistrement asciinema (le texte d’un fichier .cast, version 2 ou 3) rejoué à ses propres temps ; il prend la place de la session ci-dessus',
    'a pause of the recording longer than this is shortened to it': 'une pause de l’enregistrement plus longue que cela est ramenée à cette durée',
    'an asciinema recording (the text of a .cast file) to replay in a terminal': 'un enregistrement asciinema (le texte d’un fichier .cast) à rejouer dans un terminal',
    'the path of a recording in the project, read in place of the text': 'le chemin d’un enregistrement du projet, lu à la place du texte',
    'Versions': 'Versions', 'File of the project': 'Fichier du projet',
    'a series of versions the code goes through, one change after another over "progress"; they take the place of the code and the previous version': 'une suite de versions par lesquelles passe le code, un changement après l’autre sur « progress » ; elles prennent la place du code et de la version précédente',
    'several files instead of the code: one tab each, shown one after the other; each its code, or the path of a file of the project': 'plusieurs fichiers au lieu du code : un onglet chacun, montrés l’un après l’autre ; chacun son code, ou le chemin d’un fichier du projet',
    "the path of a text file of the project (a script, JSON, Markdown, a web scene's file), read in place of the code; its language from its name": 'le chemin d’un fichier texte du projet (un script, du JSON, du Markdown, un fichier de scène web), lu à la place du code ; son langage d’après son nom',
    'three versions or more the code goes through, each change shown in turn': 'trois versions ou plus par lesquelles passe le code, chaque changement montré à son tour',
    'Marked words': 'Mots soulignés', 'Notes': 'Notes', 'Errors': 'Erreurs', 'Annotations shown': 'Annotations montrées',
    'a word or a few on a line (1-based), every occurrence on it boxed in the accent': 'un mot ou quelques-uns sur une ligne (à partir de 1), chaque occurrence encadrée de l’accent',
    'a few words at the end of a line, an arrow pointing back at it': 'quelques mots au bout d’une ligne, une flèche qui la désigne',
    'the text underlined with a red wave (the whole line when left empty), its message below': 'le texte souligné d’une vague rouge (toute la ligne s’il est laissé vide), son message dessous',
    '0 to 1: the boxes grow, the arrows reach their line, the waves draw; key it after the typing': 'de 0 à 1 : les cadres grandissent, les flèches rejoignent leur ligne, les vagues se tracent ; keyframez-le après la frappe',
    'a word or a few on a line to box in the accent, after the typing': 'un mot ou quelques-uns d’une ligne à encadrer de l’accent, après la frappe',
    "a few words pointed at a line's end, after the typing": 'quelques mots pointés vers le bout d’une ligne, après la frappe',
    'text underlined in red with its message, after the typing': 'du texte souligné de rouge avec son message, après la frappe',
    'File name': 'Nom du fichier', 'Files': 'Fichiers', 'Open file': 'Fichier ouvert', 'Folded lines': 'Lignes repliées',
    'shown in a tab above the code; empty: no tab': 'montré dans un onglet au-dessus du code ; vide : pas d’onglet',
    'several files, one tab each ([{ name, code, lang }]; the language from the name when left empty); they take the place of the code above': 'plusieurs fichiers, un onglet chacun ([{ name, code, lang }] ; le langage d’après le nom s’il est laissé vide) ; ils prennent la place du code ci-dessus',
    'the tab shown (0 the first); key it to go from one file to the next: the tab marker slides, the code crossfades': 'l’onglet montré (0 le premier) ; keyframez-le pour passer d’un fichier au suivant : le repère de l’onglet glisse, le code se fond',
    'ranges of lines (1-based) folded into one line that says how many it holds': 'des plages de lignes (à partir de 1) repliées en une ligne qui dit combien elle en contient',
    'ranges [from, to] (1-based) folded into one line, to keep a long file on screen': 'des plages [début, fin] (à partir de 1) repliées en une ligne, pour garder un long fichier à l’écran',
    'kit: the colours below; a named theme (GitHub, Dracula, Nord…) brings its panel and its colours, each kept readable on it': 'trousse : les couleurs ci-dessous ; un thème nommé (GitHub, Dracula, Nord…) apporte son panneau et ses couleurs, chacune gardée lisible dessus',
    "kit (the document's colours) by default; or a known editor theme": 'trousse (les couleurs du document) par défaut ; ou un thème d’éditeur connu',
    'the code shown, in the language set; multiline': 'le code montré, dans le langage choisi ; multi-ligne',
    'the code it changes from: the tokens both share slide, the rest leaves and arrives, over "progress"': 'le code dont il part : les tokens partagés glissent, les autres partent et arrivent, sur « progress »',
    '1: the whole code shown (or the change done); key it for the typing': '1 : tout le code montré (ou le changement fait) ; keyframez-le pour la frappe',
    'the lines (1-based) to lift; the others dim, the view scrolls to the first': 'les lignes (à partir de 1) à soulever ; les autres s’estompent, la vue rejoint la première',
    'a program on screen in the kit\'s mono typeface, coloured by its tokens, typed or changed from a previous version': 'un programme à l’écran dans la mono de la trousse, coloré par ses tokens, tapé ou changé depuis une version précédente',
    'a session that runs: commands typed at a human rhythm, output arriving in chunks, waits holding, a spinner stepping with time': 'une session qui tourne : commandes tapées à un rythme humain, sortie qui arrive en morceaux, attentes qui tiennent, un spinner qui suit le temps',
    'lines "$ command", "..." (with seconds: "... 2.5") and "> output"': 'lignes « $ commande », « ... » (avec des secondes : « ... 2,5 ») et « > sortie »',
    '1: the session over; key it to run it': '1 : la session finie ; keyframez-la pour la jouer',
    'the code or the session to show ("$ npm run build" lines make a terminal)': 'le code ou la session à montrer (des lignes « $ npm run build » font un terminal)',
    'when given, the code changes into it: the tokens both share slide, the rest leaves and arrives': 's’il est donné, le code change en lui : les tokens partagés glissent, les autres partent et arrivent',
    'js by default': 'js par défaut',
    'the file name, in the bar': 'le nom du fichier, dans la barre',
    'the lines (1-based) to lift; the view scrolls to the first': 'les lignes (à partir de 1) à soulever ; la vue rejoint la première',
    '24 px at least on a 1080-high frame, 28 in 9:16; larger by default': '24 px au moins sur un cadre de 1080 de haut, 28 en 9:16 ; plus grand par défaut',
    'from the code\'s length by default': 'd’après la longueur du code par défaut',
    'code or a terminal session in a window frame, typed at a readable rhythm, the lines that matter highlighted, a long file cut to what fits': 'du code ou une session de terminal dans un cadre de fenêtre, tapé à un rythme lisible, les lignes qui comptent soulevées, un long fichier coupé à ce qui tient',
    'type under 24 px on a 1080-pixel-high frame (28 px in 9:16), more lines than the panel fits, a line typed faster than it can be read': 'du texte sous 24 px sur un cadre de 1080 de haut (28 px en 9:16), plus de lignes que le panneau n’en tient, une ligne tapée plus vite qu’on ne la lit',
  },
};
