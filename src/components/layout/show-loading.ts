// Turns on the loading sign (LoadingBar) for a page change made in code: call it right before router.push or replace.
export const SHOW_LOADING = "acupro:loading";

export const showLoading = (to: string) => { window.dispatchEvent(new CustomEvent(SHOW_LOADING, { detail: to })); };
