export function validSnoozeMinutes(value: string): number | null {
  const n=Number(value);
  return value.trim()!=="" && Number.isInteger(n) && n>=1 && n<=1440 ? n : null;
}
