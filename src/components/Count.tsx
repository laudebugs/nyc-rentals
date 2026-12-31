/** A small number beside a word, such as the homes in a list. */
export function Count({ value }: { value: number }) {
  return <span className="count">{value.toLocaleString("en-US")}</span>;
}
