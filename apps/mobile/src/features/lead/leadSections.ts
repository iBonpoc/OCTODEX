/** The lead's tabs (SPEC 18.12; #5644: «История» last on every card). Pure — the test reads the order. */
export type LeadSectionKey = "overview" | "estimates" | "files" | "history";
export const LEAD_SECTIONS: readonly LeadSectionKey[] = ["overview", "estimates", "files", "history"];
/** `?tab=` of the address; an unknown one is the overview (an old `?tab=tasks` too: the tasks are in «Обзор» now, #4692) */
export const leadSectionOf = (s?: string): LeadSectionKey => (LEAD_SECTIONS.includes(s as LeadSectionKey) ? (s as LeadSectionKey) : "overview");
