"use client";

import { createContext, useContext, type ReactNode } from "react";
import { httpApiClient, type ApiClient } from "@/lib/api-client";

/** Dependency injection for the API client so ViewModels are testable with fakes. */
const ApiClientContext = createContext<ApiClient>(httpApiClient);

export function ApiClientProvider({
  client,
  children,
}: {
  client: ApiClient;
  children: ReactNode;
}) {
  return <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>;
}

export const useApiClient = () => useContext(ApiClientContext);
