// Function to compute bitwise sum
export function calculateBitwiseSum(arr: number[]): number {
  return arr.reduce((acc, value) => acc | value, 0);
}

// Function to convert a bitwise sum back to an array of numbers
export function reverseBitwiseSum(sum: number | null): number[] | null {
  if (sum === null) {
    return null; // Return null if sum is null
  }

  const result: number[] = [];
  let bit = 0;

  while (sum > 0) {
    if (sum & 1) {
      result.push(1 << bit); // Add the power of 2 if the bit is set
    }
    sum >>= 1; // Shift right to check the next bit
    bit++;
  }

  return result;
}

export function modifyPermissionValueFromSum(permission_value: object) {
  for (const [key, value] of Object.entries(permission_value)) {
    if (typeof value === "number" || value === null) {
      permission_value[key] = reverseBitwiseSum(value); // Reverse the top-level arrays
    } else if (typeof value === "object" && value !== null) {
      // Reverse sub-keys inside objects
      for (const [subKey, subValue] of Object.entries(value)) {
        permission_value[key][subKey] = reverseBitwiseSum(subValue); // Reverse sub-arrays
      }
    }
  }

  return permission_value;
}

export function modifyPermissionValueToSum(permission_value: object) {
  for (const [key, value] of Object.entries(permission_value)) {
    if (Array.isArray(value)) {
      const bitwiseSum = calculateBitwiseSum(value);
      permission_value[key] = bitwiseSum;
    } else if (typeof value === "object" && value !== null) {
      for (const [subKey, subArray] of Object.entries(value)) {
        if (Array.isArray(subArray)) {
          const bitwiseSum = calculateBitwiseSum(subArray);
          permission_value[key][subKey] = bitwiseSum;
        }
      }
    }
  }

  return permission_value;
}
