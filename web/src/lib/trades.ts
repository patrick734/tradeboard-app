"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BaseError, ContractFunctionRevertedError, parseEther, type Address, type PublicClient } from "viem";
import { usePublicClient, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { tradeboard } from "./coins";

/** A wallet's record in one coin, as the contract keeps it. */
export type Position = {
  spent: bigint;
  received: bigint;
  bought: bigint;
  sold: bigint;
  held: bigint;
  cost: bigint;
  realized: bigint;
  trades: number;
  lastTrade: number;
};

export const toPosition = (x: unknown): Position => {
  const p = x as Record<string, unknown>;
  return {
    spent: p.spent as bigint,
    received: p.received as bigint,
    bought: p.bought as bigint,
    sold: p.sold as bigint,
    held: p.held as bigint,
    cost: p.cost as bigint,
    realized: p.realized as bigint,
    trades: Number(p.trades),
    lastTrade: Number(p.lastTrade),
  };
};

/**
 * What the still-open tokens are worth at the pool price (HYPE wei), and the total result: realized + open value − open
 * cost. The pool price is the spot price; selling a big position would get less.
 */
export function valued(p: Position, price: number | null) {
  const open = price != null && p.held > 0n ? parseEther(((Number(p.held) / 1e18) * price).toFixed(18)) : 0n;
  const unrealized = price != null && p.held > 0n ? open - p.cost : 0n;
  return { open, unrealized, total: p.realized + unrealized };
}

/** Runs the router's quote (which always reverts with the answer) and reads the amount from the revert. */
export async function quote(pc: PublicClient, coin: Address, buy: boolean, amountIn: bigint): Promise<bigint> {
  try {
    await pc.simulateContract({ ...tradeboard, functionName: buy ? "quoteBuy" : "quoteSell", args: [coin, amountIn] });
  } catch (e) {
    const r = e instanceof BaseError ? (e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null) : null;
    if (r?.data?.errorName === "QuoteResult") return r.data.args?.[0] as bigint;
    throw e;
  }
  throw new Error("No quote");
}

/** Waits until `value` has stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** A live quote for buying (HYPE in) or selling (coin in), refreshed every few seconds. */
export function useQuote(coin: Address, buy: boolean, amountIn: bigint) {
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const amt = useDebounced(amountIn);
  return useQuery({
    queryKey: ["quote", coin, buy, String(amt)],
    enabled: IS_LIVE && !!pc && amt > 0n,
    refetchInterval: 8_000,
    retry: false,
    queryFn: () => quote(pc!, coin, buy, amt),
  });
}

export const withSlippage = (amount: bigint, pct: number) => (amount * BigInt(Math.round((100 - pct) * 100))) / 10_000n;

/** A coin's traders and their records, ranked by total result at the pool price. */
export function useBoard(coin: Address, price: number | null) {
  const q = useReadContract({ ...tradeboard, functionName: "board", args: [coin, 0n, BigInt(SITE.boardScan)], query: { enabled: IS_LIVE, refetchInterval: 12_000 } });
  const d = q.data as readonly [readonly Address[], readonly unknown[]] | undefined;
  const rows = (d?.[0] ?? []).map((wallet, i) => {
    const p = toPosition(d![1][i]);
    return { wallet, p, ...valued(p, price) };
  });
  rows.sort((a, b) => (b.total > a.total ? 1 : b.total < a.total ? -1 : 0));
  return { rows, isLoading: q.isLoading, refetch: q.refetch };
}

/** Every coin a wallet has traded here, with its record. */
export function usePortfolio(wallet?: Address) {
  const q = useReadContract({ ...tradeboard, functionName: "portfolio", args: [wallet!], query: { enabled: IS_LIVE && !!wallet, refetchInterval: 12_000 } });
  const d = q.data as readonly [readonly Address[], readonly unknown[]] | undefined;
  return (d?.[0] ?? []).map((coin, i) => ({ coin, p: toPosition(d![1][i]) }));
}

/** "+1.23" / "−0.45" for a signed HYPE amount. */
export const signed = (v: bigint, fmt: (x: bigint) => string) => (v > 0n ? `+${fmt(v)}` : v < 0n ? `−${fmt(-v)}` : fmt(0n));
export const tone = (v: bigint) => (v > 0n ? "text-gold" : v < 0n ? "text-red" : "text-soft");
