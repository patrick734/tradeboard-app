"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts() {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Tradeboard", a.tradeboard],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Trades go straight through the coin's own Montra pool with your slippage limit and a deadline. Tokens and HYPE go straight to your wallet; Tradeboard never holds them.",
    "The contract writes every trade into your record: HYPE in and out, tokens bought and sold, and profit or loss at average cost. Nobody can edit a record, including the Tradeboard team.",
    "Only tokens bought through Tradeboard count. If you sell more than that here, only the part you bought here is scored, so tokens from elsewhere can't fake a result.",
    "Each trade pays 0.3% (never more than 1%): at least half to the coin's creator, the rest to the fee vault. The team can change only the fee and that split.",
  ];
  return (
    <Section id="contracts" index="05" title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
