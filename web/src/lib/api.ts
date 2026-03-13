import type { OrdersApiResponse } from "../types";

export async function fetchOrders(signal?: AbortSignal): Promise<OrdersApiResponse> {
  const response = await fetch("/api/orders", {
    headers: {
      accept: "application/json",
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Orders request failed with ${response.status}`);
  }

  return (await response.json()) as OrdersApiResponse;
}
