export type ImportProjectRow = {
  group: string; code: string; name: string; team: string; close: string; renewal: string; fee_basis: string; fee_status: string; fee: string; currency: string;
};
export type ImportGroupRow = { name: string; category: string; code: string; active: boolean };
export type ImportSubprojectRow = { code: number; name: string; due: string; doer: string; reviewer: string }; // people by id; empty = picked at random
