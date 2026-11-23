import type { GenerateInput } from "@/lib/contracts/input";
import type { PublicContract } from "@/lib/contracts/records";

export type HeldContract = PublicContract & {
  local?: boolean;
  uploaded?: GenerateInput["uploaded"];
};
