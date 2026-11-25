import type { AttendanceRules } from '../shared/ports/attendance-rules.js';
import { classifyOtDay, explanationDeadline, isWorkingDay } from './calendar.js';
import { monthlyDeduction } from './deduction.js';
import { computeDay, describeDay } from './evaluate-day.js';
import { isGraceEligible } from './grace.js';
import { logworkStatusOf } from './logwork.js';
import { shiftLateMinutes } from './shift.js';

/** Quy tắc tính công (design mục 7), toàn hàm thuần. */
export const attendanceRules = {
  computeDay,
  describeDay,
  monthlyDeduction,
  explanationDeadline,
  isGraceEligible,
  isWorkingDay,
  classifyOtDay,
  shiftLateMinutes,
  logworkStatusOf,
} satisfies AttendanceRules;
