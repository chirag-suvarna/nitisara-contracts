export const OVERVIEW_PROFILE_PROJECTION = {
  _id: 1,
  first: 1,
  last: 1,
  email: 1,
  phone: 1,
  memberSince: 1,
  plan: 1,
  subState: 1,
  paidThrough: 1,
  acct: 1,
  lastActive: 1,
  subEnd: 1,
  prevPlan: 1,
} as const;

export function overviewContractCountPipeline() {
  return [
    { $sort: { userId: 1 } },
    { $group: { _id: "$userId", count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ];
}
