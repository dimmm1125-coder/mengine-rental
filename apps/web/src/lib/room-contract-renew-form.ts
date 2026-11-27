export type RoomActionContractSlice = {
  id: string;
  contractEnd: string;
  rentPrice: string;
  depositMoney: string;
};

/** 续约弹窗：基于当前合同生成默认表单（到期日 +1 年） */
export function buildRenewFormFromContract(contract: RoomActionContractSlice): {
  newContractEnd: string;
  newRentPrice: string;
  newDepositMoney: string;
  paymentMethodCode: string;
  freeRentDays: number;
} {
  const baseEnd = contract.contractEnd;
  const yr = Number(baseEnd.slice(0, 4)) + 1;
  return {
    newContractEnd: `${yr}${baseEnd.slice(4)}`,
    newRentPrice: contract.rentPrice,
    newDepositMoney: contract.depositMoney,
    paymentMethodCode: 'monthly',
    freeRentDays: 0,
  };
}

/** 延期弹窗：基于当前合同生成默认表单 */
export function buildExtendFormFromContract(contract: RoomActionContractSlice): {
  newContractEnd: string;
  extendRentPrice: string;
  remark: string;
} {
  const baseEnd = contract.contractEnd;
  const yr = Number(baseEnd.slice(0, 4)) + 1;
  return {
    newContractEnd: `${yr}${baseEnd.slice(4)}`,
    extendRentPrice: contract.rentPrice,
    remark: '到期延住顺延',
  };
}