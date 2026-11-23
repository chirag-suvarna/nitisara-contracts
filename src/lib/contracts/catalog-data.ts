/** The sole public built-in document is the SLA supplied in buildpack/rulepack/sla/template.md. */
export const CATALOG = [
  {
    id: "service-level-agreement",
    name: "Service Level Agreement",
    cat: "Business",
    desc: "Define the services, service levels, fees, support, and notice terms between a provider and a customer.",
    pages: 0,
    mins: 6,
    uses: 0,
    tag: "new",
    added: 0,
    color: "#176d68",
    bg: "#e9f5f1",
    extra: "Services and deliverables",
    extraPh: "What will be delivered, how many, and how often",
    amt: "Fee before GST (₹)",
    pa: "Service Provider",
    pb: "Customer",
    intro: "The Service Provider shall provide the services described in Part A of the Schedule to the Customer, with reasonable skill and care and in line with all laws that apply to it.",
    clauses: [
      "The Service Provider shall provide the services described in Part A of the Schedule to the Customer, with reasonable skill and care and in line with all laws that apply to it.",
      "The Service Provider shall meet the service levels in Part B of the Schedule in every calendar month.",
      "The Customer shall pay the fees in Part C of the Schedule. The fees do not include goods and services tax (GST).",
      "Either party may end this Agreement without giving a reason by giving the other written notice.",
    ],
  },
] as const;

/** Retained for owner-uploaded templates and historical generated records. */
export const CUSTOM_TEMPLATE = {
  id: "custom",
  name: "Custom Contract",
  cat: "Custom",
  desc: "",
  pages: 0,
  mins: 5,
  uses: 0,
  color: "#176d68",
  bg: "#e9f5f1",
  extra: "Subject of the contract",
  extraPh: "Describe the subject of this document",
  amt: "Value / amount (₹)",
  pa: "First party",
  pb: "Second party",
  intro: "The parties enter into this Agreement on the terms recorded below.",
  clauses: [
    "Both parties agree to perform their obligations honestly and within the timelines recorded in this Agreement.",
    "Any change to this Agreement is valid only if made in writing and signed by both parties.",
  ],
} as const;
