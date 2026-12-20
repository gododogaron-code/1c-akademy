"""Безопасный локальный интерпретатор подмножества встроенного языка 1С:Предприятие 8.3 (BSL).

Поддерживает:
- Переменные, арифметику, сравнения (=, <>, <, <=, >, >=), логику (И, ИЛИ, НЕ), тернарный ?()
- Управляющие конструкции: Если/ИначеЕсли/Иначе/КонецЕсли, Для/По/Цикл, Для Каждого/Из/Цикл, Пока/Цикл
- Функции и процедуры (в т.ч. рекурсию), Попытка/Исключение/ВызватьИсключение
- Коллекции 1С: Массив, Структура, Соответствие, ТаблицаЗначений (вкл. Индексы.Добавить, НайтиСтроки, Свернуть, Сортировать, Итог), СписокЗначений
- Строковые, математические и JSON функции 1С (ПрочитатьJSON / ЗаписатьJSON / ЧтениеJSON / ЗаписьJSON)
- Подсчёт операций и телеметрию структур данных для проверки алгоритмической сложности O(1) vs O(N)
"""

from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass
from typing import Any


class BSLError(Exception):
    pass


class _ReturnSignal(Exception):
    def __init__(self, value: Any) -> None:
        self.value = value


class _BreakSignal(Exception):
    pass


class _ContinueSignal(Exception):
    pass


# --- Коллекции 1С ---

class BSLArray:
    def __init__(self, items: list[Any] | None = None) -> None:
        self.items: list[Any] = list(items) if items else []

    def add(self, val: Any) -> None:
        self.items.append(val)

    def count(self) -> int:
        return len(self.items)

    def find(self, val: Any) -> Any:
        for i, item in enumerate(self.items):
            if _bsl_eq(item, val):
                return i
        return None

    def insert(self, idx: int, val: Any) -> None:
        self.items.insert(int(idx), val)

    def delete(self, idx: int) -> None:
        del self.items[int(idx)]

    def clear(self) -> None:
        self.items.clear()

    def get(self, idx: int) -> Any:
        return self.items[int(idx)]

    def set(self, idx: int, val: Any) -> None:
        self.items[int(idx)] = val

    def __repr__(self) -> str:
        return f"Массив({self.items})"


class BSLKeyValue:
    def __init__(self, key: Any, value: Any) -> None:
        self.key = key
        self.value = value


class BSLStruct:
    def __init__(self, keys_csv: str | None = None, values: list[Any] | None = None) -> None:
        self._data: dict[str, tuple[str, Any]] = {}
        if keys_csv:
            keys = [k.strip() for k in keys_csv.split(",") if k.strip()]
            vals = values or []
            for idx, key in enumerate(keys):
                self._data[key.lower()] = (key, vals[idx] if idx < len(vals) else None)

    def insert(self, key: str, value: Any = None) -> None:
        self._data[str(key).lower()] = (str(key), value)

    def get_prop(self, key: str) -> Any:
        entry = self._data.get(str(key).lower())
        if entry is None:
            raise BSLError(f"Поле объекта не обнаружено ({key})")
        return entry[1]

    def set_prop(self, key: str, value: Any) -> None:
        low = str(key).lower()
        if low in self._data:
            orig_key = self._data[low][0]
            self._data[low] = (orig_key, value)
        else:
            self._data[low] = (str(key), value)

    def has_prop(self, key: str) -> tuple[bool, Any]:
        entry = self._data.get(str(key).lower())
        if entry is None:
            return False, None
        return True, entry[1]

    def delete(self, key: str) -> None:
        self._data.pop(str(key).lower(), None)

    def count(self) -> int:
        return len(self._data)

    def iter_items(self) -> list[BSLKeyValue]:
        return [BSLKeyValue(orig, val) for orig, val in self._data.values()]

    def to_python(self) -> dict[str, Any]:
        return {orig: _to_python(val) for orig, val in self._data.values()}

    def __repr__(self) -> str:
        return f"Структура({self.to_python()})"


class BSLMap:
    def __init__(self) -> None:
        self._data: dict[Any, Any] = {}

    def insert(self, key: Any, value: Any) -> None:
        self._data[key] = value

    def get(self, key: Any) -> Any:
        return self._data.get(key, None)

    def delete(self, key: Any) -> None:
        self._data.pop(key, None)

    def count(self) -> int:
        return len(self._data)

    def clear(self) -> None:
        self._data.clear()

    def iter_items(self) -> list[BSLKeyValue]:
        return [BSLKeyValue(k, v) for k, v in self._data.items()]

    def to_python(self) -> dict[str, Any]:
        return {str(k): _to_python(v) for k, v in self._data.items()}

    def __repr__(self) -> str:
        return f"Соответствие({self._data})"


class BSLTableColumns:
    def __init__(self, table: BSLValueTable) -> None:
        self.table = table

    def add(self, name: str, *_args: Any) -> None:
        col = str(name)
        if col.lower() not in [c.lower() for c in self.table.columns]:
            self.table.columns.append(col)
            for row in self.table.rows:
                row.insert(col, None)

    def count(self) -> int:
        return len(self.table.columns)


class BSLTableIndexes:
    def __init__(self, table: BSLValueTable) -> None:
        self.table = table

    def add(self, cols_csv: str) -> None:
        cols = [c.strip().lower() for c in str(cols_csv).split(",") if c.strip()]
        if cols:
            self.table.indexed_cols.add(tuple(cols))


class BSLValueTable:
    def __init__(self) -> None:
        self.columns: list[str] = []
        self.rows: list[BSLStruct] = []
        self.indexed_cols: set[tuple[str, ...]] = set()
        self.cols_proxy = BSLTableColumns(self)
        self.indexes_proxy = BSLTableIndexes(self)

    def add_row(self) -> BSLStruct:
        row = BSLStruct()
        for col in self.columns:
            row.insert(col, None)
        self.rows.append(row)
        return row

    def count(self) -> int:
        return len(self.rows)

    def clear(self) -> None:
        self.rows.clear()

    def find(self, val: Any, cols_csv: str | None = None) -> Any:
        target_cols = (
            [c.strip() for c in cols_csv.split(",") if c.strip()]
            if cols_csv
            else list(self.columns)
        )
        for row in self.rows:
            for col in target_cols:
                ok, cell = row.has_prop(col)
                if ok and _bsl_eq(cell, val):
                    return row
        return None

    def find_rows(self, filter_struct: BSLStruct) -> BSLArray:
        found = BSLArray()
        criteria = filter_struct.iter_items()
        for row in self.rows:
            matched = True
            for kv in criteria:
                ok, cell = row.has_prop(kv.key)
                if not ok or not _bsl_eq(cell, kv.value):
                    matched = False
                    break
            if matched:
                found.add(row)
        return found

    def total(self, col: str) -> float:
        acc = 0.0
        for row in self.rows:
            ok, val = row.has_prop(col)
            if ok and isinstance(val, (int, float)):
                acc += float(val)
        return round(acc, 6)

    def sort(self, order_csv: str) -> None:
        specs: list[tuple[str, bool]] = []
        for part in str(order_csv).split(","):
            tokens = part.strip().split()
            if not tokens:
                continue
            col = tokens[0]
            desc = len(tokens) > 1 and tokens[1].lower() in {"убыв", "desc"}
            specs.append((col, desc))
        for col, desc in reversed(specs):
            self.rows.sort(
                key=lambda r: (
                    r.has_prop(col)[1] is None,
                    r.has_prop(col)[1] if r.has_prop(col)[1] is not None else "",
                ),
                reverse=desc,
            )

    def group_by(self, group_csv: str, sum_csv: str = "") -> None:
        g_cols = [c.strip() for c in str(group_csv).split(",") if c.strip()]
        s_cols = [c.strip() for c in str(sum_csv).split(",") if c.strip()]
        grouped: dict[tuple[Any, ...], BSLStruct] = {}
        for row in self.rows:
            key = tuple(row.has_prop(c)[1] for c in g_cols)
            if key not in grouped:
                new_row = BSLStruct()
                for c in g_cols:
                    new_row.insert(c, row.has_prop(c)[1])
                for c in s_cols:
                    v = row.has_prop(c)[1]
                    new_row.insert(c, float(v) if isinstance(v, (int, float)) else 0.0)
                grouped[key] = new_row
            else:
                acc_row = grouped[key]
                for c in s_cols:
                    v = row.has_prop(c)[1]
                    cur = acc_row.has_prop(c)[1] or 0.0
                    acc_row.set_prop(c, round(cur + (float(v) if isinstance(v, (int, float)) else 0.0), 6))
        self.columns = g_cols + s_cols
        self.rows = list(grouped.values())


def _to_python(val: Any) -> Any:
    if isinstance(val, BSLArray):
        return [_to_python(x) for x in val.items]
    if isinstance(val, BSLStruct):
        return val.to_python()
    if isinstance(val, BSLMap):
        return val.to_python()
    return val


def _from_python(val: Any) -> Any:
    if isinstance(val, list):
        return BSLArray([_from_python(x) for x in val])
    if isinstance(val, dict):
        st = BSLStruct()
        for k, v in val.items():
            st.insert(str(k), _from_python(v))
        return st
    return val


def _bsl_eq(a: Any, b: Any) -> bool:
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(float(a) - float(b)) < 1e-9
    return a == b


def _bsl_str(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, bool):
        return "Да" if val else "Нет"
    if isinstance(val, float) and val.is_integer():
        return str(int(val))
    return str(val)


# --- Токенизатор BSL ---

@dataclass
class Token:
    kind: str
    value: str
    line: int


KEYWORDS = {
    "если": "IF",
    "тогда": "THEN",
    "иначеесли": "ELSIF",
    "иначе": "ELSE",
    "конецесли": "ENDIF",
    "для": "FOR",
    "каждого": "EACH",
    "из": "IN",
    "по": "TO",
    "цикл": "DO",
    "конеццикла": "ENDDO",
    "пока": "WHILE",
    "функция": "FUNC",
    "конецфункции": "ENDFUNC",
    "процедура": "PROC",
    "конецпроцедуры": "ENDPROC",
    "возврат": "RETURN",
    "прервать": "BREAK",
    "продолжить": "CONTINUE",
    "перем": "VAR",
    "новый": "NEW",
    "попытка": "TRY",
    "исключение": "EXCEPT",
    "конецпопытки": "ENDTRY",
    "вызватьисключение": "RAISE",
    "и": "AND",
    "или": "OR",
    "не": "NOT",
    "истина": "TRUE",
    "ложь": "FALSE",
    "неопределено": "UNDEF",
    "null": "UNDEF",
    "экспорт": "EXPORT",
    "знач": "VAL",
}


def tokenize_bsl(source: str) -> list[Token]:
    tokens: list[Token] = []
    i = 0
    line = 1
    n = len(source)

    while i < n:
        ch = source[i]
        if ch in " \t\r":
            i += 1
            continue
        if ch == "\n":
            line += 1
            i += 1
            continue
        # Комментарий //
        if ch == "/" and i + 1 < n and source[i + 1] == "/":
            while i < n and source[i] != "\n":
                i += 1
            continue
        # Директивы компиляции (&НаСервере и т.д.) и препроцессор (#Если)
        if ch in "&" or (ch == "#" and (i == 0 or source[i - 1] == "\n")):
            while i < n and source[i] != "\n":
                i += 1
            continue
        # Строки "..." (с поддержкой многострочных строк 1С через |)
        if ch == '"':
            i += 1
            buf: list[str] = []
            while i < n:
                if source[i] == '"':
                    if i + 1 < n and source[i + 1] == '"':
                        buf.append('"')
                        i += 2
                        continue
                    i += 1
                    break
                if source[i] == "\n":
                    line += 1
                    buf.append("\n")
                    i += 1
                    while i < n and source[i] in " \t\r":
                        i += 1
                    if i < n and source[i] == "|":
                        i += 1
                    continue
                buf.append(source[i])
                i += 1
            tokens.append(Token("STRING", "".join(buf), line))
            continue
        # Числа
        if ch.isdigit():
            start = i
            has_dot = False
            while i < n and (source[i].isdigit() or (source[i] == "." and not has_dot)):
                if source[i] == ".":
                    has_dot = True
                i += 1
            tokens.append(Token("NUMBER", source[start:i], line))
            continue
        # Идентификаторы / ключевые слова
        if ch.isalpha() or ch == "_":
            start = i
            while i < n and (source[i].isalnum() or source[i] == "_"):
                i += 1
            word = source[start:i]
            kw = KEYWORDS.get(word.lower())
            tokens.append(Token(kw if kw else "IDENT", word, line))
            continue
        # Двухсимвольные операторы
        two = source[i : i + 2]
        if two in {"<>", "<=", ">="}:
            tokens.append(Token("OP", two, line))
            i += 2
            continue
        # Односимвольные
        single_map = {
            "(": "LPAREN",
            ")": "RPAREN",
            "[": "LBRACKET",
            "]": "RBRACKET",
            ",": "COMMA",
            ".": "DOT",
            ";": "SEMI",
            "?": "QMARK",
            "=": "EQ",
            "+": "OP",
            "-": "OP",
            "*": "OP",
            "/": "OP",
            "%": "OP",
            "<": "OP",
            ">": "OP",
        }
        if ch in single_map:
            tokens.append(Token(single_map[ch], ch, line))
            i += 1
            continue
        raise BSLError(f"Неизвестный символ '{ch}' в строке {line}")

    tokens.append(Token("EOF", "", line))
    return tokens


# --- Парсер AST ---

class Parser:
    def __init__(self, tokens: list[Token]) -> None:
        self.tokens = tokens
        self.pos = 0

    def cur(self) -> Token:
        return self.tokens[self.pos]

    def peek(self, offset: int = 1) -> Token:
        idx = min(self.pos + offset, len(self.tokens) - 1)
        return self.tokens[idx]

    def eat(self, kind: str | None = None) -> Token:
        tok = self.cur()
        if kind and tok.kind != kind:
            raise BSLError(f"Строка {tok.line}: ожидалось {kind}, получено '{tok.value}'")
        self.pos += 1
        return tok

    def match(self, kind: str) -> bool:
        if self.cur().kind == kind:
            self.pos += 1
            return True
        return False

    def parse_program(self) -> list[dict[str, Any]]:
        stmts: list[dict[str, Any]] = []
        while self.cur().kind != "EOF":
            while self.match("SEMI"):
                pass
            if self.cur().kind == "EOF":
                break
            stmts.append(self.parse_stmt())
            while self.match("SEMI"):
                pass
        return stmts

    def parse_block(self, stop_kinds: set[str]) -> list[dict[str, Any]]:
        stmts: list[dict[str, Any]] = []
        while self.cur().kind not in stop_kinds and self.cur().kind != "EOF":
            while self.match("SEMI"):
                pass
            if self.cur().kind in stop_kinds or self.cur().kind == "EOF":
                break
            stmts.append(self.parse_stmt())
            while self.match("SEMI"):
                pass
        return stmts

    def parse_stmt(self) -> dict[str, Any]:
        tok = self.cur()
        if tok.kind == "VAR":
            self.eat("VAR")
            names = [self.eat("IDENT").value]
            while self.match("COMMA"):
                names.append(self.eat("IDENT").value)
            self.match("EXPORT")
            return {"type": "var", "names": names}
        if tok.kind in {"FUNC", "PROC"}:
            is_func = tok.kind == "FUNC"
            self.eat()
            name = self.eat("IDENT").value
            self.eat("LPAREN")
            params: list[tuple[str, Any]] = []
            if self.cur().kind != "RPAREN":
                while True:
                    self.match("VAL")
                    pname = self.eat("IDENT").value
                    default_expr = None
                    if self.match("EQ"):
                        default_expr = self.parse_expr()
                    params.append((pname, default_expr))
                    if not self.match("COMMA"):
                        break
            self.eat("RPAREN")
            self.match("EXPORT")
            end_kind = "ENDFUNC" if is_func else "ENDPROC"
            body = self.parse_block({end_kind})
            self.eat(end_kind)
            return {"type": "def", "name": name, "params": params, "body": body, "is_func": is_func}
        if tok.kind == "IF":
            self.eat("IF")
            cond = self.parse_expr()
            self.eat("THEN")
            then_body = self.parse_block({"ELSIF", "ELSE", "ENDIF"})
            branches = [(cond, then_body)]
            while self.match("ELSIF"):
                c = self.parse_expr()
                self.eat("THEN")
                b = self.parse_block({"ELSIF", "ELSE", "ENDIF"})
                branches.append((c, b))
            else_body: list[dict[str, Any]] = []
            if self.match("ELSE"):
                else_body = self.parse_block({"ENDIF"})
            self.eat("ENDIF")
            return {"type": "if", "branches": branches, "else": else_body}
        if tok.kind == "FOR":
            self.eat("FOR")
            if self.match("EACH"):
                var_name = self.eat("IDENT").value
                self.eat("IN")
                iterable = self.parse_expr()
                self.eat("DO")
                body = self.parse_block({"ENDDO"})
                self.eat("ENDDO")
                return {"type": "foreach", "var": var_name, "iterable": iterable, "body": body}
            var_name = self.eat("IDENT").value
            self.eat("EQ")
            start = self.parse_expr()
            self.eat("TO")
            end = self.parse_expr()
            self.eat("DO")
            body = self.parse_block({"ENDDO"})
            self.eat("ENDDO")
            return {"type": "for", "var": var_name, "start": start, "end": end, "body": body}
        if tok.kind == "WHILE":
            self.eat("WHILE")
            cond = self.parse_expr()
            self.eat("DO")
            body = self.parse_block({"ENDDO"})
            self.eat("ENDDO")
            return {"type": "while", "cond": cond, "body": body}
        if tok.kind == "RETURN":
            self.eat("RETURN")
            if self.cur().kind in {"SEMI", "ENDIF", "ENDDO", "ENDFUNC", "ENDPROC", "ELSE", "ELSIF", "EXCEPT", "ENDTRY", "EOF"}:
                return {"type": "return", "value": None}
            return {"type": "return", "value": self.parse_expr()}
        if tok.kind == "BREAK":
            self.eat("BREAK")
            return {"type": "break"}
        if tok.kind == "CONTINUE":
            self.eat("CONTINUE")
            return {"type": "continue"}
        if tok.kind == "TRY":
            self.eat("TRY")
            try_body = self.parse_block({"EXCEPT"})
            self.eat("EXCEPT")
            exc_body = self.parse_block({"ENDTRY"})
            self.eat("ENDTRY")
            return {"type": "try", "try": try_body, "except": exc_body}
        if tok.kind == "RAISE":
            self.eat("RAISE")
            msg = self.parse_expr() if self.cur().kind not in {"SEMI", "EOF"} else {"type": "lit", "value": "Исключение"}
            return {"type": "raise", "msg": msg}

        expr = self.parse_postfix()
        if self.match("EQ"):
            val = self.parse_expr()
            return {"type": "assign", "target": expr, "value": val}
        return {"type": "expr_stmt", "expr": expr}

    def parse_expr(self) -> dict[str, Any]:
        return self.parse_or()

    def parse_or(self) -> dict[str, Any]:
        left = self.parse_and()
        while self.match("OR"):
            right = self.parse_and()
            left = {"type": "bin", "op": "OR", "left": left, "right": right}
        return left

    def parse_and(self) -> dict[str, Any]:
        left = self.parse_not()
        while self.match("AND"):
            right = self.parse_not()
            left = {"type": "bin", "op": "AND", "left": left, "right": right}
        return left

    def parse_not(self) -> dict[str, Any]:
        if self.match("NOT"):
            return {"type": "unary", "op": "NOT", "expr": self.parse_not()}
        return self.parse_cmp()

    def parse_cmp(self) -> dict[str, Any]:
        left = self.parse_add()
        while self.cur().kind == "EQ" or (self.cur().kind == "OP" and self.cur().value in {"<>", "<", "<=", ">", ">="}):
            op = self.eat().value
            right = self.parse_add()
            left = {"type": "bin", "op": op, "left": left, "right": right}
        return left

    def parse_add(self) -> dict[str, Any]:
        left = self.parse_mul()
        while self.cur().kind == "OP" and self.cur().value in {"+", "-"}:
            op = self.eat().value
            right = self.parse_mul()
            left = {"type": "bin", "op": op, "left": left, "right": right}
        return left

    def parse_mul(self) -> dict[str, Any]:
        left = self.parse_unary()
        while self.cur().kind == "OP" and self.cur().value in {"*", "/", "%"}:
            op = self.eat().value
            right = self.parse_unary()
            left = {"type": "bin", "op": op, "left": left, "right": right}
        return left

    def parse_unary(self) -> dict[str, Any]:
        if self.cur().kind == "OP" and self.cur().value in {"-", "+"}:
            op = self.eat().value
            return {"type": "unary", "op": op, "expr": self.parse_unary()}
        return self.parse_postfix()

    def parse_postfix(self) -> dict[str, Any]:
        node = self.parse_primary()
        while True:
            if self.match("DOT"):
                prop = self.eat().value
                if self.match("LPAREN"):
                    args = self._parse_args()
                    node = {"type": "method", "obj": node, "name": prop, "args": args}
                else:
                    node = {"type": "attr", "obj": node, "name": prop}
            elif self.match("LBRACKET"):
                idx = self.parse_expr()
                self.eat("RBRACKET")
                node = {"type": "index", "obj": node, "index": idx}
            elif self.match("LPAREN"):
                args = self._parse_args()
                node = {"type": "call", "callee": node, "args": args}
            else:
                break
        return node

    def _parse_args(self) -> list[dict[str, Any]]:
        args: list[dict[str, Any]] = []
        if self.cur().kind != "RPAREN":
            while True:
                if self.cur().kind == "COMMA":
                    args.append({"type": "lit", "value": None})
                else:
                    args.append(self.parse_expr())
                if not self.match("COMMA"):
                    break
        self.eat("RPAREN")
        return args

    def parse_primary(self) -> dict[str, Any]:
        tok = self.cur()
        if tok.kind == "NUMBER":
            self.eat()
            val = float(tok.value) if "." in tok.value else int(tok.value)
            return {"type": "lit", "value": val}
        if tok.kind == "STRING":
            self.eat()
            return {"type": "lit", "value": tok.value}
        if tok.kind == "TRUE":
            self.eat()
            return {"type": "lit", "value": True}
        if tok.kind == "FALSE":
            self.eat()
            return {"type": "lit", "value": False}
        if tok.kind == "UNDEF":
            self.eat()
            return {"type": "lit", "value": None}
        if tok.kind == "QMARK":
            self.eat("QMARK")
            self.eat("LPAREN")
            c = self.parse_expr()
            self.eat("COMMA")
            t = self.parse_expr()
            self.eat("COMMA")
            f = self.parse_expr()
            self.eat("RPAREN")
            return {"type": "ternary", "cond": c, "true": t, "false": f}
        if tok.kind == "NEW":
            self.eat("NEW")
            type_name = self.eat("IDENT").value
            args: list[dict[str, Any]] = []
            if self.match("LPAREN"):
                args = self._parse_args()
            return {"type": "new", "class": type_name, "args": args}
        if tok.kind == "IDENT":
            self.eat()
            return {"type": "ident", "name": tok.value}
        if tok.kind == "LPAREN":
            self.eat("LPAREN")
            expr = self.parse_expr()
            self.eat("RPAREN")
            return expr
        raise BSLError(f"Строка {tok.line}: неожиданный токен '{tok.value}'")


# --- Исполнитель BSL ---

class BSLRuntime:
    MAX_STEPS = 80_000

    def __init__(self) -> None:
        self.stdout: list[str] = []
        self.globals: dict[str, Any] = {}
        self.funcs: dict[str, dict[str, Any]] = {}
        self.steps = 0
        self.last_error = ""
        self.stats: dict[str, int] = {
            "mapsCreated": 0,
            "tablesCreated": 0,
            "tableIndexesAdded": 0,
            "arraysCreated": 0,
        }

    def tick(self) -> None:
        self.steps += 1
        if self.steps > self.MAX_STEPS:
            raise BSLError("Превышен лимит шагов выполнения (возможен бесконечный цикл).")

    def run(self, code: str) -> None:
        tokens = tokenize_bsl(code)
        ast = Parser(tokens).parse_program()
        # Первый проход — регистрация всех функций и процедур (как в 1С!)
        for stmt in ast:
            if stmt["type"] == "def":
                self.funcs[stmt["name"].lower()] = stmt
        # Второй проход — выполнение основного кода
        for stmt in ast:
            if stmt["type"] != "def":
                self.exec_stmt(stmt, self.globals)

    def exec_block(self, stmts: list[dict[str, Any]], env: dict[str, Any]) -> None:
        for stmt in stmts:
            self.exec_stmt(stmt, env)

    def exec_stmt(self, stmt: dict[str, Any], env: dict[str, Any]) -> None:
        self.tick()
        kind = stmt["type"]

        if kind == "var":
            for n in stmt["names"]:
                env.setdefault(n.lower(), None)
        elif kind == "assign":
            val = self.eval_expr(stmt["value"], env)
            target = stmt["target"]
            if target["type"] == "ident":
                env[target["name"].lower()] = val
            elif target["type"] == "attr":
                obj = self.eval_expr(target["obj"], env)
                if isinstance(obj, BSLStruct):
                    obj.set_prop(target["name"], val)
                else:
                    raise BSLError(f"Нельзя присвоить свойство '{target['name']}'")
            elif target["type"] == "index":
                obj = self.eval_expr(target["obj"], env)
                idx = self.eval_expr(target["index"], env)
                if isinstance(obj, BSLArray):
                    obj.set(int(idx), val)
                elif isinstance(obj, BSLMap):
                    obj.insert(idx, val)
                else:
                    raise BSLError("Объект не поддерживает индексацию")
            else:
                raise BSLError("Некорректная цель присваивания")
        elif kind == "expr_stmt":
            self.eval_expr(stmt["expr"], env)
        elif kind == "if":
            for cond, body in stmt["branches"]:
                if bool(self.eval_expr(cond, env)):
                    self.exec_block(body, env)
                    return
            self.exec_block(stmt["else"], env)
        elif kind == "for":
            start = int(self.eval_expr(stmt["start"], env))
            end = int(self.eval_expr(stmt["end"], env))
            vname = stmt["var"].lower()
            for cur in range(start, end + 1):
                env[vname] = cur
                try:
                    self.exec_block(stmt["body"], env)
                except _BreakSignal:
                    break
                except _ContinueSignal:
                    continue
        elif kind == "foreach":
            iterable = self.eval_expr(stmt["iterable"], env)
            vname = stmt["var"].lower()
            if isinstance(iterable, BSLArray):
                seq = iterable.items
            elif isinstance(iterable, BSLValueTable):
                seq = iterable.rows
            elif isinstance(iterable, (BSLStruct, BSLMap)):
                seq = iterable.iter_items()
            else:
                raise BSLError("Для Каждого поддерживает Массив, ТаблицаЗначений, Структура, Соответствие")
            for item in seq:
                env[vname] = item
                try:
                    self.exec_block(stmt["body"], env)
                except _BreakSignal:
                    break
                except _ContinueSignal:
                    continue
        elif kind == "while":
            while bool(self.eval_expr(stmt["cond"], env)):
                self.tick()
                try:
                    self.exec_block(stmt["body"], env)
                except _BreakSignal:
                    break
                except _ContinueSignal:
                    continue
        elif kind == "return":
            val = self.eval_expr(stmt["value"], env) if stmt["value"] is not None else None
            raise _ReturnSignal(val)
        elif kind == "break":
            raise _BreakSignal()
        elif kind == "continue":
            raise _ContinueSignal()
        elif kind == "try":
            try:
                self.exec_block(stmt["try"], env)
            except (_ReturnSignal, _BreakSignal, _ContinueSignal):
                raise
            except Exception as exc:  # noqa: BLE001
                self.last_error = str(exc)
                self.exec_block(stmt["except"], env)
        elif kind == "raise":
            msg = _bsl_str(self.eval_expr(stmt["msg"], env))
            raise BSLError(msg)

    def eval_expr(self, node: dict[str, Any], env: dict[str, Any]) -> Any:
        self.tick()
        kind = node["type"]

        if kind == "lit":
            return node["value"]
        if kind == "ident":
            low = node["name"].lower()
            if low in env:
                return env[low]
            if low in self.globals:
                return self.globals[low]
            return None
        if kind == "unary":
            v = self.eval_expr(node["expr"], env)
            op = node["op"]
            if op == "-":
                return -v
            if op == "+":
                return +v
            if op == "NOT":
                return not bool(v)
        if kind == "ternary":
            return (
                self.eval_expr(node["true"], env)
                if bool(self.eval_expr(node["cond"], env))
                else self.eval_expr(node["false"], env)
            )
        if kind == "bin":
            op = node["op"]
            if op == "AND":
                return bool(self.eval_expr(node["left"], env)) and bool(self.eval_expr(node["right"], env))
            if op == "OR":
                return bool(self.eval_expr(node["left"], env)) or bool(self.eval_expr(node["right"], env))
            left = self.eval_expr(node["left"], env)
            right = self.eval_expr(node["right"], env)
            if op == "+":
                if isinstance(left, str) or isinstance(right, str):
                    return _bsl_str(left) + _bsl_str(right)
                return left + right
            if op == "-":
                return left - right
            if op == "*":
                return left * right
            if op == "/":
                if right == 0:
                    raise BSLError("Деление на ноль")
                return left / right
            if op == "%":
                return left % right
            if op == "=":
                return _bsl_eq(left, right)
            if op == "<>":
                return not _bsl_eq(left, right)
            if op == "<":
                return left < right
            if op == "<=":
                return left <= right
            if op == ">":
                return left > right
            if op == ">=":
                return left >= right
        if kind == "new":
            cls_low = node["class"].lower()
            args = [self.eval_expr(a, env) for a in node["args"]]
            if cls_low == "массив":
                self.stats["arraysCreated"] += 1
                if args and isinstance(args[0], int):
                    return BSLArray([None] * args[0])
                return BSLArray()
            if cls_low == "структура":
                if not args:
                    return BSLStruct()
                return BSLStruct(str(args[0]), args[1:])
            if cls_low == "соответствие":
                self.stats["mapsCreated"] += 1
                return BSLMap()
            if cls_low == "таблицазначений":
                self.stats["tablesCreated"] += 1
                return BSLValueTable()
            raise BSLError(f"Конструктор 'Новый {node['class']}' не поддерживается в песочнице")
        if kind == "attr":
            obj = self.eval_expr(node["obj"], env)
            prop = node["name"]
            low = prop.lower()
            if isinstance(obj, BSLKeyValue):
                if low == "ключ":
                    return obj.key
                if low == "значение":
                    return obj.value
            if isinstance(obj, BSLStruct):
                return obj.get_prop(prop)
            if isinstance(obj, BSLValueTable):
                if low == "колонки":
                    return obj.cols_proxy
                if low == "индексы":
                    return obj.indexes_proxy
            raise BSLError(f"Свойство '{prop}' не найдено")
        if kind == "index":
            obj = self.eval_expr(node["obj"], env)
            idx = self.eval_expr(node["index"], env)
            if isinstance(obj, BSLArray):
                return obj.get(int(idx))
            if isinstance(obj, BSLMap):
                return obj.get(idx)
            if isinstance(obj, BSLValueTable):
                return obj.rows[int(idx)]
            if isinstance(obj, BSLStruct):
                return obj.get_prop(str(idx))
            raise BSLError("Объект не поддерживает обращение по индексу")
        if kind == "method":
            obj = self.eval_expr(node["obj"], env)
            mname = node["name"].lower()
            # Особая обработка Структура.Свойство(Ключ, ВыходноеЗначение)
            if isinstance(obj, BSLStruct) and mname == "свойство":
                key = str(self.eval_expr(node["args"][0], env))
                ok, val = obj.has_prop(key)
                if len(node["args"]) >= 2 and node["args"][1]["type"] == "ident":
                    env[node["args"][1]["name"].lower()] = val
                return ok
            args = [self.eval_expr(a, env) for a in node["args"]]
            return self._call_method(obj, mname, args)
        if kind == "call":
            if node["callee"]["type"] != "ident":
                raise BSLError("Некорректный вызов функции")
            fname = node["callee"]["name"].lower()
            args = [self.eval_expr(a, env) for a in node["args"]]
            return self._call_global_or_user(fname, args)

        raise BSLError(f"Неизвестный узел выражения: {kind}")

    def _call_method(self, obj: Any, mname: str, args: list[Any]) -> Any:
        if isinstance(obj, BSLArray):
            if mname == "добавить":
                obj.add(args[0])
                return None
            if mname == "количество":
                return obj.count()
            if mname == "найти":
                return obj.find(args[0])
            if mname == "вставить":
                obj.insert(int(args[0]), args[1])
                return None
            if mname == "удалить":
                obj.delete(int(args[0]))
                return None
            if mname == "очистить":
                obj.clear()
                return None
            if mname == "получить":
                return obj.get(int(args[0]))
            if mname == "установить":
                obj.set(int(args[0]), args[1])
                return None
        if isinstance(obj, BSLStruct):
            if mname == "вставить":
                obj.insert(str(args[0]), args[1] if len(args) > 1 else None)
                return None
            if mname == "удалить":
                obj.delete(str(args[0]))
                return None
            if mname == "количество":
                return obj.count()
        if isinstance(obj, BSLMap):
            if mname == "вставить":
                obj.insert(args[0], args[1])
                return None
            if mname == "получить":
                return obj.get(args[0])
            if mname == "удалить":
                obj.delete(args[0])
                return None
            if mname == "количество":
                return obj.count()
            if mname == "очистить":
                obj.clear()
                return None
        if isinstance(obj, BSLTableColumns):
            if mname == "добавить":
                obj.add(str(args[0]))
                return None
            if mname == "количество":
                return obj.count()
        if isinstance(obj, BSLTableIndexes):
            if mname == "добавить":
                obj.add(str(args[0]))
                self.stats["tableIndexesAdded"] += 1
                return None
        if isinstance(obj, BSLValueTable):
            if mname == "добавить":
                return obj.add_row()
            if mname == "количество":
                return obj.count()
            if mname == "очистить":
                obj.clear()
                return None
            if mname == "найти":
                return obj.find(args[0], str(args[1]) if len(args) > 1 and args[1] else None)
            if mname == "найтистроки":
                return obj.find_rows(args[0])
            if mname == "итог":
                return obj.total(str(args[0]))
            if mname == "сортировать":
                obj.sort(str(args[0]))
                return None
            if mname == "свернуть":
                obj.group_by(str(args[0]), str(args[1]) if len(args) > 1 and args[1] else "")
                return None
        raise BSLError(f"Метод '{mname}' не найден у объекта {type(obj).__name__}")

    def _call_global_or_user(self, fname: str, args: list[Any]) -> Any:
        # Пользовательская функция / процедура
        if fname in self.funcs:
            fn = self.funcs[fname]
            local_env: dict[str, Any] = {}
            for idx, (pname, default_expr) in enumerate(fn["params"]):
                if idx < len(args):
                    local_env[pname.lower()] = args[idx]
                elif default_expr is not None:
                    local_env[pname.lower()] = self.eval_expr(default_expr, self.globals)
                else:
                    local_env[pname.lower()] = None
            try:
                self.exec_block(fn["body"], local_env)
            except _ReturnSignal as sig:
                return sig.value
            return None

        # Встроенные глобальные функции 1С
        if fname == "сообщить":
            self.stdout.append(_bsl_str(args[0]) if args else "")
            return None
        if fname == "стрдлина":
            return len(_bsl_str(args[0]))
        if fname == "сокрлп":
            return _bsl_str(args[0]).strip()
        if fname == "сокрл":
            return _bsl_str(args[0]).lstrip()
        if fname == "сокрп":
            return _bsl_str(args[0]).rstrip()
        if fname == "лев":
            return _bsl_str(args[0])[: int(args[1])]
        if fname == "прав":
            n = int(args[1])
            s = _bsl_str(args[0])
            return s[-n:] if n > 0 else ""
        if fname == "сред":
            s = _bsl_str(args[0])
            start = max(1, int(args[1])) - 1
            if len(args) >= 3 and args[2] is not None:
                return s[start : start + int(args[2])]
            return s[start:]
        if fname == "нрег":
            return _bsl_str(args[0]).lower()
        if fname == "врег":
            return _bsl_str(args[0]).upper()
        if fname == "стрнайти":
            pos = _bsl_str(args[0]).find(_bsl_str(args[1]))
            return pos + 1 if pos >= 0 else 0
        if fname == "стрзаменить":
            return _bsl_str(args[0]).replace(_bsl_str(args[1]), _bsl_str(args[2]))
        if fname == "стрразделить":
            s = _bsl_str(args[0])
            sep = _bsl_str(args[1])
            include_empty = bool(args[2]) if len(args) >= 3 and args[2] is not None else True
            parts = s.split(sep)
            if not include_empty:
                parts = [p for p in parts if p != ""]
            return BSLArray(parts)
        if fname == "стрсоединить":
            arr: BSLArray = args[0]
            sep = _bsl_str(args[1]) if len(args) >= 2 and args[1] is not None else ""
            return sep.join(_bsl_str(x) for x in arr.items)
        if fname == "стршаблон":
            tpl = _bsl_str(args[0])
            for idx, val in enumerate(args[1:], start=1):
                tpl = tpl.replace(f"%{idx}", _bsl_str(val))
            return tpl
        if fname == "пустаястрока":
            return len(_bsl_str(args[0]).strip()) == 0
        if fname == "стрначинаетсяс":
            return _bsl_str(args[0]).startswith(_bsl_str(args[1]))
        if fname == "стрзаканчиваетсяна":
            return _bsl_str(args[0]).endswith(_bsl_str(args[1]))
        if fname == "окр":
            num = float(args[0])
            digits = int(args[1]) if len(args) >= 2 and args[1] is not None else 0
            # Банковское/1С-округление half-up
            factor = 10 ** digits
            scaled = num * factor
            res = (math.floor(scaled + 0.5) if scaled >= 0 else math.ceil(scaled - 0.5)) / factor
            return int(res) if digits == 0 else round(res, digits)
        if fname == "цел":
            return int(math.floor(float(args[0])))
        if fname == "мин":
            return min(args)
        if fname == "макс":
            return max(args)
        if fname == "число":
            s = _bsl_str(args[0]).replace(",", ".").strip()
            return float(s) if "." in s else int(s)
        if fname == "строка":
            return _bsl_str(args[0])
        if fname == "булево":
            return bool(args[0])
        if fname == "значениезаполнено":
            v = args[0]
            if v is None:
                return False
            if isinstance(v, str):
                return len(v.strip()) > 0
            if isinstance(v, (int, float)):
                return v != 0
            if isinstance(v, (BSLArray, BSLStruct, BSLMap, BSLValueTable)):
                return v.count() > 0
            return bool(v)
        if fname == "прочитатьjson":
            data = json.loads(_bsl_str(args[0]))
            return _from_python(data)
        if fname == "записатьjson":
            return json.dumps(_to_python(args[0]), ensure_ascii=False)
        if fname == "описаниеошибки":
            return self.last_error

        raise BSLError(f"Неизвестная функция или процедура '{fname}'")


def run_bsl_code(code: str) -> dict[str, Any]:
    rt = BSLRuntime()
    try:
        rt.run(code)
        return {
            "ok": True,
            "stdout": "\n".join(rt.stdout),
            "error": "",
            "steps": rt.steps,
            "stats": rt.stats,
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "ok": False,
            "stdout": "\n".join(rt.stdout),
            "error": str(exc),
            "steps": rt.steps,
            "stats": rt.stats,
        }


def check_bsl_drill(
    code: str,
    test_code: str,
    expected_stdout: str | None = None,
    require_map_or_index: bool = False,
) -> dict[str, Any]:
    full = code.rstrip() + "\n\n// --- Автотест 1С ---\n" + test_code.strip() if test_code.strip() else code
    res = run_bsl_code(full)
    if not res["ok"]:
        return {
            "passed": False,
            "stdout": res["stdout"],
            "error": res["error"],
            "steps": res["steps"],
            "stats": res["stats"],
            "message": f"Ошибка выполнения или проверки: {res['error']}",
        }

    if require_map_or_index:
        st = res["stats"]
        if st.get("mapsCreated", 0) == 0 and st.get("tableIndexesAdded", 0) == 0:
            return {
                "passed": False,
                "stdout": res["stdout"],
                "error": "",
                "steps": res["steps"],
                "stats": st,
                "message": "Логика работает, но для O(1)-сложности используй `Новый Соответствие` или `ТаблицаЗначений.Индексы.Добавить(...)`!",
            }

    if expected_stdout is not None:
        actual = "\n".join(line.rstrip() for line in res["stdout"].strip().splitlines())
        expected = "\n".join(line.rstrip() for line in expected_stdout.strip().splitlines())
        if actual != expected:
            return {
                "passed": False,
                "stdout": res["stdout"],
                "error": "",
                "steps": res["steps"],
                "stats": res["stats"],
                "message": f"Вывод не совпадает.\nОжидалось:\n{expected}\n\nПолучено:\n{actual or '<пусто>'}",
            }

    return {
        "passed": True,
        "stdout": res["stdout"],
        "error": "",
        "steps": res["steps"],
        "stats": res["stats"],
        "message": f"Отлично! Все проверки BSL пройдены (выполнено операций: {res['steps']}).",
    }
