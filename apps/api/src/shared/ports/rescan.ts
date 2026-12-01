/**
 * Quét lại `HR_Leaves` và `HR_Holidays` ngay, rồi tính lại công cho người và ngày bị ảnh hưởng
 * (design mục 5). Cài bởi jobs (lead); trang xuất công trên site gọi trước khi xuất.
 */
export type RescanLeaves = () => Promise<void>;
