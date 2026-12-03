// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {BoardFeeVault} from "../src/BoardFeeVault.sol";
import {Tradeboard} from "../src/Tradeboard.sol";

/// Like a Montra coin: an ERC-20 that names the wallet that launched it.
contract Coin is ERC20 {
    address public creator;

    constructor(address creator_) ERC20("Coin", "COIN") {
        creator = creator_;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract TradeboardTest is Test {
    uint160 constant SQRT_PRICE_1_1 = 79228162514264337593543950336;
    uint24 constant POOL_FEE = 3000;
    int24 constant SPACING = 200;

    PoolManager manager;
    PoolModifyLiquidityTest lp;
    BoardFeeVault vault;
    Tradeboard board;
    Coin coin;
    address dev = makeAddr("dev");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        manager = new PoolManager(address(this));
        lp = new PoolModifyLiquidityTest(manager);
        vault = new BoardFeeVault(address(this), makeAddr("treasury"));
        board = new Tradeboard(
            address(this), manager, payable(address(vault)), IHooks(address(0)), POOL_FEE, SPACING, 30, 5000
        );
        coin = new Coin(dev);
        PoolKey memory k = board.keyFor(address(coin));
        manager.initialize(k, SQRT_PRICE_1_1);
        coin.mint(address(this), 1e30);
        coin.approve(address(lp), type(uint256).max);
        vm.deal(address(this), 1e23);
        lp.modifyLiquidity{value: 2e22}(
            k,
            ModifyLiquidityParams({
                tickLower: -887_200, tickUpper: 887_200, liquidityDelta: SafeCast.toInt256(1e22), salt: 0
            }),
            ""
        );
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.prank(alice);
        coin.approve(address(board), type(uint256).max);
        vm.prank(bob);
        coin.approve(address(board), type(uint256).max);
    }

    receive() external payable {}

    function _quote(bytes memory call) internal returns (uint256 out) {
        (bool ok, bytes memory err) = address(board).call(call);
        require(!ok, "quote should revert");
        bytes4 sel;
        assembly {
            sel := mload(add(err, 32))
            out := mload(add(err, 36))
        }
        require(sel == Tradeboard.QuoteResult.selector, "unexpected quote error");
    }

    function _buy(address who, uint256 hype) internal returns (uint256 got) {
        vm.prank(who);
        got = board.buy{value: hype}(address(coin), 0, block.timestamp);
    }

    function _sell(address who, uint256 amount) internal returns (uint256 out) {
        vm.prank(who);
        out = board.sell(address(coin), amount, 0, block.timestamp);
    }

    function test_buyRecordsCostAndFees() public {
        uint256 q = _quote(abi.encodeCall(board.quoteBuy, (address(coin), 1 ether)));
        uint256 got = _buy(alice, 1 ether);
        assertEq(got, q);
        Tradeboard.Position memory p = board.positionOf(address(coin), alice);
        assertEq(p.spent, 1 ether);
        assertEq(p.cost, 1 ether);
        assertEq(p.bought, got);
        assertEq(p.held, got);
        assertEq(p.trades, 1);
        assertEq(p.realized, 0);
        // 0.3% fee: half to the creator, half to the vault.
        assertEq(board.owed(dev), 0.0015 ether);
        assertEq(address(vault).balance, 0.0015 ether);
        assertEq(board.traderCount(address(coin)), 1);
        assertEq(board.tradeCount(), 1);
    }

    function test_profitWhenPriceRises() public {
        uint256 got = _buy(alice, 1 ether);
        vm.deal(bob, 1000 ether);
        _buy(bob, 1000 ether); // pushes the price up about 20%
        uint256 q = _quote(abi.encodeCall(board.quoteSell, (address(coin), got)));
        uint256 out = _sell(alice, got);
        assertEq(out, q);
        Tradeboard.Position memory p = board.positionOf(address(coin), alice);
        assertGt(out, 1 ether);
        assertEq(p.realized, int256(out) - int256(1 ether));
        assertEq(p.held, 0);
        assertEq(p.cost, 0);
        assertEq(p.received, out);
        assertEq(p.trades, 2);
        // Bob sells half: those tokens come off the top of the curve, above his average cost, so it books a gain and half his cost stays.
        uint256 bobGot = board.positionOf(address(coin), bob).bought;
        _sell(bob, bobGot / 2);
        Tradeboard.Position memory b = board.positionOf(address(coin), bob);
        assertGt(b.realized, 0);
        assertEq(b.held, bobGot - bobGot / 2);
        assertApproxEqAbs(b.cost, 500 ether, 1);
    }

    function test_tokensFromElsewhereDontCount() public {
        uint256 got = _buy(alice, 1 ether);
        // Alice also gets tokens elsewhere (an airdrop) and sells everything here.
        coin.mint(alice, got);
        uint256 out = _sell(alice, 2 * got);
        Tradeboard.Position memory p = board.positionOf(address(coin), alice);
        // Only half the sell is covered by tokens bought here, so only half the HYPE out counts.
        assertEq(p.realized, int256(out / 2) - int256(1 ether));
        assertEq(p.received, out);
        assertEq(p.held, 0);
        // A wallet that never bought here books nothing.
        coin.mint(bob, 1000 ether);
        _sell(bob, 1000 ether);
        assertEq(board.positionOf(address(coin), bob).realized, 0);
    }

    function test_boardAndPortfolio() public {
        _buy(alice, 1 ether);
        _buy(bob, 2 ether);
        _buy(alice, 1 ether);
        (address[] memory traders, Tradeboard.Position[] memory ps) = board.board(address(coin), 0, 10);
        assertEq(traders.length, 2);
        assertEq(traders[0], alice);
        assertEq(ps[0].spent, 2 ether);
        assertEq(ps[1].spent, 2 ether);
        (address[] memory list, Tradeboard.Position[] memory mine) = board.portfolio(alice);
        assertEq(list.length, 1);
        assertEq(mine[0].trades, 2);
        (address[] memory cs, uint256[] memory vols, uint256[] memory counts) = board.coins(0, 5);
        assertEq(cs[0], address(coin));
        assertEq(vols[0], 4 ether);
        assertEq(counts[0], 2);
        (traders,) = board.board(address(coin), 5, 10);
        assertEq(traders.length, 0);
    }

    function test_reverts() public {
        vm.prank(alice);
        vm.expectRevert(Tradeboard.Expired.selector);
        board.buy{value: 1 ether}(address(coin), 0, block.timestamp - 1);
        vm.prank(alice);
        vm.expectRevert(Tradeboard.ZeroAmount.selector);
        board.buy(address(coin), 0, block.timestamp);
        vm.prank(alice);
        vm.expectRevert();
        board.buy{value: 1 ether}(address(coin), type(uint256).max, block.timestamp);
        vm.expectRevert(Tradeboard.InvalidConfig.selector);
        board.setSettings(101, 5000);
        vm.expectRevert(Tradeboard.InvalidConfig.selector);
        board.setSettings(30, 4999);
        vm.prank(alice);
        vm.expectRevert();
        board.setSettings(0, 5000);
        vm.expectRevert(Tradeboard.TransferFailed.selector);
        payable(address(board)).transfer(1);
    }

    /// Whatever the trades, the record adds up: realized = HYPE out on counted tokens - their cost, and held/cost stay consistent.
    function testFuzz_recordAddsUp(uint96 a, uint96 b, uint16 pct) public {
        uint256 ha = (uint256(a) % 10 ether) + 0.01 ether;
        uint256 hb = (uint256(b) % 10 ether) + 0.01 ether;
        uint256 got = _buy(alice, ha);
        _buy(bob, hb);
        uint256 part = (got * (uint256(pct) % 100 + 1)) / 100;
        uint256 out = _sell(alice, part);
        Tradeboard.Position memory p = board.positionOf(address(coin), alice);
        assertEq(p.held, got - part);
        assertEq(p.cost + (ha * part) / got, ha);
        assertEq(p.realized, int256(out) - int256((ha * part) / got));
        assertEq(p.sold, part);
    }
}
