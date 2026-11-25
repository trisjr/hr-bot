import ExcelJS from 'exceljs';
import { expect, test } from 'vitest';

// Kiểm API của đúng bản exceljs đã cài (4.4.0), để `workbook.ts` không dựa vào trí nhớ:
// - `import ExcelJS from 'exceljs'` chạy được ở ESM (exceljs là CommonJS).
// - `writeBuffer` trả về Buffer của Node (kiểu khai báo là `ArrayBuffer`), nên cần đổi sang `Uint8Array`.
// - `xlsx.load` nhận Buffer; truyền `Uint8Array` thì phải đổi sang Buffer.
test('exceljs: ghi rồi đọc lại tên sheet, giá trị ô, màu nền và định dạng số', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Tong_Hop_Cong');
  sheet.getCell('A1').value = 'Chờ';
  sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
  sheet.getCell('B1').value = 18.5;
  sheet.getCell('B1').numFmt = '0.0';
  sheet.getCell('C1').value = '—';

  const written = await workbook.xlsx.writeBuffer();
  expect(Buffer.isBuffer(written)).toBe(true);
  const bytes = new Uint8Array(written);

  const reread = new ExcelJS.Workbook();
  await reread.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
  expect(reread.worksheets.map((w) => w.name)).toEqual(['Tong_Hop_Cong']);
  const cell = reread.getWorksheet('Tong_Hop_Cong')!.getCell('A1');
  expect(cell.value).toBe('Chờ');
  expect(cell.fill).toMatchObject({ type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } });
  const number = reread.getWorksheet('Tong_Hop_Cong')!.getCell('B1');
  expect(number.value).toBe(18.5);
  expect(number.numFmt).toBe('0.0');
  expect(reread.getWorksheet('Tong_Hop_Cong')!.getCell('C1').value).toBe('—');
});
