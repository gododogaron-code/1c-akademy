import { CodeLang } from '../types';

export interface HighlightToken {
  text: string;
  cls: string;
}

const BSL_KEYWORDS = new Set([
  'функция', 'конецфункции', 'процедура', 'конецпроцедуры', 'если', 'тогда',
  'иначеесли', 'иначе', 'конецесли', 'для', 'каждого', 'из', 'по', 'цикл',
  'конеццикла', 'пока', 'возврат', 'прервать', 'продолжить', 'перем', 'новый',
  'попытка', 'исключение', 'конецпопытки', 'вызватьисключение', 'экспорт',
  'знач', 'и', 'или', 'не', 'асинх', 'ждать',
]);

const BSL_LITERALS = new Set(['истина', 'ложь', 'неопределено', 'null']);

const BSL_BUILTINS = new Set([
  'массив', 'структура', 'соответствие', 'таблицазначений', 'списокзначений',
  'запрос', 'блокировкаданных', 'httpсервисответ', 'httpсоединение', 'httpзапрос',
  'чтениеjson', 'записьjson', 'прочитатьjson', 'записатьjson', 'сообщить',
  'стршаблон', 'стрдлина', 'сокрлп', 'лев', 'прав', 'сред', 'нрег', 'врег',
  'стрнайти', 'стрзаменить', 'стрразделить', 'стрсоединить', 'пустаястрока',
  'окр', 'цел', 'мин', 'макс', 'число', 'строка', 'булево', 'значениезаполнено',
  'описаниеошибки', 'общегоназначения', 'длительныеоперации', 'фоновыезадания',
]);

const QUERY_KEYWORDS = new Set([
  'выбрать', 'различные', 'первые', 'разрешенные', 'поместить', 'из', 'как',
  'левое', 'правое', 'полное', 'внутреннее', 'внешнее', 'соединение', 'по',
  'где', 'сгруппировать', 'имеющие', 'упорядочить', 'возр', 'убыв',
  'индексировать', 'уничтожить', 'объединить', 'все', 'выбор', 'когда',
  'тогда', 'иначе', 'конец', 'и', 'или', 'не', 'между', 'в', 'подобно',
  'есть', 'итоги', 'автоупорядочивание', 'для', 'изменения',
]);

const QUERY_FUNCS = new Set([
  'естьnull', 'сумма', 'количество', 'максимум', 'минимум', 'среднее',
  'окр', 'подстрока', 'стрдлина', 'выразить', 'началопериода', 'конецпериода',
  'остатки', 'обороты', 'срезпоследних', 'срезпервых',
]);

export function tokenize1C(code: string, lang: CodeLang = 'bsl'): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];

    // Комментарии // ...
    if (ch === '/' && i + 1 < n && code[i + 1] === '/') {
      const start = i;
      while (i < n && code[i] !== '\n') i++;
      tokens.push({ text: code.slice(start, i), cls: 'tok-comment' });
      continue;
    }

    // Директивы компиляции &НаСервере / параметры запроса &ДатаСреза
    if (ch === '&' || ch === '#') {
      const start = i;
      i++;
      while (i < n && /[А-Яа-яЁёA-Za-z0-9_]/.test(code[i])) i++;
      tokens.push({
        text: code.slice(start, i),
        cls: lang === 'query' ? 'tok-param' : 'tok-directive',
      });
      continue;
    }

    // Строки "..."
    if (ch === '"') {
      const start = i;
      i++;
      while (i < n) {
        if (code[i] === '"') {
          if (i + 1 < n && code[i + 1] === '"') {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (code[i] === '\n') break;
        i++;
      }
      tokens.push({ text: code.slice(start, i), cls: 'tok-string' });
      continue;
    }

    // Числа
    if (/\d/.test(ch)) {
      const start = i;
      while (i < n && /[\d.]/.test(code[i])) i++;
      tokens.push({ text: code.slice(start, i), cls: 'tok-number' });
      continue;
    }

    // Идентификаторы / ключевые слова
    if (/[А-Яа-яЁёA-Za-z_]/.test(ch)) {
      const start = i;
      while (i < n && /[А-Яа-яЁёA-Za-z0-9_]/.test(code[i])) i++;
      const word = code.slice(start, i);
      const low = word.toLowerCase();
      let cls = '';
      if (lang === 'query') {
        if (QUERY_KEYWORDS.has(low)) cls = 'tok-keyword';
        else if (QUERY_FUNCS.has(low)) cls = 'tok-builtin';
        else if (BSL_LITERALS.has(low)) cls = 'tok-literal';
      } else if (lang === 'bsl') {
        if (BSL_KEYWORDS.has(low)) cls = 'tok-keyword';
        else if (BSL_LITERALS.has(low)) cls = 'tok-literal';
        else if (BSL_BUILTINS.has(low)) cls = 'tok-builtin';
      } else if (lang === 'json') {
        if (low === 'true' || low === 'false' || low === 'null') cls = 'tok-literal';
      }
      tokens.push({ text: word, cls });
      continue;
    }

    // Остальные символы
    tokens.push({ text: ch, cls: '' });
    i++;
  }

  return tokens;
}
