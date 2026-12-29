import axiosClient from "./axiosClient";

export const walletApi = {
  getMyWallet: () => axiosClient.get("/wallet/me").then((r) => r.data),
  requestWithdrawal: (amount, note = "") =>
    axiosClient.post("/wallet/withdraw", { amount: Number(amount), note: note || null }).then((r) => r.data),
  syncWithdrawal: (withdrawalId) => axiosClient.post(`/wallet/withdrawals/${withdrawalId}/sync`).then((r) => r.data),
};
