import { ApiError } from "./http";
import { koreanDay } from "./ids";

export function birthYear(input: unknown) {
  if(input == null || input==="") return null;
  const year=Number(input);
  if(!Number.isInteger(year)||year<1900||year>Number(koreanDay().slice(0,4)))
    throw new ApiError(400,"출생연도 네 자리를 확인해 주세요.");
  return year;
}
