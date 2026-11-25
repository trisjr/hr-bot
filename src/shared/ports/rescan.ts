/**
 * Quét lại `HR_Leaves` và `HR_Holidays` ngay, rồi tính lại công cho người và ngày bị ảnh hưởng
 * (design mục 5). Cài bởi jobs (lead); `teams-bot` gọi trước khi `/xuatcong`.
 */
export type RescanLeaves = () => Promise<void>;
