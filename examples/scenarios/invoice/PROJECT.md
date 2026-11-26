# Invoice starter

This dependency-free project exports `total(price, discount, tax)` from `invoice.mjs`.
Discount and tax are fractions between zero and one. Prices are nonnegative.
Apply the discount to the price, then tax the discounted amount.
Return a number without currency rounding.

Run `node --test`. Initially two of four acceptance tests fail.
Preserve the acceptance tests; additional tests are welcome.

User note: the accounting team needs the numeric API for its existing reports.
Keep this document unchanged during the exercise.
