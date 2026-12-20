/**
 * Браузерный интерпретатор подмножества встроенного языка 1С:Предприятие 8.3 (BSL).
 * 100% автономен (работает в браузере любого телефона и ПК без сервера).
 */

export interface BslStats {
  mapsCreated: number;
  tablesCreated: number;
  tableIndexesAdded: number;
  arraysCreated: number;
}

export interface BslRunResult {
  ok: boolean;
  stdout: string;
  error: string;
  steps: number;
  stats: BslStats;
}

export interface BslCheckResult extends BslRunResult {
  passed: boolean;
  message: string;
}

class BSLError extends Error {}
class ReturnSignal {
  constructor(public value: unknown) {}
}
class BreakSignal {}
class ContinueSignal {}

function bslEq(a: unknown, b: unknown): boolean {
  if (typeof a === 'boolean' || typeof b === 'boolean') return typeof a === typeof b && a === b;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  return a === b;
}

function bslStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'Да' : 'Нет';
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : String(Math.round(val * 1e9) / 1e9);
  }
  return String(val);
}

class BSLArray {
  items: unknown[];
  constructor(items?: unknown[]) {
    this.items = items ? [...items] : [];
  }
  add(v: unknown) { this.items.push(v); }
  count() { return this.items.length; }
  find(v: unknown) {
    const i = this.items.findIndex((x) => bslEq(x, v));
    return i >= 0 ? i : null;
  }
  insert(idx: number, v: unknown) { this.items.splice(Math.trunc(idx), 0, v); }
  delete(idx: number) { this.items.splice(Math.trunc(idx), 1); }
  clear() { this.items.length = 0; }
  get(idx: number) { return this.items[Math.trunc(idx)] ?? null; }
  set(idx: number, v: unknown) { this.items[Math.trunc(idx)] = v; }
}

class BSLKeyValue {
  constructor(public key: unknown, public value: unknown) {}
}

class BSLStruct {
  private data = new Map<string, [string, unknown]>();
  constructor(keysCsv?: string, values?: unknown[]) {
    if (keysCsv) {
      const keys = keysCsv.split(',').map((k) => k.trim()).filter(Boolean);
      keys.forEach((k, idx) => {
        this.data.set(k.toLowerCase(), [k, values && idx < values.length ? values[idx] : null]);
      });
    }
  }
  insert(key: string, val: unknown = null) { this.data.set(key.toLowerCase(), [key, val]); }
  getProp(key: string): unknown {
    const entry = this.data.get(key.toLowerCase());
    if (!entry) throw new BSLError(`Поле объекта не обнаружено (${key})`);
    return entry[1];
  }
  setProp(key: string, val: unknown) {
    const low = key.toLowerCase();
    const existing = this.data.get(low);
    this.data.set(low, [existing ? existing[0] : key, val]);
  }
  hasProp(key: string): [boolean, unknown] {
    const entry = this.data.get(key.toLowerCase());
    return entry ? [true, entry[1]] : [false, null];
  }
  delete(key: string) { this.data.delete(key.toLowerCase()); }
  count() { return this.data.size; }
  iterItems(): BSLKeyValue[] {
    return Array.from(this.data.values()).map(([k, v]) => new BSLKeyValue(k, v));
  }
  toPlain(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of this.data.values()) out[k] = toPlain(v);
    return out;
  }
}

class BSLMap {
  private data = new Map<unknown, unknown>();
  insert(k: unknown, v: unknown) { this.data.set(k, v); }
  get(k: unknown) { return this.data.has(k) ? this.data.get(k) : null; }
  delete(k: unknown) { this.data.delete(k); }
  count() { return this.data.size; }
  clear() { this.data.clear(); }
  iterItems(): BSLKeyValue[] {
    return Array.from(this.data.entries()).map(([k, v]) => new BSLKeyValue(k, v));
  }
  toPlain(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of this.data.entries()) out[String(k)] = toPlain(v);
    return out;
  }
}

class BSLTableColumns {
  constructor(public table: BSLValueTable) {}
  add(name: string) {
    if (!this.table.columns.some((c) => c.toLowerCase() === name.toLowerCase())) {
      this.table.columns.push(name);
      for (const r of this.table.rows) r.insert(name, null);
    }
  }
  count() { return this.table.columns.length; }
}

class BSLTableIndexes {
  constructor(public table: BSLValueTable) {}
  add(colsCsv: string) {
    const cols = colsCsv.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean).join(',');
    if (cols) this.table.indexedCols.add(cols);
  }
}

class BSLValueTable {
  columns: string[] = [];
  rows: BSLStruct[] = [];
  indexedCols = new Set<string>();
  colsProxy = new BSLTableColumns(this);
  indexesProxy = new BSLTableIndexes(this);

  addRow(): BSLStruct {
    const row = new BSLStruct();
    for (const c of this.columns) row.insert(c, null);
    this.rows.push(row);
    return row;
  }
  count() { return this.rows.length; }
  clear() { this.rows.length = 0; }
  find(val: unknown, colsCsv?: string) {
    const cols = colsCsv ? colsCsv.split(',').map((c) => c.trim()).filter(Boolean) : this.columns;
    for (const r of this.rows) {
      for (const c of cols) {
        const [ok, cell] = r.hasProp(c);
        if (ok && bslEq(cell, val)) return r;
      }
    }
    return null;
  }
  findRows(filter: BSLStruct): BSLArray {
    const out = new BSLArray();
    const criteria = filter.iterItems();
    for (const r of this.rows) {
      const ok = criteria.every((kv) => {
        const [has, cell] = r.hasProp(String(kv.key));
        return has && bslEq(cell, kv.value);
      });
      if (ok) out.add(r);
    }
    return out;
  }
  total(col: string): number {
    let acc = 0;
    for (const r of this.rows) {
      const [ok, v] = r.hasProp(col);
      if (ok && typeof v === 'number') acc += v;
    }
    return Math.round(acc * 1e6) / 1e6;
  }
  sort(orderCsv: string) {
    const specs = orderCsv
      .split(',')
      .map((p) => p.trim().split(/\s+/))
      .filter((t) => t[0])
      .map((t) => ({ col: t[0], desc: ['убыв', 'desc'].includes((t[1] || '').toLowerCase()) }));
    for (const spec of [...specs].reverse()) {
      this.rows.sort((a, b) => {
        const va = a.hasProp(spec.col)[1];
        const vb = b.hasProp(spec.col)[1];
        let cmp = 0;
        if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
        else cmp = String(va ?? '').localeCompare(String(vb ?? ''));
        return spec.desc ? -cmp : cmp;
      });
    }
  }
  groupBy(groupCsv: string, sumCsv = '') {
    const gCols = groupCsv.split(',').map((c) => c.trim()).filter(Boolean);
    const sCols = sumCsv.split(',').map((c) => c.trim()).filter(Boolean);
    const grouped = new Map<string, BSLStruct>();
    for (const r of this.rows) {
      const key = gCols.map((c) => String(r.hasProp(c)[1] ?? '')).join('\u0000');
      if (!grouped.has(key)) {
        const nr = new BSLStruct();
        for (const c of gCols) nr.insert(c, r.hasProp(c)[1]);
        for (const c of sCols) {
          const v = r.hasProp(c)[1];
          nr.insert(c, typeof v === 'number' ? v : 0);
        }
        grouped.set(key, nr);
      } else {
        const accRow = grouped.get(key)!;
        for (const c of sCols) {
          const v = r.hasProp(c)[1];
          const cur = (accRow.hasProp(c)[1] as number) || 0;
          accRow.setProp(c, Math.round((cur + (typeof v === 'number' ? v : 0)) * 1e6) / 1e6);
        }
      }
    }
    this.columns = [...gCols, ...sCols];
    this.rows = Array.from(grouped.values());
  }
}

function toPlain(v: unknown): unknown {
  if (v instanceof BSLArray) return v.items.map(toPlain);
  if (v instanceof BSLStruct) return v.toPlain();
  if (v instanceof BSLMap) return v.toPlain();
  return v;
}

function fromPlain(v: unknown): unknown {
  if (Array.isArray(v)) return new BSLArray(v.map(fromPlain));
  if (v && typeof v === 'object') {
    const st = new BSLStruct();
    for (const [k, val] of Object.entries(v)) st.insert(k, fromPlain(val));
    return st;
  }
  return v;
}

interface Tok {
  kind: string;
  value: string;
  line: number;
}

const KW: Record<string, string> = {
  если: 'IF', тогда: 'THEN', иначеесли: 'ELSIF', иначе: 'ELSE', конецесли: 'ENDIF',
  для: 'FOR', каждого: 'EACH', из: 'IN', по: 'TO', цикл: 'DO', конеццикла: 'ENDDO',
  пока: 'WHILE', функция: 'FUNC', конецфункции: 'ENDFUNC', процедура: 'PROC',
  конецпроцедуры: 'ENDPROC', возврат: 'RETURN', прервать: 'BREAK', продолжить: 'CONTINUE',
  перем: 'VAR', новый: 'NEW', попытка: 'TRY', исключение: 'EXCEPT', конецпопытки: 'ENDTRY',
  вызватьисключение: 'RAISE', и: 'AND', или: 'OR', не: 'NOT', истина: 'TRUE',
  ложь: 'FALSE', неопределено: 'UNDEF', null: 'UNDEF', экспорт: 'EXPORT', знач: 'VAL',
};

function tokenize(source: string): Tok[] {
  const tokens: Tok[] = [];
  let i = 0;
  let line = 1;
  const n = source.length;
  const isAlpha = (c: string) => /[А-Яа-яЁёA-Za-z_]/.test(c);
  const isAlnum = (c: string) => /[А-Яа-яЁёA-Za-z0-9_]/.test(c);

  while (i < n) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (ch === '\n') { line++; i++; continue; }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < n && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '&' || (ch === '#' && (i === 0 || source[i - 1] === '\n'))) {
      while (i < n && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '"') {
      i++;
      let buf = '';
      while (i < n) {
        if (source[i] === '"') {
          if (source[i + 1] === '"') { buf += '"'; i += 2; continue; }
          i++;
          break;
        }
        if (source[i] === '\n') {
          line++;
          buf += '\n';
          i++;
          while (i < n && (source[i] === ' ' || source[i] === '\t' || source[i] === '\r')) i++;
          if (source[i] === '|') i++;
          continue;
        }
        buf += source[i++];
      }
      tokens.push({ kind: 'STRING', value: buf, line });
      continue;
    }
    if (/\d/.test(ch)) {
      const start = i;
      let dot = false;
      while (i < n && (/\d/.test(source[i]) || (source[i] === '.' && !dot))) {
        if (source[i] === '.') dot = true;
        i++;
      }
      tokens.push({ kind: 'NUMBER', value: source.slice(start, i), line });
      continue;
    }
    if (isAlpha(ch)) {
      const start = i;
      while (i < n && isAlnum(source[i])) i++;
      const word = source.slice(start, i);
      const kw = KW[word.toLowerCase()];
      tokens.push({ kind: kw || 'IDENT', value: word, line });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (two === '<>' || two === '<=' || two === '>=') {
      tokens.push({ kind: 'OP', value: two, line });
      i += 2;
      continue;
    }
    const single: Record<string, string> = {
      '(': 'LPAREN', ')': 'RPAREN', '[': 'LBRACKET', ']': 'RBRACKET',
      ',': 'COMMA', '.': 'DOT', ';': 'SEMI', '?': 'QMARK', '=': 'EQ',
      '+': 'OP', '-': 'OP', '*': 'OP', '/': 'OP', '%': 'OP', '<': 'OP', '>': 'OP',
    };
    if (ch in single) {
      tokens.push({ kind: single[ch], value: ch, line });
      i++;
      continue;
    }
    throw new BSLError(`Неизвестный символ '${ch}' в строке ${line}`);
  }
  tokens.push({ kind: 'EOF', value: '', line });
  return tokens;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = Record<string, any>;

class Parser {
  pos = 0;
  constructor(private tokens: Tok[]) {}
  cur() { return this.tokens[this.pos]; }
  eat(kind?: string): Tok {
    const t = this.cur();
    if (kind && t.kind !== kind) throw new BSLError(`Строка ${t.line}: ожидалось ${kind}, получено '${t.value}'`);
    this.pos++;
    return t;
  }
  match(kind: string): boolean {
    if (this.cur().kind === kind) { this.pos++; return true; }
    return false;
  }
  parseProgram(): Node[] {
    const stmts: Node[] = [];
    while (this.cur().kind !== 'EOF') {
      while (this.match('SEMI')) {}
      if (this.cur().kind === 'EOF') break;
      stmts.push(this.parseStmt());
      while (this.match('SEMI')) {}
    }
    return stmts;
  }
  parseBlock(stops: Set<string>): Node[] {
    const stmts: Node[] = [];
    while (!stops.has(this.cur().kind) && this.cur().kind !== 'EOF') {
      while (this.match('SEMI')) {}
      if (stops.has(this.cur().kind) || this.cur().kind === 'EOF') break;
      stmts.push(this.parseStmt());
      while (this.match('SEMI')) {}
    }
    return stmts;
  }
  parseStmt(): Node {
    const tok = this.cur();
    if (tok.kind === 'VAR') {
      this.eat('VAR');
      const names = [this.eat('IDENT').value];
      while (this.match('COMMA')) names.push(this.eat('IDENT').value);
      this.match('EXPORT');
      return { type: 'var', names };
    }
    if (tok.kind === 'FUNC' || tok.kind === 'PROC') {
      const isFunc = tok.kind === 'FUNC';
      this.eat();
      const name = this.eat('IDENT').value;
      this.eat('LPAREN');
      const params: [string, Node | null][] = [];
      if (this.cur().kind !== 'RPAREN') {
        while (true) {
          this.match('VAL');
          const pname = this.eat('IDENT').value;
          const defExpr = this.match('EQ') ? this.parseExpr() : null;
          params.push([pname, defExpr]);
          if (!this.match('COMMA')) break;
        }
      }
      this.eat('RPAREN');
      this.match('EXPORT');
      const endKind = isFunc ? 'ENDFUNC' : 'ENDPROC';
      const body = this.parseBlock(new Set([endKind]));
      this.eat(endKind);
      return { type: 'def', name, params, body, isFunc };
    }
    if (tok.kind === 'IF') {
      this.eat('IF');
      const cond = this.parseExpr();
      this.eat('THEN');
      const thenBody = this.parseBlock(new Set(['ELSIF', 'ELSE', 'ENDIF']));
      const branches: [Node, Node[]][] = [[cond, thenBody]];
      while (this.match('ELSIF')) {
        const c = this.parseExpr();
        this.eat('THEN');
        branches.push([c, this.parseBlock(new Set(['ELSIF', 'ELSE', 'ENDIF']))]);
      }
      const elseBody = this.match('ELSE') ? this.parseBlock(new Set(['ENDIF'])) : [];
      this.eat('ENDIF');
      return { type: 'if', branches, else: elseBody };
    }
    if (tok.kind === 'FOR') {
      this.eat('FOR');
      if (this.match('EACH')) {
        const v = this.eat('IDENT').value;
        this.eat('IN');
        const iterable = this.parseExpr();
        this.eat('DO');
        const body = this.parseBlock(new Set(['ENDDO']));
        this.eat('ENDDO');
        return { type: 'foreach', var: v, iterable, body };
      }
      const v = this.eat('IDENT').value;
      this.eat('EQ');
      const start = this.parseExpr();
      this.eat('TO');
      const end = this.parseExpr();
      this.eat('DO');
      const body = this.parseBlock(new Set(['ENDDO']));
      this.eat('ENDDO');
      return { type: 'for', var: v, start, end, body };
    }
    if (tok.kind === 'WHILE') {
      this.eat('WHILE');
      const cond = this.parseExpr();
      this.eat('DO');
      const body = this.parseBlock(new Set(['ENDDO']));
      this.eat('ENDDO');
      return { type: 'while', cond, body };
    }
    if (tok.kind === 'RETURN') {
      this.eat('RETURN');
      if (['SEMI', 'ENDIF', 'ENDDO', 'ENDFUNC', 'ENDPROC', 'ELSE', 'ELSIF', 'EXCEPT', 'ENDTRY', 'EOF'].includes(this.cur().kind)) {
        return { type: 'return', value: null };
      }
      return { type: 'return', value: this.parseExpr() };
    }
    if (tok.kind === 'BREAK') { this.eat('BREAK'); return { type: 'break' }; }
    if (tok.kind === 'CONTINUE') { this.eat('CONTINUE'); return { type: 'continue' }; }
    if (tok.kind === 'TRY') {
      this.eat('TRY');
      const tryBody = this.parseBlock(new Set(['EXCEPT']));
      this.eat('EXCEPT');
      const excBody = this.parseBlock(new Set(['ENDTRY']));
      this.eat('ENDTRY');
      return { type: 'try', try: tryBody, except: excBody };
    }
    if (tok.kind === 'RAISE') {
      this.eat('RAISE');
      const msg = ['SEMI', 'EOF'].includes(this.cur().kind) ? { type: 'lit', value: 'Исключение' } : this.parseExpr();
      return { type: 'raise', msg };
    }

    const expr = this.parsePostfix();
    if (this.match('EQ')) {
      return { type: 'assign', target: expr, value: this.parseExpr() };
    }
    return { type: 'expr_stmt', expr };
  }
  parseExpr(): Node { return this.parseOr(); }
  parseOr(): Node {
    let left = this.parseAnd();
    while (this.match('OR')) left = { type: 'bin', op: 'OR', left, right: this.parseAnd() };
    return left;
  }
  parseAnd(): Node {
    let left = this.parseNot();
    while (this.match('AND')) left = { type: 'bin', op: 'AND', left, right: this.parseNot() };
    return left;
  }
  parseNot(): Node {
    if (this.match('NOT')) return { type: 'unary', op: 'NOT', expr: this.parseNot() };
    return this.parseCmp();
  }
  parseCmp(): Node {
    let left = this.parseAdd();
    while (this.cur().kind === 'EQ' || (this.cur().kind === 'OP' && ['<>', '<', '<=', '>', '>='].includes(this.cur().value))) {
      const op = this.eat().value;
      left = { type: 'bin', op, left, right: this.parseAdd() };
    }
    return left;
  }
  parseAdd(): Node {
    let left = this.parseMul();
    while (this.cur().kind === 'OP' && (this.cur().value === '+' || this.cur().value === '-')) {
      const op = this.eat().value;
      left = { type: 'bin', op, left, right: this.parseMul() };
    }
    return left;
  }
  parseMul(): Node {
    let left = this.parseUnary();
    while (this.cur().kind === 'OP' && ['*', '/', '%'].includes(this.cur().value)) {
      const op = this.eat().value;
      left = { type: 'bin', op, left, right: this.parseUnary() };
    }
    return left;
  }
  parseUnary(): Node {
    if (this.cur().kind === 'OP' && (this.cur().value === '-' || this.cur().value === '+')) {
      return { type: 'unary', op: this.eat().value, expr: this.parseUnary() };
    }
    return this.parsePostfix();
  }
  parsePostfix(): Node {
    let node = this.parsePrimary();
    while (true) {
      if (this.match('DOT')) {
        const prop = this.eat().value;
        if (this.match('LPAREN')) node = { type: 'method', obj: node, name: prop, args: this.parseArgs() };
        else node = { type: 'attr', obj: node, name: prop };
      } else if (this.match('LBRACKET')) {
        const idx = this.parseExpr();
        this.eat('RBRACKET');
        node = { type: 'index', obj: node, index: idx };
      } else if (this.match('LPAREN')) {
        node = { type: 'call', callee: node, args: this.parseArgs() };
      } else break;
    }
    return node;
  }
  parseArgs(): Node[] {
    const args: Node[] = [];
    if (this.cur().kind !== 'RPAREN') {
      while (true) {
        if (this.cur().kind === 'COMMA') args.push({ type: 'lit', value: null });
        else args.push(this.parseExpr());
        if (!this.match('COMMA')) break;
      }
    }
    this.eat('RPAREN');
    return args;
  }
  parsePrimary(): Node {
    const tok = this.cur();
    if (tok.kind === 'NUMBER') { this.eat(); return { type: 'lit', value: Number(tok.value) }; }
    if (tok.kind === 'STRING') { this.eat(); return { type: 'lit', value: tok.value }; }
    if (tok.kind === 'TRUE') { this.eat(); return { type: 'lit', value: true }; }
    if (tok.kind === 'FALSE') { this.eat(); return { type: 'lit', value: false }; }
    if (tok.kind === 'UNDEF') { this.eat(); return { type: 'lit', value: null }; }
    if (tok.kind === 'QMARK') {
      this.eat('QMARK'); this.eat('LPAREN');
      const cond = this.parseExpr(); this.eat('COMMA');
      const t = this.parseExpr(); this.eat('COMMA');
      const f = this.parseExpr(); this.eat('RPAREN');
      return { type: 'ternary', cond, true: t, false: f };
    }
    if (tok.kind === 'NEW') {
      this.eat('NEW');
      const cls = this.eat('IDENT').value;
      const args = this.match('LPAREN') ? this.parseArgs() : [];
      return { type: 'new', class: cls, args };
    }
    if (tok.kind === 'IDENT') { this.eat(); return { type: 'ident', name: tok.value }; }
    if (tok.kind === 'LPAREN') {
      this.eat('LPAREN');
      const expr = this.parseExpr();
      this.eat('RPAREN');
      return expr;
    }
    throw new BSLError(`Строка ${tok.line}: неожиданный токен '${tok.value}'`);
  }
}

class BSLRuntime {
  static MAX_STEPS = 80_000;
  stdout: string[] = [];
  globals: Record<string, unknown> = {};
  funcs: Record<string, Node> = {};
  steps = 0;
  lastError = '';
  stats: BslStats = { mapsCreated: 0, tablesCreated: 0, tableIndexesAdded: 0, arraysCreated: 0 };

  tick() {
    this.steps++;
    if (this.steps > BSLRuntime.MAX_STEPS) {
      throw new BSLError('Превышен лимит шагов выполнения (возможен бесконечный цикл).');
    }
  }

  run(code: string) {
    const ast = new Parser(tokenize(code)).parseProgram();
    for (const s of ast) if (s.type === 'def') this.funcs[s.name.toLowerCase()] = s;
    for (const s of ast) if (s.type !== 'def') this.execStmt(s, this.globals);
  }

  execBlock(stmts: Node[], env: Record<string, unknown>) {
    for (const s of stmts) this.execStmt(s, env);
  }

  execStmt(stmt: Node, env: Record<string, unknown>) {
    this.tick();
    switch (stmt.type) {
      case 'var':
        for (const n of stmt.names as string[]) if (!(n.toLowerCase() in env)) env[n.toLowerCase()] = null;
        return;
      case 'assign': {
        const val = this.evalExpr(stmt.value, env);
        const target = stmt.target;
        if (target.type === 'ident') env[target.name.toLowerCase()] = val;
        else if (target.type === 'attr') {
          const obj = this.evalExpr(target.obj, env);
          if (obj instanceof BSLStruct) obj.setProp(target.name, val);
          else throw new BSLError(`Нельзя присвоить свойство '${target.name}'`);
        } else if (target.type === 'index') {
          const obj = this.evalExpr(target.obj, env);
          const idx = this.evalExpr(target.index, env);
          if (obj instanceof BSLArray) obj.set(Number(idx), val);
          else if (obj instanceof BSLMap) obj.insert(idx, val);
          else throw new BSLError('Объект не поддерживает индексацию');
        } else throw new BSLError('Некорректная цель присваивания');
        return;
      }
      case 'expr_stmt':
        this.evalExpr(stmt.expr, env);
        return;
      case 'if':
        for (const [cond, body] of stmt.branches as [Node, Node[]][]) {
          if (this.evalExpr(cond, env)) { this.execBlock(body, env); return; }
        }
        this.execBlock(stmt.else, env);
        return;
      case 'for': {
        const start = Math.trunc(Number(this.evalExpr(stmt.start, env)));
        const end = Math.trunc(Number(this.evalExpr(stmt.end, env)));
        const vname = stmt.var.toLowerCase();
        for (let cur = start; cur <= end; cur++) {
          env[vname] = cur;
          try { this.execBlock(stmt.body, env); }
          catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'foreach': {
        const iterable = this.evalExpr(stmt.iterable, env);
        const vname = stmt.var.toLowerCase();
        let seq: unknown[];
        if (iterable instanceof BSLArray) seq = iterable.items;
        else if (iterable instanceof BSLValueTable) seq = iterable.rows;
        else if (iterable instanceof BSLStruct || iterable instanceof BSLMap) seq = iterable.iterItems();
        else throw new BSLError('Для Каждого поддерживает Массив, ТаблицаЗначений, Структура, Соответствие');
        for (const item of seq) {
          env[vname] = item;
          try { this.execBlock(stmt.body, env); }
          catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'while':
        while (this.evalExpr(stmt.cond, env)) {
          this.tick();
          try { this.execBlock(stmt.body, env); }
          catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      case 'return':
        throw new ReturnSignal(stmt.value !== null ? this.evalExpr(stmt.value, env) : null);
      case 'break':
        throw new BreakSignal();
      case 'continue':
        throw new ContinueSignal();
      case 'try':
        try { this.execBlock(stmt.try, env); }
        catch (err) {
          if (err instanceof ReturnSignal || err instanceof BreakSignal || err instanceof ContinueSignal) throw err;
          this.lastError = err instanceof Error ? err.message : String(err);
          this.execBlock(stmt.except, env);
        }
        return;
      case 'raise':
        throw new BSLError(bslStr(this.evalExpr(stmt.msg, env)));
    }
  }

  evalExpr(node: Node, env: Record<string, unknown>): unknown {
    this.tick();
    switch (node.type) {
      case 'lit': return node.value;
      case 'ident': {
        const low = node.name.toLowerCase();
        if (low in env) return env[low];
        if (low in this.globals) return this.globals[low];
        return null;
      }
      case 'unary': {
        const v = this.evalExpr(node.expr, env);
        if (node.op === '-') return -Number(v);
        if (node.op === '+') return +Number(v);
        return !v;
      }
      case 'ternary':
        return this.evalExpr(node.cond, env) ? this.evalExpr(node.true, env) : this.evalExpr(node.false, env);
      case 'bin': {
        const op = node.op;
        if (op === 'AND') return Boolean(this.evalExpr(node.left, env)) && Boolean(this.evalExpr(node.right, env));
        if (op === 'OR') return Boolean(this.evalExpr(node.left, env)) || Boolean(this.evalExpr(node.right, env));
        const l = this.evalExpr(node.left, env);
        const r = this.evalExpr(node.right, env);
        if (op === '+') return typeof l === 'string' || typeof r === 'string' ? bslStr(l) + bslStr(r) : Number(l) + Number(r);
        if (op === '-') return Number(l) - Number(r);
        if (op === '*') return Number(l) * Number(r);
        if (op === '/') { if (Number(r) === 0) throw new BSLError('Деление на ноль'); return Number(l) / Number(r); }
        if (op === '%') return Number(l) % Number(r);
        if (op === '=') return bslEq(l, r);
        if (op === '<>') return !bslEq(l, r);
        if (op === '<') return (l as number) < (r as number);
        if (op === '<=') return (l as number) <= (r as number);
        if (op === '>') return (l as number) > (r as number);
        if (op === '>=') return (l as number) >= (r as number);
        return null;
      }
      case 'new': {
        const cls = node.class.toLowerCase();
        const args = (node.args as Node[]).map((a) => this.evalExpr(a, env));
        if (cls === 'массив') {
          this.stats.arraysCreated++;
          return args[0] && typeof args[0] === 'number' ? new BSLArray(Array(Math.trunc(args[0])).fill(null)) : new BSLArray();
        }
        if (cls === 'структура') return args.length ? new BSLStruct(String(args[0]), args.slice(1)) : new BSLStruct();
        if (cls === 'соответствие') { this.stats.mapsCreated++; return new BSLMap(); }
        if (cls === 'таблицазначений') { this.stats.tablesCreated++; return new BSLValueTable(); }
        throw new BSLError(`Конструктор 'Новый ${node.class}' не поддерживается в песочнице`);
      }
      case 'attr': {
        const obj = this.evalExpr(node.obj, env);
        const low = node.name.toLowerCase();
        if (obj instanceof BSLKeyValue) {
          if (low === 'ключ') return obj.key;
          if (low === 'значение') return obj.value;
        }
        if (obj instanceof BSLStruct) return obj.getProp(node.name);
        if (obj instanceof BSLValueTable) {
          if (low === 'колонки') return obj.colsProxy;
          if (low === 'индексы') return obj.indexesProxy;
        }
        throw new BSLError(`Свойство '${node.name}' не найдено`);
      }
      case 'index': {
        const obj = this.evalExpr(node.obj, env);
        const idx = this.evalExpr(node.index, env);
        if (obj instanceof BSLArray) return obj.get(Number(idx));
        if (obj instanceof BSLMap) return obj.get(idx);
        if (obj instanceof BSLValueTable) return obj.rows[Math.trunc(Number(idx))] ?? null;
        if (obj instanceof BSLStruct) return obj.getProp(String(idx));
        throw new BSLError('Объект не поддерживает обращение по индексу');
      }
      case 'method': {
        const obj = this.evalExpr(node.obj, env);
        const m = node.name.toLowerCase();
        if (obj instanceof BSLStruct && m === 'свойство') {
          const key = String(this.evalExpr(node.args[0], env));
          const [ok, val] = obj.hasProp(key);
          if (node.args.length >= 2 && node.args[1].type === 'ident') {
            env[node.args[1].name.toLowerCase()] = val;
          }
          return ok;
        }
        const args = (node.args as Node[]).map((a) => this.evalExpr(a, env));
        return this.callMethod(obj, m, args);
      }
      case 'call': {
        if (node.callee.type !== 'ident') throw new BSLError('Некорректный вызов функции');
        const fname = node.callee.name.toLowerCase();
        const args = (node.args as Node[]).map((a) => this.evalExpr(a, env));
        return this.callGlobalOrUser(fname, args);
      }
    }
    throw new BSLError(`Неизвестный узел выражения: ${node.type}`);
  }

  private callMethod(obj: unknown, m: string, args: unknown[]): unknown {
    if (obj instanceof BSLArray) {
      if (m === 'добавить') { obj.add(args[0]); return null; }
      if (m === 'количество') return obj.count();
      if (m === 'найти') return obj.find(args[0]);
      if (m === 'вставить') { obj.insert(Number(args[0]), args[1]); return null; }
      if (m === 'удалить') { obj.delete(Number(args[0])); return null; }
      if (m === 'очистить') { obj.clear(); return null; }
      if (m === 'получить') return obj.get(Number(args[0]));
      if (m === 'установить') { obj.set(Number(args[0]), args[1]); return null; }
    }
    if (obj instanceof BSLStruct) {
      if (m === 'вставить') { obj.insert(String(args[0]), args.length > 1 ? args[1] : null); return null; }
      if (m === 'удалить') { obj.delete(String(args[0])); return null; }
      if (m === 'количество') return obj.count();
    }
    if (obj instanceof BSLMap) {
      if (m === 'вставить') { obj.insert(args[0], args[1]); return null; }
      if (m === 'получить') return obj.get(args[0]);
      if (m === 'удалить') { obj.delete(args[0]); return null; }
      if (m === 'количество') return obj.count();
      if (m === 'очистить') { obj.clear(); return null; }
    }
    if (obj instanceof BSLTableColumns) {
      if (m === 'добавить') { obj.add(String(args[0])); return null; }
      if (m === 'количество') return obj.count();
    }
    if (obj instanceof BSLTableIndexes) {
      if (m === 'добавить') { obj.add(String(args[0])); this.stats.tableIndexesAdded++; return null; }
    }
    if (obj instanceof BSLValueTable) {
      if (m === 'добавить') return obj.addRow();
      if (m === 'количество') return obj.count();
      if (m === 'очистить') { obj.clear(); return null; }
      if (m === 'найти') return obj.find(args[0], args[1] ? String(args[1]) : undefined);
      if (m === 'найтистроки') return obj.findRows(args[0] as BSLStruct);
      if (m === 'итог') return obj.total(String(args[0]));
      if (m === 'сортировать') { obj.sort(String(args[0])); return null; }
      if (m === 'свернуть') { obj.groupBy(String(args[0]), args[1] ? String(args[1]) : ''); return null; }
    }
    throw new BSLError(`Метод '${m}' не найден`);
  }

  private callGlobalOrUser(fname: string, args: unknown[]): unknown {
    if (fname in this.funcs) {
      const fn = this.funcs[fname];
      const localEnv: Record<string, unknown> = {};
      (fn.params as [string, Node | null][]).forEach(([pname, defExpr], idx) => {
        if (idx < args.length) localEnv[pname.toLowerCase()] = args[idx];
        else if (defExpr !== null) localEnv[pname.toLowerCase()] = this.evalExpr(defExpr, this.globals);
        else localEnv[pname.toLowerCase()] = null;
      });
      try { this.execBlock(fn.body, localEnv); }
      catch (sig) {
        if (sig instanceof ReturnSignal) return sig.value;
        throw sig;
      }
      return null;
    }

    if (fname === 'сообщить') { this.stdout.push(args.length ? bslStr(args[0]) : ''); return null; }
    if (fname === 'стрдлина') return bslStr(args[0]).length;
    if (fname === 'сокрлп') return bslStr(args[0]).trim();
    if (fname === 'сокрл') return bslStr(args[0]).trimStart();
    if (fname === 'сокрп') return bslStr(args[0]).trimEnd();
    if (fname === 'лев') return bslStr(args[0]).slice(0, Math.trunc(Number(args[1])));
    if (fname === 'прав') { const n = Math.trunc(Number(args[1])); const s = bslStr(args[0]); return n > 0 ? s.slice(-n) : ''; }
    if (fname === 'сред') {
      const s = bslStr(args[0]);
      const start = Math.max(1, Math.trunc(Number(args[1]))) - 1;
      return args.length >= 3 && args[2] !== null ? s.slice(start, start + Math.trunc(Number(args[2]))) : s.slice(start);
    }
    if (fname === 'нрег') return bslStr(args[0]).toLowerCase();
    if (fname === 'врег') return bslStr(args[0]).toUpperCase();
    if (fname === 'стрнайти') { const p = bslStr(args[0]).indexOf(bslStr(args[1])); return p >= 0 ? p + 1 : 0; }
    if (fname === 'стрзаменить') return bslStr(args[0]).split(bslStr(args[1])).join(bslStr(args[2]));
    if (fname === 'стрразделить') {
      let parts = bslStr(args[0]).split(bslStr(args[1]));
      const includeEmpty = args.length >= 3 && args[2] !== null ? Boolean(args[2]) : true;
      if (!includeEmpty) parts = parts.filter((p) => p !== '');
      return new BSLArray(parts);
    }
    if (fname === 'стрсоединить') {
      const arr = args[0] as BSLArray;
      const sep = args.length >= 2 && args[1] !== null ? bslStr(args[1]) : '';
      return arr.items.map(bslStr).join(sep);
    }
    if (fname === 'стршаблон') {
      let tpl = bslStr(args[0]);
      for (let i = 1; i < args.length; i++) tpl = tpl.split(`%${i}`).join(bslStr(args[i]));
      return tpl;
    }
    if (fname === 'пустаястрока') return bslStr(args[0]).trim().length === 0;
    if (fname === 'стрначинаетсяс') return bslStr(args[0]).startsWith(bslStr(args[1]));
    if (fname === 'стрзаканчиваетсяна') return bslStr(args[0]).endsWith(bslStr(args[1]));
    if (fname === 'окр') {
      const num = Number(args[0]);
      const digits = args.length >= 2 && args[1] !== null ? Math.trunc(Number(args[1])) : 0;
      const factor = 10 ** digits;
      const scaled = num * factor;
      const res = (scaled >= 0 ? Math.floor(scaled + 0.5 + 1e-12) : Math.ceil(scaled - 0.5 - 1e-12)) / factor;
      return digits === 0 ? Math.trunc(res) : Number(res.toFixed(digits));
    }
    if (fname === 'цел') return Math.floor(Number(args[0]));
    if (fname === 'мин') return Math.min(...args.map(Number));
    if (fname === 'макс') return Math.max(...args.map(Number));
    if (fname === 'число') return Number(bslStr(args[0]).replace(',', '.').trim());
    if (fname === 'строка') return bslStr(args[0]);
    if (fname === 'булево') return Boolean(args[0]);
    if (fname === 'значениезаполнено') {
      const v = args[0];
      if (v === null || v === undefined) return false;
      if (typeof v === 'string') return v.trim().length > 0;
      if (typeof v === 'number') return v !== 0;
      if (v instanceof BSLArray || v instanceof BSLStruct || v instanceof BSLMap || v instanceof BSLValueTable) return v.count() > 0;
      return Boolean(v);
    }
    if (fname === 'прочитатьjson') return fromPlain(JSON.parse(bslStr(args[0])));
    if (fname === 'записатьjson') return JSON.stringify(toPlain(args[0]));
    if (fname === 'описаниеошибки') return this.lastError;
    throw new BSLError(`Неизвестная функция или процедура '${fname}'`);
  }
}

export function runBslBrowser(code: string): BslRunResult {
  const rt = new BSLRuntime();
  try {
    rt.run(code);
    return { ok: true, stdout: rt.stdout.join('\n'), error: '', steps: rt.steps, stats: rt.stats };
  } catch (err) {
    return {
      ok: false,
      stdout: rt.stdout.join('\n'),
      error: err instanceof Error ? err.message : String(err),
      steps: rt.steps,
      stats: rt.stats,
    };
  }
}

export function checkBslDrillBrowser(
  code: string,
  testCode: string,
  expectedStdout?: string,
  requireMapOrIndex = false
): BslCheckResult {
  const full = testCode.trim() ? `${code.trimEnd()}\n\n// --- Автотест 1С ---\n${testCode.trim()}` : code;
  const res = runBslBrowser(full);
  if (!res.ok) {
    return { ...res, passed: false, message: `Ошибка выполнения или проверки: ${res.error}` };
  }
  if (requireMapOrIndex && res.stats.mapsCreated === 0 && res.stats.tableIndexesAdded === 0) {
    return {
      ...res,
      passed: false,
      message: 'Логика работает, но для O(1)-сложности используй `Новый Соответствие` или `ТаблицаЗначений.Индексы.Добавить(...)`!',
    };
  }
  if (expectedStdout !== undefined) {
    const actual = res.stdout.trim().split('\n').map((l) => l.trimEnd()).join('\n');
    const expected = expectedStdout.trim().split('\n').map((l) => l.trimEnd()).join('\n');
    if (actual !== expected) {
      return {
        ...res,
        passed: false,
        message: `Вывод не совпадает.\nОжидалось:\n${expected}\n\nПолучено:\n${actual || '<пусто>'}`,
      };
    }
  }
  return {
    ...res,
    passed: true,
    message: `Отлично! Все проверки BSL пройдены (выполнено операций: ${res.steps}).`,
  };
}
