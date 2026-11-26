export function total(price, discount, tax) {
  return (price - discount) * (1 + tax);
}
