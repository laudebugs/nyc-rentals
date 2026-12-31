/** Two ends in words, such as "$1,300 to $2,100", or one value when both ends are the same. */
export const formatSpan = (least: number, most: number | null, format: (value: number) => string): string =>
  most === null || most === least ? format(least) : `${format(least)} to ${format(most)}`;
