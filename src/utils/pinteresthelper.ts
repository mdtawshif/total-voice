import {
  PINTEREST_API_BASE_URL,
  PINTEREST_SANDBOX_API_BASE_URL
} from "@/config/constant";

export const getPinterestApi = (isSandbox: boolean) => {
  if (isSandbox) {
    return PINTEREST_SANDBOX_API_BASE_URL;
  } else {
    return PINTEREST_API_BASE_URL;
  }
};
