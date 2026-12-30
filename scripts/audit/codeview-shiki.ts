// The code view's colours set beside shiki's (MIT, a dev dependency only), snippet by snippet (plan P13.1): for each
// of the themes the pack carries, the share of the characters (spaces left out) both draw in the same colour.
// `--fit` prints the themes' table the pack keeps: for each theme and each kind of token, the colour shiki gives most
// often to the characters the pack's lexer puts in that kind, across the snippets (the theme's own background and
// text colour for the panel and the plain names).
//   node scripts/audit/codeview-shiki.ts [--json out.json] [--fit] [--only lang]
import fs from 'node:fs';
import { createHighlighter } from 'shiki';
import { lex, THEMES, themeColours } from '../../plugins/codeview.js';

/** the pack's language and shiki's name for it */
export const LANGS: Record<string, string> = {
  js: 'javascript', ts: 'typescript', py: 'python', rs: 'rust', go: 'go', sh: 'bash', json: 'json', css: 'css', html: 'html', sql: 'sql',
  c: 'c', java: 'java', php: 'php', rb: 'ruby', lua: 'lua',
};

/** thirty snippets, two in each of fifteen languages, of the kind a film shows */
export const SNIPPETS: { lang: string; code: string }[] = [
  { lang: 'js', code: "import { readFile } from 'node:fs/promises';\n\n// count the words of a file\nexport async function count(path) {\n  const text = await readFile(path, 'utf8');\n  return text.split(/\\s+/).filter(Boolean).length;\n}" },
  { lang: 'js', code: "const button = document.querySelector('#send');\nbutton.addEventListener('click', async () => {\n  const res = await fetch('/api/send', { method: 'POST' });\n  if (!res.ok) throw new Error(`failed: ${res.status}`);\n  console.log('sent', true, null);\n});" },
  { lang: 'ts', code: "interface User {\n  id: number;\n  name: string;\n  email?: string;\n}\n\nexport function greet(user: User): string {\n  return `Hello, ${user.name}!`;\n}" },
  { lang: 'ts', code: "type Status = 'idle' | 'loading' | 'done';\n\nclass Store<T> {\n  private items: T[] = [];\n  add(item: T): void {\n    this.items.push(item);\n  }\n  get size(): number { return this.items.length; }\n}" },
  { lang: 'py', code: "import json\nfrom pathlib import Path\n\n# load the settings\ndef load(path: str) -> dict:\n    with open(path) as f:\n        return json.load(f)\n\nsettings = load(\"config.json\")\nprint(settings.get('debug', False))" },
  { lang: 'py', code: "class Counter:\n    def __init__(self, start=0):\n        self.value = start\n\n    def tick(self, step=1):\n        self.value += step\n        return self.value\n\nc = Counter(10)\nfor _ in range(3):\n    c.tick()" },
  { lang: 'rs', code: "use std::collections::HashMap;\n\nfn main() {\n    let mut scores: HashMap<String, u32> = HashMap::new();\n    scores.insert(String::from(\"blue\"), 10);\n    // print every score\n    for (team, score) in &scores {\n        println!(\"{}: {}\", team, score);\n    }\n}" },
  { lang: 'rs', code: "#[derive(Debug)]\nstruct Point {\n    x: f64,\n    y: f64,\n}\n\nimpl Point {\n    fn distance(&self, other: &Point) -> f64 {\n        ((self.x - other.x).powi(2) + (self.y - other.y).powi(2)).sqrt()\n    }\n}" },
  { lang: 'go', code: "package main\n\nimport (\n\t\"fmt\"\n\t\"net/http\"\n)\n\nfunc handler(w http.ResponseWriter, r *http.Request) {\n\tfmt.Fprintf(w, \"Hello, %s!\", r.URL.Path[1:])\n}\n\nfunc main() {\n\thttp.HandleFunc(\"/\", handler)\n\thttp.ListenAndServe(\":8080\", nil)\n}" },
  { lang: 'go', code: "type Stack struct {\n\titems []int\n}\n\n// Push adds a value on top\nfunc (s *Stack) Push(v int) {\n\ts.items = append(s.items, v)\n}\n\nfunc (s *Stack) Len() int {\n\treturn len(s.items)\n}" },
  { lang: 'sh', code: "#!/usr/bin/env bash\nset -euo pipefail\n\n# build every package\nfor dir in packages/*; do\n  echo \"building $dir\"\n  (cd \"$dir\" && npm run build)\ndone" },
  { lang: 'sh', code: "NAME=\"tramme\"\nif [ -f \"$HOME/.config/$NAME\" ]; then\n  source \"$HOME/.config/$NAME\"\nfi\n\ndeploy() {\n  git push origin main\n  curl -s https://example.com/hook\n}" },
  { lang: 'json', code: "{\n  \"name\": \"tramme\",\n  \"version\": \"1.4.0\",\n  \"private\": true,\n  \"scripts\": {\n    \"build\": \"vite build\",\n    \"test\": \"vitest\"\n  },\n  \"engines\": { \"node\": \">=24\" }\n}" },
  { lang: 'json', code: "[\n  { \"id\": 1, \"title\": \"Intro\", \"duration\": 4.5, \"done\": false },\n  { \"id\": 2, \"title\": \"Demo\", \"duration\": 12, \"done\": true },\n  { \"id\": 3, \"title\": null, \"tags\": [\"draft\", \"fr\"] }\n]" },
  { lang: 'css', code: "/* the card */\n.card {\n  display: grid;\n  gap: 12px;\n  padding: 1.5rem;\n  border-radius: 16px;\n  background: #0d1117;\n  color: white;\n}" },
  { lang: 'css', code: "@media (max-width: 600px) {\n  .nav > a:hover {\n    color: #2ec4b6;\n    transition: color 200ms ease-in-out;\n  }\n  #title {\n    font-size: 2em;\n  }\n}" },
  { lang: 'html', code: "<!DOCTYPE html>\n<html lang=\"en\">\n  <head>\n    <meta charset=\"utf-8\">\n    <title>Tramme</title>\n  </head>\n  <body>\n    <!-- the app -->\n    <div id=\"app\" class=\"dark\"></div>\n  </body>\n</html>" },
  { lang: 'html', code: "<form action=\"/login\" method=\"post\">\n  <label for=\"email\">Email</label>\n  <input type=\"email\" id=\"email\" required>\n  <button type=\"submit\">Sign in &rarr;</button>\n</form>" },
  { lang: 'sql', code: "-- the ten best customers\nSELECT c.name, SUM(o.total) AS spent\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nWHERE o.created_at > '2025-01-01'\nGROUP BY c.name\nORDER BY spent DESC\nLIMIT 10;" },
  { lang: 'sql', code: "CREATE TABLE users (\n  id INTEGER PRIMARY KEY,\n  email TEXT NOT NULL,\n  created_at TIMESTAMP DEFAULT now()\n);\n\nINSERT INTO users (email) VALUES ('ada@example.com');" },
  { lang: 'c', code: "#include <stdio.h>\n\n/* print the first numbers */\nint main(void) {\n    int total = 0;\n    for (int i = 0; i < 10; i++) {\n        total += i;\n    }\n    printf(\"total: %d\\n\", total);\n    return 0;\n}" },
  { lang: 'c', code: "typedef struct {\n    float x, y;\n} vec2;\n\nstatic vec2 add(vec2 a, vec2 b) {\n    vec2 r = { a.x + b.x, a.y + b.y };\n    return r;\n}" },
  { lang: 'java', code: "import java.util.List;\n\npublic class Main {\n    // the entry point\n    public static void main(String[] args) {\n        List<String> names = List.of(\"Ada\", \"Linus\");\n        for (String name : names) {\n            System.out.println(\"Hi \" + name);\n        }\n    }\n}" },
  { lang: 'java', code: "public record Point(double x, double y) {\n    @Override\n    public String toString() {\n        return \"(\" + x + \", \" + y + \")\";\n    }\n\n    public boolean isOrigin() {\n        return x == 0 && y == 0;\n    }\n}" },
  { lang: 'php', code: "<?php\n\nfunction greet(string $name): string {\n    // say hello\n    return \"Hello, \" . $name;\n}\n\n$names = ['Ada', 'Linus'];\nforeach ($names as $n) {\n    echo greet($n);\n}" },
  { lang: 'php', code: "<?php\n\nclass Cart {\n    private array $items = [];\n\n    public function add(string $sku, int $qty = 1): void {\n        $this->items[$sku] = $qty;\n    }\n\n    public function count(): int {\n        return count($this->items);\n    }\n}" },
  { lang: 'rb', code: "require 'json'\n\n# a tiny counter\nclass Counter\n  attr_reader :value\n\n  def initialize(start = 0)\n    @value = start\n  end\n\n  def tick!\n    @value += 1\n  end\nend" },
  { lang: 'rb', code: "names = %w[ada linus grace]\nnames.each do |name|\n  puts \"Hello, #{name.capitalize}!\"\nend\n\nsquares = (1..5).map { |n| n * n }\nputs squares.sum if squares.any?" },
  { lang: 'lua', code: "-- a player\nlocal Player = {}\nPlayer.__index = Player\n\nfunction Player.new(name)\n  local self = setmetatable({}, Player)\n  self.name = name\n  self.score = 0\n  return self\nend" },
  { lang: 'lua', code: "local function sum(list)\n  local total = 0\n  for _, v in ipairs(list) do\n    total = total + v\n  end\n  return total\nend\n\nprint(\"total: \" .. sum({1, 2, 3}), nil, true)" },
];

/** each character of a snippet with the colour shiki gives it in a theme (spaces left out) */
async function shikiColours(themes: string[]) {
  const h = await createHighlighter({ themes, langs: [...new Set(Object.values(LANGS))] });
  return {
    of(code: string, lang: string, theme: string): string[] {
      const out: string[] = [];
      for (const line of h.codeToTokensBase(code, { lang: LANGS[lang] as never, theme: theme as never })) {
        for (const tk of line) for (const ch of tk.content) out.push(/\s/.test(ch) ? ' ' : String(tk.color ?? '').toLowerCase().slice(0, 7));
        out.push(' ');
      }
      return out;
    },
    theme: (name: string) => h.getTheme(name),
  };
}

/** each character of a snippet with the kind the pack's lexer gives it */
const kindsOf = (code: string, lang: string) => {
  const out: string[] = [];
  for (const tk of lex(code, lang)) for (const ch of tk.text) out.push(/\s/.test(ch) ? ' ' : tk.kind);
  return out;
};

export interface Row { lang: string; n: number; theme: string; share: number }

/** the share of characters both colour alike, snippet by snippet and theme by theme, and its mean */
export async function compareWithShiki(snippets = SNIPPETS, themes = Object.keys(THEMES)): Promise<{ rows: Row[]; mean: number; byTheme: Record<string, number> }> {
  const sh = await shikiColours(themes);
  const rows: Row[] = [];
  snippets.forEach((s, n) => {
    const kinds = kindsOf(s.code, s.lang);
    for (const theme of themes) {
      const want = sh.of(s.code, s.lang, theme), colours = themeColours(theme, s.lang);
      let same = 0, all = 0;
      for (let i = 0, j = 0; i < kinds.length; i++) {
        if (kinds[i] === ' ') continue;
        while (j < want.length && want[j] === ' ') j++;
        all++;
        if (colours(kinds[i]).toLowerCase().slice(0, 7) === want[j]) same++;
        j++;
      }
      rows.push({ lang: s.lang, n, theme, share: all ? same / all : 1 });
    }
  });
  const mean = rows.reduce((a, r) => a + r.share, 0) / rows.length;
  const byTheme = Object.fromEntries(themes.map((t) => { const rs = rows.filter((r) => r.theme === t); return [t, rs.reduce((a, r) => a + r.share, 0) / rs.length]; }));
  return { rows, mean, byTheme };
}

/** the themes' table: per theme, the colour shiki gives most often to each kind of the pack's lexer */
export async function fitThemes(themes: string[], snippets = SNIPPETS) {
  const sh = await shikiColours(themes);
  const table: Record<string, Record<string, string>> = {};
  for (const theme of themes) {
    const t = sh.theme(theme) as { bg: string; fg: string };
    // votes for a colour: per kind over every language, and per kind in each language
    const votes = new Map<string, Map<string, number>>();
    const vote = (key: string, colour: string) => { const m = votes.get(key) ?? new Map(); m.set(colour, (m.get(colour) ?? 0) + 1); votes.set(key, m); };
    for (const s of snippets) {
      const kinds = kindsOf(s.code, s.lang), want = sh.of(s.code, s.lang, theme);
      for (let i = 0, j = 0; i < kinds.length; i++) {
        if (kinds[i] === ' ') continue;
        while (j < want.length && want[j] === ' ') j++;
        vote(kinds[i], want[j]); vote(`${s.lang}.${kinds[i]}`, want[j]);
        j++;
      }
    }
    const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0];
    const row: Record<string, string> = { plate: t.bg.toLowerCase().slice(0, 7), ink: t.fg.toLowerCase().slice(0, 7) };
    for (const [kind, m] of [...votes].sort()) if (!kind.includes('.')) row[kind] = top(m)[0];
    // a language apart where its grammar gives the kind another colour, on enough characters to tell
    for (const [key, m] of [...votes].sort()) {
      if (!key.includes('.')) continue;
      const [colour, n] = top(m);
      if (colour !== row[key.split('.')[1]] && n >= 6) row[key] = colour;
    }
    table[theme] = row;
  }
  return table;
}

if (import.meta.main) {
  const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const only = arg('--only');
  const snippets = only ? SNIPPETS.filter((s) => s.lang === only) : SNIPPETS;
  if (process.argv.includes('--fit')) {
    const names = (arg('--themes') ?? Object.keys(THEMES).join(',')).split(',');
    const table = await fitThemes(names, snippets);
    for (const [name, row] of Object.entries(table)) console.log(`  '${name}': ${JSON.stringify(row).replace(/"([\w.]+)":/g, (_, k) => (k.includes('.') ? `'${k}': ` : `${k}: `)).replace(/"/g, "'").replace(/,/g, ', ')},`);
  } else {
    const out = await compareWithShiki(snippets);
    for (const lang of [...new Set(snippets.map((s) => s.lang))]) {
      const rs = out.rows.filter((r) => r.lang === lang);
      console.log(`${lang.padEnd(5)} ${(rs.reduce((a, r) => a + r.share, 0) / rs.length * 100).toFixed(1)} %`);
    }
    for (const [t, v] of Object.entries(out.byTheme)) console.log(`${t.padEnd(18)} ${(v * 100).toFixed(1)} %`);
    console.log(`mean ${(out.mean * 100).toFixed(1)} %`);
    const json = arg('--json');
    if (json) fs.writeFileSync(json, JSON.stringify(out, null, 1));
  }
}
