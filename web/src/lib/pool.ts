"use client";

import { encodeAbiParameters, keccak256, zeroAddress, type Address, type Hex } from "viem";
import { useReadContract } from "wagmi";
import { ELYSIUM, SITE } from "@/config/site";
import { poolManagerAbi } from "./abis";

const POOLS_SLOT = 6n; // Uniswap v4 PoolManager: mapping(PoolId => Pool.State) _pools
const Q96 = 2 ** 96;

/** The id of a coin's Montra pool (HYPE, address zero, always sorts first). */
export function montraPoolId(coin: Address): Hex {
  const m = SITE.montra;
  return keccak256(
    encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }], [zeroAddress, coin, m.fee, m.tickSpacing, m.hook]),
  );
}

/** Storage slot holding a pool's slot0 (sqrtPriceX96 in the low 160 bits), for PoolManager.extsload. */
const slot0Slot = (id: Hex): Hex => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [id, POOLS_SLOT]));

/** The coin's market price on Montra in HYPE per whole token (both 18 decimals), or null if it has no pool. */
export function useMarketPrice(coin: Address) {
  const q = useReadContract({
    address: SITE.montra.poolManager,
    abi: poolManagerAbi,
    functionName: "extsload",
    args: [slot0Slot(montraPoolId(coin))],
    chainId: ELYSIUM.id,
    query: { refetchInterval: 15_000 },
  });
  const raw = q.data as Hex | undefined;
  if (!raw) return null;
  const sqrt = Number(BigInt(raw) & ((1n << 160n) - 1n)) / Q96;
  const tokensPerHype = sqrt * sqrt;
  return tokensPerHype > 0 ? 1 / tokensPerHype : null;
}
