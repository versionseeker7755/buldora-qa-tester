export const ALLOWED_SITE_ORIGIN = "https://buldorainvest.com";

export function isAllowedTarget(value: string): boolean {
  try {
    return new URL(value).origin === ALLOWED_SITE_ORIGIN;
  } catch {
    return false;
  }
}
