/** #5370: the pages that need no company and stay open while the server has not said which ones the person has: the client's page, the lead
 *  form, the texts, the sign-in and an invitation. «Create a company» (/auth/company) is not one: it would say «you have none» */
export const opensWithoutCompany = (path: string): boolean => /^\/(p|f|legal|auth\/(sign-in|callback|terms|invite))(\/|$)/.test(path);
