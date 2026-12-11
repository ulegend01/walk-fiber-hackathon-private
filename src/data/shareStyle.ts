import type { ShareStyle } from '../components/share-art';

/** Remembers the picture style chosen last, for the rest of the session. */
let current: ShareStyle = 'bold';
export const getShareStyle = () => current;
export const setShareStyle = (style: ShareStyle) => { current = style; };
