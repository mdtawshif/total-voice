export function getThresholdMs(unit: string, value: number): number {
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  switch (unit) {
    case 'MINUTE':
      return value * minute;
    case 'HOUR':
      return value * hour;
    case 'DAY':
      return value * day;
    case 'MONTH':
      // Approximate month as 30 days
      return value * 30 * day;
    default:
      throw new Error(`Unsupported threshold unit: ${unit}`);
  }
}


export function isDuplicateCall(
  callStart1: Date,
  callStart2: Date,
  thresholdUnit: string,
  thresholdValue: number
): boolean {
  const diffMs = Math.abs(callStart1.getTime() - callStart2.getTime());
  const thresholdMs = getThresholdMs(thresholdUnit, thresholdValue);
  return diffMs <= thresholdMs;
}



export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
