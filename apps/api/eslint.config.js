import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const realTimeBan = [
  'error',
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'Lấy giờ hiện tại qua Clock hoặc tham số now, không dùng new Date().',
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: 'Lấy giờ hiện tại qua Clock hoặc tham số now, không dùng Date.now().',
  },
];

const openStatusBan = {
  selector: "BinaryExpression[operator=/^[!=]==$/] > Literal[value='Chờ duyệt']",
  message: "Đơn còn mở gồm cả 'Tạm hoãn': dùng isOpenRequest thay vì so với 'Chờ duyệt'.",
};

export default tseslint.config(
  { ignores: ['node_modules', 'dist', '.spike'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['**/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/shared/clock.ts', 'src/shared/model/request.ts'],
    rules: { 'no-restricted-syntax': [...realTimeBan, openStatusBan] },
  },
  {
    files: ['src/shared/model/request.ts'],
    rules: { 'no-restricted-syntax': realTimeBan },
  },
);
