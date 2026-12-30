import { isDemo } from "../../base/constants/demo";

export const getStashOrigin = () => import.meta.env.STASH_ADDRESS || location.origin;

/**
 * The URL of a page in Stash, from its path (e.g. `/tags/1`). The website's demo has no Stash, so there it's a page
 * explaining that the link would open in Stash (see docs/website.md § "Demo mode in the app").
 */
export const getStashUrl = (path: string) =>
  isDemo
    ? new URL(`/in-stash/?path=${encodeURIComponent(path)}`, location.origin).toString()
    : new URL(path, getStashOrigin()).toString();
