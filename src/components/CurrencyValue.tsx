import { formatNumber, type Currency } from '../types/bank.ts';

interface CurrencyValueProps {
  amount: number;
  currency: Currency;
  signed?: boolean;
  className?: string;
  symbolClassName?: string;
}

export function CurrencyValue({
  amount,
  currency,
  signed = false,
  className = '',
  symbolClassName = '',
}: CurrencyValueProps) {
  const prefix = signed ? (amount > 0 ? '+' : amount < 0 ? '-' : '') : amount < 0 ? '-' : '';
  const absVal = Math.abs(amount);

  const defaultSymbolColor =
    currency === 'C.C'
      ? 'text-[#10e88a]'
      : currency === 'T'
        ? 'text-[#d99b43]'
        : currency === 'P'
          ? 'text-[#e05252]'
          : 'text-[#34d399]';

  return (
    <span className={`font-numeric whitespace-nowrap ${className}`} dir="ltr">
      <span>
        {prefix}
        {formatNumber(absVal)}
      </span>{' '}
      <span className={`text-[0.82em] font-semibold ${symbolClassName || defaultSymbolColor}`}>
        {currency}
      </span>
    </span>
  );
}
