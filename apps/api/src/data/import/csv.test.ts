import { expect, test } from 'vitest';
import { parseCsv } from './csv.js';

const BOM = String.fromCharCode(0xfeff);

test('ô có dấu phẩy nằm trong nháy kép', () => {
  expect(parseCsv('a,b\n"x, y",z\n')).toEqual([
    ['a', 'b'],
    ['x, y', 'z'],
  ]);
});

test('"" trong ô có nháy là một dấu nháy', () => {
  expect(parseCsv('a\n"Nguyễn ""Tí"""\n')).toEqual([['a'], ['Nguyễn "Tí"']]);
});

test('ô có xuống dòng', () => {
  expect(parseCsv('a,b\n"dòng 1\ndòng 2",z')).toEqual([
    ['a', 'b'],
    ['dòng 1\ndòng 2', 'z'],
  ]);
});

test('bỏ BOM đầu file', () => {
  expect(parseCsv(`${BOM}PersonnelID,FullName\nTNM001,An`)).toEqual([
    ['PersonnelID', 'FullName'],
    ['TNM001', 'An'],
  ]);
});

test('CRLF', () => {
  expect(parseCsv('a,b\r\n1,2\r\n"x\r\ny",3\r\n')).toEqual([
    ['a', 'b'],
    ['1', '2'],
    ['x\r\ny', '3'],
  ]);
});

test('bỏ dòng trống cuối, giữ ô trống', () => {
  expect(parseCsv('a,b\n1,\n\n\r\n')).toEqual([
    ['a', 'b'],
    ['1', ''],
  ]);
});
