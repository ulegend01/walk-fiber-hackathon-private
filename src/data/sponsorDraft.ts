/** In-memory sponsor builder draft: survives leaving the builder while the app is open, never reaches the server and holds no allowance. */
let draft: { owner: string | null; form: unknown } | null = null;
export const getSponsorDraft = <T,>(): { owner: string | null; form: T } | null => draft as { owner: string | null; form: T } | null;
export const setSponsorDraft = (owner: string | null, form: unknown) => { draft = { owner, form }; };
export const clearSponsorDraft = () => { draft = null; };
