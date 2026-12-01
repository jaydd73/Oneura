import { createContext, useContext } from "react";

export const MindContext = createContext(null);

export function useMind() {
  const value = useContext(MindContext);
  if (!value) throw new Error("MindContext missing");
  return value;
}
