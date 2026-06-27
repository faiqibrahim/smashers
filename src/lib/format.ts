/**
 * Currency formatting (PKR). Ported verbatim from `smashers-data.js`.
 */

/** `600 -> "Rs 600"`, `7500 -> "Rs 7,500"`. */
export function money(n: number): string {
  return "Rs " + Number(n).toLocaleString("en-US");
}

/** `7500 -> "Rs 7.5k"`, `600 -> "Rs 600"`. Drops a trailing `.0`. */
export function moneyShort(n: number): string {
  n = Number(n);
  return n >= 1000
    ? "Rs " + (n / 1000).toString().replace(/\.0$/, "") + "k"
    : "Rs " + n;
}
