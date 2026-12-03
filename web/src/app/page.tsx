import { MyTrades, TopCoins } from "@/components/board-boxes";
import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Trading records on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Every trade on the record. <span className="text-gold">See who&apos;s really up.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            Buy and sell any coin launched on Montra through Tradeboard and the contract keeps your record: what you paid, what you got back, and your profit or loss at average
            cost. Every coin gets a leaderboard of its traders that nobody can fake, and its creator earns half of the fee.
          </p>
        </div>
        <Lookup />
        <TopCoins index="02" />
        <MyTrades index="03" />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
